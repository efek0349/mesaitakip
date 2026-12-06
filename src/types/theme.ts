/**
 * Uygulamanın görünüm (UI) teması.
 *
 * - modern : mevcut Tailwind tasarımı (açık/koyu)
 * - win11  : Windows 11 Fluent tasarımı (açık/koyu)
 * - win95  : React95 tabanlı retro masaüstü (her zaman açık)
 *
 * `Theme` yalnızca modern/win11 için açık-koyu tercihini taşır.
 */
export type UiTheme = 'modern' | 'win11' | 'win95';
export type Theme = 'light' | 'dark';
export type Win95Font = 'pixel' | 'system';
export type FontScale = 'small' | 'medium' | 'large' | 'xlarge';

export const UI_THEME_LABELS: Record<UiTheme, string> = {
  modern: 'Klasik',
  win11: 'Windows 11',
  win95: 'Windows 95',
};

export const UI_THEME_ORDER: UiTheme[] = ['modern', 'win11', 'win95'];

export const getNextUiTheme = (theme: UiTheme): UiTheme => {
  const index = UI_THEME_ORDER.indexOf(theme);
  return UI_THEME_ORDER[(index + 1) % UI_THEME_ORDER.length];
};
