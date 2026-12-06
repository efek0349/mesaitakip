import type { UiTheme } from '../types/theme';

/**
 * Tema -> uygulama ikonu eşlemesi.
 *
 * Klasik ve Windows 11 temaları aynı Fluent ikonu kullanır; Windows 95
 * temasında ise piksel ikon devreye girer. Bu yalnızca uygulama İÇİNDEKİ
 * görseller (açılış ekranı, tarayıcı favicon'u) içindir.
 *
 * NOT: Android ana ekran (launcher) ikonu artık tema ile DEĞİŞMEZ; her zaman
 * sabit Fluent/Win11 ikonu (@mipmap/ic_launcher) kullanılır. Tema bağımlı
 * launcher ikonu (activity-alias) bazı cihazlarda uygulamanın ana ekranda
 * görünmemesine yol açtığı için kaldırıldı.
 */
const APP_ICON_FILES: Record<UiTheme, string> = {
  modern: 'app_icon_win11.png',
  win11: 'app_icon_win11.png',
  win95: 'app_icon_win95.png',
};

export const getAppIconSrc = (uiTheme: UiTheme): string =>
  `${import.meta.env.BASE_URL}${APP_ICON_FILES[uiTheme]}`;

const syncFavicon = (uiTheme: UiTheme) => {
  if (typeof document === 'undefined') return;

  let link = document.getElementById('app-favicon') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.id = 'app-favicon';
    link.rel = 'icon';
    document.head.appendChild(link);
  }

  link.type = 'image/png';
  link.href = getAppIconSrc(uiTheme);
};

/**
 * Tema değiştiğinde yalnızca tarayıcı sekmesi ikonunu (favicon) günceller.
 * Android launcher ikonu sabittir; burada native bir çağrı yapılmaz.
 */
export const syncAppIcon = (uiTheme: UiTheme) => {
  syncFavicon(uiTheme);
};