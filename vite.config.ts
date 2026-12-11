import { createHash } from 'node:crypto';
import { createLogger, defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// @react95/core 9.7.1'in CSS'inde `::hover`, `::focus`, `::active` yazım hatası var (tek iki nokta üst üste
// olmalıydı). lightningcss küçültme sırasında bunları uyarı olarak basıyor; çıktıyı etkilemez, yalnızca gürültü.
// Başka hiçbir uyarı gizlenmez.
const logger = createLogger();
const originalWarn = logger.warn;
logger.warn = (msg, options) => {
  if (msg.includes('[lightningcss minify]') && msg.includes('is not recognized as a valid pseudo-element')) return;
  originalWarn(msg, options);
};

const sha256 = (text: string) => `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;

const originOf = (value?: string): string | null => {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
};

// Google Analytics / Tag Manager'ın çalışması için gereken adresler.
// Analitiği kaldırırsanız bu liste ve index.html'deki GTM/gtag betikleri birlikte silinebilir.
const ANALYTICS_HOSTS = [
  'https://www.googletagmanager.com',
  'https://*.googletagmanager.com',
  'https://www.google-analytics.com',
  'https://*.google-analytics.com',
  'https://*.analytics.google.com',
  'https://stats.g.doubleclick.net',
];

/**
 * Üretim derlemesine <meta http-equiv="Content-Security-Policy"> ekler.
 *
 * - index.html'deki SATIR İÇİ <script> ve <style> blokları için SHA-256 hash'leri derleme
 *   sırasında otomatik hesaplanır; 'unsafe-inline' KULLANILMAZ. index.html'i düzenleseniz de
 *   politika kendini günceller.
 * - Drive için kullanılan Cloudflare Worker adresi (VITE_WORKER_URL) connect-src'ye eklenir.
 * - Yalnızca `vite build`'de çalışır; geliştirme sunucusu (HMR) etkilenmez.
 *
 * Not: meta etiketi frame-ancestors, report-uri ve sandbox yönergelerini desteklemez; bunlar için
 * HTTP başlığı gerekir (GitHub Pages başlık eklemeye izin vermez).
 */
function cspPlugin(env: Record<string, string>): Plugin {
  return {
    name: 'mesai-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const inlineScripts = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
          .map((m) => m[1])
          .filter((s) => s.trim() !== '');
        const inlineStyles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);

        const workerOrigin = originOf(env.VITE_WORKER_URL);
        if (!workerOrigin) {
          console.warn('[mesai-csp] VITE_WORKER_URL tanımlı değil: web üzerinden Google Drive girişi CSP tarafından engellenir.');
        }

        const directives: Record<string, string[]> = {
          'default-src': ["'self'"],
          'script-src': ["'self'", ...inlineScripts.map(sha256), 'https://www.googletagmanager.com'],
          'style-src': ["'self'", ...inlineStyles.map(sha256)],
          'img-src': ["'self'", 'data:', 'blob:', ...ANALYTICS_HOSTS],
          'font-src': ["'self'", 'data:'],
          'connect-src': [
            "'self'",
            'https://www.googleapis.com',
            'https://oauth2.googleapis.com',
            'https://mesaitakip.github.io',
            'https://api.github.com',
            ...(workerOrigin ? [workerOrigin] : []),
            ...ANALYTICS_HOSTS,
            'ipc:', // Tauri masaüstü IPC
            'http://ipc.localhost',
          ],
          'frame-src': ["'self'", 'https://www.googletagmanager.com'],
          'worker-src': ["'self'"],
          'manifest-src': ["'self'"],
          'object-src': ["'none'"],
          'base-uri': ["'self'"],
          'form-action': ["'self'"],
        };
        const policy = Object.entries(directives)
          .map(([name, values]) => `${name} ${values.join(' ')}`)
          .join('; ');
        const meta = `<meta http-equiv="Content-Security-Policy" content="${policy}" />`;

        // CSP yalnızca kendisinden SONRA gelen içeriği kapsar: charset'ten hemen sonra (yoksa <head>'in başına) koy.
        if (/<meta[^>]*charset[^>]*>/i.test(html)) {
          return html.replace(/(<meta[^>]*charset[^>]*>)/i, `$1\n    ${meta}`);
        }
        return html.replace(/<head[^>]*>/i, (m) => `${m}\n    ${meta}`);
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    base: '/',
    customLogger: logger,
    plugins: [react({ compiler: true }), tailwindcss(), cspPlugin(env)],
    // Tailwind 4 @tailwindcss/vite ile çalışır; PostCSS yapılandırması GEREKMEZ. Satır içi (boş) bir
    // yapılandırma vermek, kökte kalmış eski postcss.config.js dosyasının aranıp yüklenmesini engeller
    // (eski dosya yüklü olmayan @tailwindcss/postcss eklentisini isteyip derlemeyi kırıyordu).
    css: { postcss: { plugins: [] } },
    server: {
      host: 'localhost',
      port: 3000,
      watch: {
        ignored: ['**/src-tauri/**'],
      },
    },
    build: {
      outDir: 'dist',
      rolldownOptions: {
        treeshake: {
          // @react95/icons package.json'unda "sideEffects: false" bildirmiyor; bu yüzden TaskBar'ın
          // tek bir ikon (Logo) için yaptığı import, TÜM ikon kütüphanesini (~4 MB) pakete sokuyor.
          // İkon modülleri yan etkisiz olduğundan kullanılmayanlar güvenle atılabilir.
          moduleSideEffects: (id: string) => !id.includes('/@react95/icons/'),
        },
      },
    },
  };
});
