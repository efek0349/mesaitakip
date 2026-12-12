/**
 *  Google Drive Yedekleme Servisi
 *  Android : Kalıcı Oturum (PKCE + Refresh Token, doğrudan Google)
 *  Web     : Kalıcı Oturum (PKCE + Refresh Token, Cloudflare Worker)
 *  Tauri   : Kalıcı Oturum (Desktop Client + Refresh Token, Cloudflare Worker)
 */

/* global RequestInit */
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { secureTokens } from './secureTokenStore';
import { App } from '@capacitor/app';
import { Dialog } from '@capacitor/dialog';

// Platform tespiti
const IS_NATIVE   = Capacitor.isNativePlatform();
// Tauri v2, IPC için her zaman window.__TAURI_INTERNALS__ enjekte eder; window.__TAURI__
// yalnızca withGlobalTauri açıkken gelir. İkisinden birine bakmak yeterli.
const IS_TAURI    = typeof window !== 'undefined'
  && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);

const CLIENT_ID = IS_NATIVE
  ? import.meta.env.VITE_GOOGLE_ANDROID_CLIENT_ID
  : IS_TAURI
    ? import.meta.env.VITE_GOOGLE_DESKTOP_CLIENT_ID
    : import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID;

// Client type — Worker hangi secret'ı kullanacak
const CLIENT_TYPE = IS_TAURI ? 'desktop' : 'web';

// Cloudflare Worker URL
const WORKER_URL = import.meta.env.VITE_WORKER_URL?.replace(/\/$/, '');

// Masaüstü (Tauri) OAuth dönüş adresi. Google, masaüstü uygulamaları için yalnızca
// loopback (geri döngü) yöntemini kabul eder; ayrıca gömülü webview yerine sistem
// tarayıcısı kullanılmalıdır. Bu adres Google Cloud Console'da "Desktop app" istemcisi
// için yetkili redirect olarak EKLENMİŞ OLMALIDIR (tam eşleşme gerekir).
const TAURI_REDIRECT_URI = 'http://127.0.0.1:7890';

const SCOPES = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email';
const AUTH_URL  = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE_API        = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

const STORAGE_KEY      = 'gd_access';
const REFRESH_TOKEN_KEY = 'gd_refresh';
const EXPIRES_AT_KEY   = 'gd_exp';
const USER_KEY         = 'gd_user';
const CODE_VERIFIER_KEY = 'gd_cv';
// Otomatik oturum sonlanması (refresh token geçersiz oldu) ile kullanıcının
// KENDİ isteğiyle bağlantıyı kesmesini ayırt etmek için: bu flag ilk
// bağlantıda set edilir ve sadece disconnect() (manuel "çıkış") sırasında
// temizlenir — signOut() (otomatik/oturum düşmesi) buna dokunmaz. Böylece
// UI, "hiç bağlanmadı" ile "bağlıydı ama oturumu düştü" durumunu
// birbirinden ayırıp kullanıcıyı doğru şekilde uyarabilir.
const EVER_CONNECTED_KEY = 'gd_ever_connected';

export interface GoogleUser {
  email: string;
  name: string;
  imageUrl: string;
}

export interface DriveFile {
  id: string;
  name: string;
  createdTime: string;
}

// refresh() sonucu:
//  ok      → yeni access token alındı
//  invalid → Google refresh token'ı reddetti (invalid_grant) ya da hiç yok: oturum gerçekten düştü
//  network → ağ yok / zaman aşımı / geçici sunucu hatası: token'lar KORUNMALI, sonra tekrar denenir
type RefreshResult = 'ok' | 'invalid' | 'network';

class GoogleDriveService {
  private refreshInFlight: Promise<RefreshResult> | null = null;
  private accessToken: string | null = null;
  private user: GoogleUser | null = null;
  private expiresAt: number = 0;
  private isProcessing = false;
  private listenersInitialized = false;
  private initPromise: Promise<GoogleUser | null> | null = null;

