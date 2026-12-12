use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread;

use serde::Serialize;
use tauri::{Manager, State};

// Google, masaüstü (desktop) OAuth istemcilerinde yalnızca loopback dönüş adresini
// kabul eder. Bu adres Google Cloud Console'da Desktop client için yetkili redirect
// olarak eklenmiş olmalıdır: http://127.0.0.1:7890
const OAUTH_PORT: u16 = 7890;
static LISTENER_STARTED: AtomicBool = AtomicBool::new(false);

// Loopback dinleyicisinin yakaladığı sonuç. Frontend bunu take_oauth_result ile yoklar.
#[derive(Default, Serialize)]
struct OAuthResult {
    code: Option<String>,
    error: Option<String>,
}

#[derive(Default)]
struct OAuthState(Mutex<Option<OAuthResult>>);

// "%2F" gibi yüzde kodlamalı karakterleri çözer (Google dönüş kodu için).
fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hi = (bytes[i + 1] as char).to_digit(16);
            let lo = (bytes[i + 2] as char).to_digit(16);
            if let (Some(hi), Some(lo)) = (hi, lo) {
                out.push((hi * 16 + lo) as u8);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

#[tauri::command]
fn start_oauth_listener(app: tauri::AppHandle, state: State<OAuthState>) -> Result<(), String> {
    // Yeni bir deneme başlarken önceki sonucu temizle.
    if let Ok(mut guard) = (*state).0.lock() {
        *guard = None;
    }

    // Uygulama ömrü boyunca dinleyici yalnızca bir kez başlatılır; tekrar çağrılırsa
    // port yeniden bağlanmaya çalışılmaz (aksi halde "port kullanımda" hatası verirdi).
    if LISTENER_STARTED.swap(true, Ordering::SeqCst) {
        return Ok(());
    }

    thread::spawn(move || {
        let listener = match TcpListener::bind(("127.0.0.1", OAUTH_PORT)) {
            Ok(l) => l,
            Err(e) => {
                eprintln!("OAuth listener bind hatası: {e}");
                LISTENER_STARTED.store(false, Ordering::SeqCst); // sonraki denemede tekrar bağlanabilsin
                return;
            }
        };

        for stream in listener.incoming() {
            let Ok(mut stream) = stream else { continue };

            let mut buffer = [0u8; 8192];
            let n = stream.read(&mut buffer).unwrap_or(0);
            let request = String::from_utf8_lossy(&buffer[..n]).to_string();

            // İstek satırı: "GET /?code=XXXX&scope=... HTTP/1.1"
            let query = request
                .lines()
                .next()
                .and_then(|line| line.split_whitespace().nth(1))
                .and_then(|path| path.split_once('?').map(|(_, q)| q.to_string()))
                .and_then(|q| q.split_whitespace().next().map(|s| s.to_string()))
                .unwrap_or_default();

            let mut code: Option<String> = None;
            let mut error: Option<String> = None;
            for pair in query.split('&') {
                let Some((k, v)) = pair.split_once('=') else {
                    continue;
                };
                match k {
                    "code" => code = Some(percent_decode(v)),
                    "error" => error = Some(percent_decode(v)),
                    _ => {}
                }
            }

            let ok = code.is_some();
            let html = if ok {
                "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>Mesai Takip</title></head>\
                 <body style=\"font-family:system-ui,sans-serif;text-align:center;padding-top:64px\">\
                 <h2>✓ Google Drive bağlantısı kuruldu</h2>\
                 <p>Bu sekmeyi kapatıp uygulamaya dönebilirsiniz.</p>\
                 <script>setTimeout(function(){window.close();},1500);</script>\
                 </body></html>"
                    .to_string()
            } else {
                "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>Mesai Takip</title></head>\
                 <body style=\"font-family:system-ui,sans-serif;text-align:center;padding-top:64px\">\
                 <h2>✗ Bağlantı kurulamadı</h2>\
                 <p>Bu sekmeyi kapatıp uygulamada tekrar deneyebilirsiniz.</p>\
                 </body></html>"
                    .to_string()
            };

            let response = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                html.len(),
                html
            );
            let _ = stream.write_all(response.as_bytes());
            let _ = stream.flush();

            // favicon gibi ilgisiz isteklerde (code ve error yoksa) durumu EZME.
            if ok || error.is_some() {
                if let Some(state) = app.try_state::<OAuthState>() {
                    if let Ok(mut guard) = (*state).0.lock() {
                        *guard = Some(OAuthResult { code, error });
                    }
                }
            }
        }
    });

    Ok(())
}

#[tauri::command]
fn take_oauth_result(state: State<OAuthState>) -> Option<OAuthResult> {
    match (*state).0.lock() {
        Ok(mut guard) => guard.take(),
        Err(_) => None,
    }
}

pub fn run() {
    tauri::Builder::default()
        .manage(OAuthState::default())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![start_oauth_listener, take_oauth_result])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}