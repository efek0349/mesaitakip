import React from 'react';
import { AppWindow, Check, Monitor, Moon, Palette, Sun } from 'lucide-react';
import { useTheme } from '../hooks/useTheme';
import { UI_THEME_LABELS, UI_THEME_ORDER, type UiTheme } from '../types/theme';

/**
 * Görünüm seçici — üç UI teması (Klasik / Windows 11 / Windows 95) ve
 * modern/win11 için açık-koyu mod.
 *
 * Win95 seçiliyken koyu mod düğmesi gizlenir: Win95 teması her zaman klasik
 * açık renklerle çalışır (mevcut davranış korunuyor).
 */

const ThemePreview: React.FC<{ theme: UiTheme }> = ({ theme }) => {
  if (theme === 'win95') {
    return (
      <div className="relative h-14 w-full overflow-hidden rounded-md bg-[#008080]">
        <div className="absolute left-1/2 top-1/2 h-8 w-11 -translate-x-1/2 -translate-y-1/2 border-2 border-white bg-[#c3c7cb] shadow-[2px_2px_0_rgba(0,0,0,0.35)]">
          <div className="flex h-2 items-center justify-between bg-[#000080] px-1">
            <span className="h-1 w-4 bg-white/70" />
            <span className="flex gap-0.5">
              <i className="h-1 w-1 bg-[#c3c7cb]" />
              <i className="h-1 w-1 bg-[#c3c7cb]" />
              <i className="h-1 w-1 bg-[#c3c7cb]" />
            </span>
          </div>
          <div className="p-1">
            <div className="mb-1 h-1 w-7 bg-[#808080]" />
            <div className="h-1 w-9 bg-[#808080]" />
          </div>
        </div>
        <div className="absolute bottom-1 left-1 right-1 flex h-2 items-center gap-1 border-t border-white/50 bg-[#c3c7cb] px-1">
          <span className="h-1 w-3 bg-[#000080]" />
          <span className="ml-auto h-1 w-2 bg-[#808080]" />
        </div>
      </div>
    );
  }

  if (theme === 'win11') {
    return (
      <div className="relative h-14 w-full overflow-hidden rounded-md bg-[#0b4d9b]">
        <div className="absolute -left-4 -top-6 h-16 w-16 rounded-full bg-cyan-300/70 blur-xl" />
        <div className="absolute -right-5 top-0 h-20 w-20 rounded-full bg-blue-500/80 blur-xl" />
        <div className="absolute bottom-0 left-0 right-0 h-9 bg-gradient-to-t from-[#06245c] via-[#0a3f8f] to-transparent" />
        <div className="absolute left-1/2 top-1/2 h-8 w-12 -translate-x-1/2 -translate-y-1/2 rounded-md border border-white/50 bg-white/75 text-[#1a1a1a] shadow-lg backdrop-blur-md">
          <div className="flex items-center justify-between border-b border-black/5 px-1 py-0.5">
            <span className="h-0.5 w-4 rounded bg-black/30" />
            <span className="flex gap-0.5">
              <i className="h-0.5 w-0.5 rounded-full bg-black/40" />
              <i className="h-0.5 w-0.5 rounded-full bg-black/40" />
              <i className="h-0.5 w-0.5 rounded-full bg-black/40" />
            </span>
          </div>
          <div className="space-y-0.5 p-1">
            <span className="block h-1 w-8 rounded bg-blue-500/40" />
            <span className="block h-1 w-6 rounded bg-black/15" />
          </div>
        </div>
        <div className="absolute bottom-1 left-1/2 flex -translate-x-1/2 items-end gap-1">
          <span className="h-2 w-2 rounded-sm bg-white/80" />
          <span className="h-2 w-2 rounded-sm bg-white/50" />
          <span className="h-2 w-2 rounded-sm bg-white/30" />
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-14 w-full overflow-hidden rounded-md bg-gradient-to-br from-blue-400 via-indigo-500 to-purple-600">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.45),transparent_45%)]" />
      <div className="absolute left-1/2 top-1/2 flex h-8 w-12 -translate-x-1/2 -translate-y-1/2 flex-col gap-1 rounded-lg bg-white/90 p-1 shadow-lg">
        <span className="h-1.5 w-5 rounded bg-blue-500" />
        <span className="h-1 w-8 rounded bg-gray-300" />
        <span className="h-1 w-6 rounded bg-gray-200" />
      </div>
    </div>
  );
};

export const AppearanceSwitcher: React.FC = () => {
  const { uiTheme, setUiTheme, theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <div className="bg-gray-100 dark:bg-gray-700/50 p-4 rounded-xl border border-transparent dark:border-white/5 transition-all">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-sm">
            <Palette className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-semibold text-gray-800 dark:text-white leading-none">Görünüm</h3>
            <p className="text-[0.625rem] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-tight mt-1.5 leading-none">
              {UI_THEME_LABELS[uiTheme]} AKTİF
            </p>
          </div>
        </div>

        {uiTheme !== 'win95' && (
          <button
            onClick={toggleTheme}
            aria-label={isDark ? 'Açık moda geç' : 'Koyu moda geç'}
            aria-pressed={isDark}
            className={`relative inline-flex items-center h-6 rounded-full w-11 transition-colors duration-300 focus:outline-hidden focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 dark:focus:ring-offset-gray-800 ${isDark ? 'bg-indigo-600' : 'bg-gray-300'}`}
          >
            <span
              className={`inline-flex items-center justify-center w-4 h-4 transform bg-white rounded-full shadow-xs transition-transform duration-300 ${isDark ? 'translate-x-6' : 'translate-x-1'}`}
            >
              {isDark ? <Moon className="w-2.5 h-2.5 text-indigo-600" /> : <Sun className="w-2.5 h-2.5 text-amber-500" />}
            </span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 mt-3">
        {UI_THEME_ORDER.map((item) => {
          const selected = item === uiTheme;
          return (
            <button
              key={item}
              onClick={() => setUiTheme(item)}
              className={`relative rounded-lg p-1 text-left transition-all active:scale-95 ${
                selected
                  ? 'bg-white dark:bg-gray-800 ring-2 ring-blue-500 shadow-sm'
                  : 'bg-white/50 dark:bg-gray-800/40 ring-1 ring-gray-200 dark:ring-gray-700 hover:bg-white dark:hover:bg-gray-800'
              }`}
              aria-pressed={selected}
            >
              <ThemePreview theme={item} />
              <span className="mt-1 flex items-center justify-between gap-1 px-0.5">
                <span className="flex items-center gap-1 text-[0.5625rem] font-black uppercase tracking-tight text-gray-700 dark:text-gray-200">
                  {item === 'win11' ? <AppWindow className="w-2.5 h-2.5" /> : <Monitor className="w-2.5 h-2.5" />}
                  {UI_THEME_LABELS[item]}
                </span>
                {selected && <Check className="w-3 h-3 text-blue-500" />}
              </span>
            </button>
          );
        })}
      </div>

      {uiTheme === 'win95' ? (
        <p className="mt-2 flex items-center gap-1.5 text-[0.5625rem] font-semibold text-gray-500 dark:text-gray-400">
          <Monitor className="w-3 h-3 flex-shrink-0" />
          Windows 95 her zaman klasik açık görünümle çalışır.
        </p>
      ) : (
        <p className="mt-2 text-[0.5625rem] font-semibold text-gray-500 dark:text-gray-400">
          {isDark ? 'Koyu' : 'Açık'} mod, {UI_THEME_LABELS[uiTheme]} temasıyla birlikte kullanılıyor.
        </p>
      )}
    </div>
  );
};