  private randomString(length: number) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
    return Array.from(crypto.getRandomValues(new Uint8Array(length)))
      .map(x => chars[x % chars.length])
      .join('');
  }

  private async sha256(str: string) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return btoa(String.fromCharCode(...new Uint8Array(buf)))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  private async initNativeListeners() {
    if (this.listenersInitialized || !IS_NATIVE) return;
    this.listenersInitialized = true;
    try {
      App.addListener('appUrlOpen', async (event) => {
        const url = new URL(event.url);
        const code = url.searchParams.get('code');
        if (code) await this.handleCode(code);
      });
      const launchUrl = await App.getLaunchUrl();
      if (launchUrl?.url) {
        const url = new URL(launchUrl.url);
        const code = url.searchParams.get('code');
        if (code) await this.handleCode(code);
      }
    } catch (e) {
      console.warn('App plugin error', e);
    }
  }

  // Masaüstü (Tauri) akışı: Rust tarafındaki 127.0.0.1 loopback dinleyicisi kodu yakalar ve
  // state'e yazar. Burada bu sonucu kısa aralıklarla yoklarız (olay/izin/zamanlama
  // sorunlarından bağımsız, deterministik). Modül yalnızca Tauri'de dinamik yüklenir.
  private async waitForTauriResult(timeoutMs = 180000): Promise<{ code?: string | null; error?: string | null } | null> {
    const { invoke } = await import('@tauri-apps/api/core');
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 700));
      try {
        const res = await invoke<{ code?: string | null; error?: string | null } | null>('take_oauth_result');
        if (res && (res.code || res.error)) return res;
      } catch {
        /* geçici hata: yoklamaya devam */
      }
    }
    return null;
  }

  private async handleRedirect() {
    if (IS_NATIVE) return;

    const url = new URL(window.location.href);
    const code = url.searchParams.get('code');
    if (code) {
      await this.handleCode(code);
    }
    // Eski implicit flow hash temizliği
    if (window.location.hash.includes('access_token=')) {
      window.history.replaceState({}, document.title, window.location.origin + window.location.pathname);
    }
  }

  // Token exchange:
  // Android → doğrudan Google (PKCE, client_secret gerekmez)
  // Web / Tauri → Cloudflare Worker (client_secret Worker'da)
  private async exchangeToken(params: Record<string, string>): Promise<Response> {
    if (IS_NATIVE) {
      return fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(params)
      });
    }
    if (!WORKER_URL) throw new Error('VITE_WORKER_URL tanımlanmamış');
    return fetch(WORKER_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...params, client_type: CLIENT_TYPE })
    });
  }

  // Başarılıysa null, hata varsa kullanıcıya gösterilebilecek mesaj döner.
  private async handleCode(code: string): Promise<string | null> {
    if (this.isProcessing) return null;
    this.isProcessing = true;

    try {
      const { value: verifier } = await secureTokens.get({ key: CODE_VERIFIER_KEY });
      if (!verifier) {
        return 'Google girişi doğrulanamadı (PKCE bilgisi bulunamadı). Lütfen tekrar deneyin.';
      }

      const redirectUri = IS_NATIVE
        ? 'com.efek0349.mesaitakip:/oauth2redirect'
        : IS_TAURI
          ? TAURI_REDIRECT_URI
          : window.location.origin + window.location.pathname;

      const res = await this.exchangeToken({
        client_id: CLIENT_ID,
        code,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
        code_verifier: verifier
      });

      if (!res.ok) {
        // Worker JSON döner; ama CORS/ham metin (örn. "Forbidden") dönerse de
        // anlaşılır bir mesaj verebilmek için gövdeyi metin olarak okuyup ayıklıyoruz.
        const raw = await res.text().catch(() => '');
        let msg = `Token değişimi başarısız (${res.status}).`;
        try {
          const err = JSON.parse(raw) as { error_description?: string; error?: string };
          msg = err.error_description || err.error || msg;
        } catch { /* JSON değil: varsayılan mesaj */ }
        if (res.status === 403) {
          msg = 'Sunucu bu isteği reddetti (403). Cloudflare Worker güncel sürümle yayınlanmamış olabilir.';
        }
        throw new Error(msg);
      }

      const data = await res.json();
      await this.saveTokens(data);
      await this.fetchUserInfo(data.access_token);
      await secureTokens.remove({ key: CODE_VERIFIER_KEY });

      if (IS_NATIVE) {
        await Dialog.alert({ title: 'Başarılı', message: 'Google Drive bağlantısı kuruldu!' });
        window.location.href = '/';
      } else {
        window.history.replaceState({}, document.title, window.location.origin + window.location.pathname);
      }
      return null;
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Giriş hatası.';
      console.error('Login error', e);
      if (IS_NATIVE) {
        try { await Dialog.alert({ title: 'Giriş Hatası', message }); } catch { /* yoksay */ }
      }
      return message;
    } finally {
      this.isProcessing = false;
    }
  }

  private async saveTokens(data: { access_token: string; expires_in: number; refresh_token?: string }) {
    if (!data.access_token) return;
    this.accessToken = data.access_token;
    this.expiresAt = Date.now() + (Number(data.expires_in || 3600) * 1000);
    await secureTokens.set({ key: STORAGE_KEY, value: data.access_token });
    await Preferences.set({ key: EXPIRES_AT_KEY, value: this.expiresAt.toString() });
    await Preferences.set({ key: EVER_CONNECTED_KEY, value: '1' });
    if (data.refresh_token) {
      await secureTokens.set({ key: REFRESH_TOKEN_KEY, value: data.refresh_token });
    }
  }

  // Aynı anda birden fazla çağrı (init + apiRequest vb.) tek bir yenileme isteğini paylaşır.
  private refresh(): Promise<RefreshResult> {
    if (!this.refreshInFlight) {
      this.refreshInFlight = this.doRefresh().finally(() => {
        this.refreshInFlight = null;
      });
    }
    return this.refreshInFlight;
  }

  // NOT: Burada signOut() ÇAĞRILMAZ; karar çağıranda. Eskiden ağ hatası da "başarısız"
  // sayılıp refresh token siliniyordu (internetsiz açılışta Drive oturumu düşüyordu).
  private async doRefresh(): Promise<RefreshResult> {
    const { value: refresh } = await secureTokens.get({ key: REFRESH_TOKEN_KEY });
    if (!refresh) return 'invalid';

    let res: Response;
    try {
      res = await this.exchangeToken({
        client_id: CLIENT_ID,
        grant_type: 'refresh_token',
        refresh_token: refresh
      });
    } catch {
      return 'network'; // çevrimdışı / DNS / zaman aşımı
    }

    if (!res.ok) {
      // Yalnızca Google açıkça refresh token'ı reddederse oturum düşmüş sayılır.
      // 5xx, 429 veya başka bir 400 (örn. geçici/yanlış yapılandırma) token'ı silmemeli.
      let errorCode = '';
      try {
        const body = await res.json();
        errorCode = typeof body?.error === 'string' ? body.error : '';
      } catch { /* gövde JSON değilse geçici hata say */ }
      return errorCode === 'invalid_grant' ? 'invalid' : 'network';
    }

    try {
      const data = await res.json();
      if (!data?.access_token) return 'network';
      await this.saveTokens(data);
      return 'ok';
    } catch {
      return 'network';
    }
  }

  // Çevrimdışı açılışta da arayüz "bağlı" görünsün diye son bilinen kullanıcıyı geri yükler.
  private async restoreCachedUser(): Promise<GoogleUser | null> {
    if (this.user) return this.user;
    try {
      const { value } = await Preferences.get({ key: USER_KEY });
      if (value) {
        const u = JSON.parse(value);
        if (u && typeof u === 'object') this.user = u;
      }
    } catch { /* bozuk kayıt: yoksay */ }
    return this.user;
  }

  async init(): Promise<GoogleUser | null> {
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        await this.initNativeListeners();
        await this.handleRedirect();

        const { value: token }   = await secureTokens.get({ key: STORAGE_KEY });
        const { value: exp }     = await Preferences.get({ key: EXPIRES_AT_KEY });
        const { value: userStr } = await Preferences.get({ key: USER_KEY });

        if (!token || !exp) {
          const { value: hasRefresh } = await secureTokens.get({ key: REFRESH_TOKEN_KEY });
          if (hasRefresh) {
            const result = await this.refresh();
            if (result === 'ok' && this.accessToken) {
              await this.fetchUserInfo(this.accessToken);
              return this.user;
            }
            if (result === 'invalid') {
              await this.signOut();
              return null;
            }
            // 'network': token'lar korunur, son bilinen kullanıcı gösterilir.
            return await this.restoreCachedUser();
          }
          return null;
        }

        this.accessToken = token;
        // Sayı olmayan/bozuk son kullanma değeri "asla dolmaz" sayılmasın:
        // 0 olursa aşağıdaki yenileme yolu devreye girer.
        const parsedExp = parseInt(exp, 10);
        this.expiresAt   = Number.isFinite(parsedExp) ? parsedExp : 0;
        // Bozuk kullanıcı kaydı init()'i çökertmesin; aşağıda fetchUserInfo ile yeniden alınır.
        if (userStr) {
          try {
            const u = JSON.parse(userStr);
            this.user = u && typeof u === 'object' ? u : null;
          } catch {
            this.user = null;
          }
        }

        if (Date.now() > this.expiresAt - 60000) {
          const result = await this.refresh();
          if (result === 'ok' && this.accessToken) {
            await this.fetchUserInfo(this.accessToken);
            return this.user;
          }
          if (result === 'invalid') {
            await this.signOut();
            return null;
          }
          // 'network': oturumu düşürme; bir sonraki API çağrısında yeniden denenecek.
          return this.user;
        }

        if (!this.user && this.accessToken) {
          await this.fetchUserInfo(this.accessToken);
        }

        return this.user;
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  async signIn() {
    const redirectUri = IS_NATIVE
      ? 'com.efek0349.mesaitakip:/oauth2redirect'
      : IS_TAURI
        ? TAURI_REDIRECT_URI
        : window.location.origin + window.location.pathname;

    const verifier   = this.randomString(64);
    const challenge  = await this.sha256(verifier);
    await secureTokens.set({ key: CODE_VERIFIER_KEY, value: verifier });

    const params = new URLSearchParams({
      client_id:             CLIENT_ID,
      redirect_uri:          redirectUri,
      scope:                 SCOPES,
      response_type:         'code',
      prompt:                'consent select_account',
      code_challenge:        challenge,
      code_challenge_method: 'S256',
      access_type:           'offline'
    });

    const authUrl = `${AUTH_URL}?${params.toString()}`;

    if (IS_TAURI) {
      // Google, gömülü webview'de girişi engellediği için giriş sistem tarayıcısında açılır.
      // Dönüş, Rust tarafındaki loopback dinleyicisine (127.0.0.1:7890) gelir; Rust kodu
      // state'e yazar, biz de burada yoklayıp token değişimini tamamlıyoruz.
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('start_oauth_listener');
      const { open } = await import('@tauri-apps/plugin-shell');
      await open(authUrl);

      const result = await this.waitForTauriResult();
      if (!result) {
        throw new Error('Google girişi tamamlanmadı (zaman aşımı). Lütfen tekrar deneyin.');
      }
      if (result.error) {
        throw new Error(`Google girişi reddedildi: ${result.error}`);
      }
      if (result.code) {
        const err = await this.handleCode(result.code);
        if (err) throw new Error(err);
        if (!this.user) throw new Error('Google bağlantısı kurulamadı (token alınamadı).');
      }
      return;
    }

    window.location.href = authUrl;
  }

  private async fetchUserInfo(token: string) {
    try {
      const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        this.user = { email: data.email, name: data.name, imageUrl: data.picture };
        await Preferences.set({ key: USER_KEY, value: JSON.stringify(this.user) });
      }
    } catch (e) {
      console.error('User info error', e);
    }
  }

  async signOut() {
    this.accessToken = null;
    this.user        = null;
    this.expiresAt   = 0;
    await secureTokens.remove({ key: STORAGE_KEY });
    await secureTokens.remove({ key: REFRESH_TOKEN_KEY });
    await Preferences.remove({ key: USER_KEY });
    await secureTokens.remove({ key: CODE_VERIFIER_KEY });
    await Preferences.remove({ key: EXPIRES_AT_KEY });
    // NOT: EVER_CONNECTED_KEY BİLEREK silinmiyor — bu fonksiyon hem
    // otomatik oturum-düşmesi hem manuel çıkışta kullanılıyor olabilir;
    // "daha önce bağlıydı" bilgisini kaybetmemek için sadece disconnect()
    // bu flag'i temizler.
  }

  /** Kullanıcının kendi isteğiyle bağlantıyı TAMAMEN kesmesi (manuel "çıkış"). */
  async disconnect() {
    // Google tarafında da token'ı iptal et (en iyi çaba). Yalnızca yerelde silmek, çalınmış bir token
    // kopyasını Google'da geçerli bırakırdı. Ağ yoksa/başarısız olursa yerel çıkış yine yapılır.
    try {
      const { value: refresh } = await secureTokens.get({ key: REFRESH_TOKEN_KEY });
      const token = refresh || this.accessToken;
      if (token) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        try {
          await fetch('https://oauth2.googleapis.com/revoke', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ token }).toString(),
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timer);
        }
      }
    } catch {
      /* iptal edilemedi: yerel çıkışa devam */
    }
    await this.signOut();
    await Preferences.remove({ key: EVER_CONNECTED_KEY });
  }

  /**
   * Daha önce en az bir kez başarıyla bağlanılmış mı? init() sonrası
   * googleUser hâlâ null ise, bu true dönüyorsa demek ki oturum
   * (refresh token) geçersiz olmuş — kullanıcıya "yeniden bağlan" diye
   * özel bir uyarı gösterilmeli, "hiç bağlanmadın" değil.
   */
  async wasEverConnected(): Promise<boolean> {
    const { value } = await Preferences.get({ key: EVER_CONNECTED_KEY });
    return value === '1';
  }

  private async apiRequest(url: string, options: RequestInit = {}): Promise<Response> {
    if (!this.accessToken || Date.now() > this.expiresAt - 60000) {
      const result = await this.refresh();
      if (result === 'invalid') {
        await this.signOut();
        throw new Error('Oturum kapalı. Lütfen tekrar giriş yapın.');
      }
      if (result === 'network') {
        throw new Error('İnternet bağlantısı yok. Bağlantınızı kontrol edip tekrar deneyin.');
      }
    }

    const headers = new Headers(options.headers);
    headers.set('Authorization', `Bearer ${this.accessToken}`);
    let res = await fetch(url, { ...options, headers });

    if (res.status === 401) {
      const result = await this.refresh();
      if (result === 'ok') {
        headers.set('Authorization', `Bearer ${this.accessToken}`);
        res = await fetch(url, { ...options, headers });
      } else if (result === 'invalid') {
        await this.signOut();
        throw new Error('Oturum süresi doldu. Lütfen tekrar giriş yapın.');
      } else {
        throw new Error('İnternet bağlantısı yok. Bağlantınızı kontrol edip tekrar deneyin.');
      }
    }

    return res;
  }

  async listBackups(): Promise<DriveFile[]> {
    try {
      const q   = encodeURIComponent("name contains 'backup_' and trashed = false");
      const url = `${DRIVE_API}?q=${q}&fields=files(id, name, createdTime)&orderBy=createdTime desc`;
      const res = await this.apiRequest(url);
      const data = await res.json();
      return data.files || [];
    } catch { return []; }
  }

  async uploadBackup(jsonData: string): Promise<boolean> {
    try {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
      const metadata  = { name: `backup_${timestamp}.json`, mimeType: 'application/json' };
      const formData  = new FormData();
      formData.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
      formData.append('file',     new Blob([jsonData],                  { type: 'application/json' }));
      const res = await this.apiRequest(`${DRIVE_UPLOAD_API}?uploadType=multipart`, { method: 'POST', body: formData });
      return res.ok;
    } catch { return false; }
  }

  async downloadBackup(fileId: string): Promise<string | null> {
    try {
      const res = await this.apiRequest(`${DRIVE_API}/${fileId}?alt=media`);
      return res.ok ? await res.text() : null;
    } catch { return null; }
  }

  async deleteBackup(fileId: string): Promise<boolean> {
    try {
      const res = await this.apiRequest(`${DRIVE_API}/${fileId}`, { method: 'DELETE' });
      return res.ok;
    } catch { return false; }
  }

  getUser() { return this.user; }

  getSessionRemainingMinutes(): number | null {
    if (!this.accessToken || !this.expiresAt) return null;
    const remaining = this.expiresAt - Date.now();
    if (remaining <= 0) return 0;
    return Math.floor(remaining / 60000);
  }

  isSessionExpired(): boolean {
    if (!this.expiresAt) return true;
    return Date.now() > this.expiresAt;
  }
}

export const googleDriveService = new GoogleDriveService();
