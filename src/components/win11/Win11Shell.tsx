import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AppWindow,
  ChevronRight,
  ChartColumn,
  Download,
  Info,
  Monitor,
  MonitorSmartphone,
  Search,
  Settings as SettingsIcon,
  Share2,
  Trash2,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { UI_THEME_LABELS, UI_THEME_ORDER, type UiTheme } from '../../types/theme';

/**
 * Win11Shell — Windows 11 (Fluent) görev çubuğu ve Başlat menüsü.
 *
 * Tasarım referansı: win11React (blueedgetechno/win11React).
 *  - 48px yüksekliğinde, ortalanmış ikonlara sahip akrilik görev çubuğu
 *  - Ekranın altından açılan, 8px köşe yarıçaplı akrilik Başlat menüsü
 *  - "Segoe UI Variable" tipografisi ve #0067C0 vurgu rengi
 *  - Arama alanı gerçekten çalışır: sabitlenmiş kutucukları filtreler
 *
 * Win95Shell'de olduğu gibi tüm eylemler (Ayarlar, Yedekle, Paylaş, Sil,
 * Bilgi, Hakkında) Başlat menüsünde toplanıyor. Ek olarak tema seçenekleri
 * doğrudan menüde bulunur; kullanıcı Win95'e veya klasik görünüme tek
 * dokunuşla geçebilir.
 */

interface Win11ShellProps {
  onOpenDataBackup: () => void;
  onOpenSettings: () => void;
  onShareMonthlyStats: () => void;
  onClearMonthlyStats: () => void;
  onOpenBilgi: () => void;
  onOpenAbout: () => void;
  onOpenYearlyStats: () => void;
  canShare: boolean;
  canClear: boolean;
  uiTheme: UiTheme;
  onSetUiTheme: (theme: UiTheme) => void;
  userLabel?: string;
}

interface StartTile {
  id: string;
  label: string;
  hint: string;
  icon: React.ReactNode;
  tone: string;
  onClick: () => void;
  disabled?: boolean;
}

const pad = (value: number) => String(value).padStart(2, '0');

const getInitials = (label: string) => {
  const parts = label.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MT';
  const first = parts[0]?.[0] ?? 'M';
  const last = parts.length > 1 ? parts[parts.length - 1][0] : (parts[0]?.[1] ?? 'T');
  return `${first}${last}`.toLocaleUpperCase('tr-TR');
};

export const Win11Shell: React.FC<Win11ShellProps> = ({
  onOpenDataBackup,
  onOpenSettings,
  onShareMonthlyStats,
  onClearMonthlyStats,
  onOpenBilgi,
  onOpenAbout,
  onOpenYearlyStats,
  canShare,
  canClear,
  uiTheme,
  onSetUiTheme,
  userLabel,
}) => {
  const [startOpen, setStartOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [now, setNow] = useState(() => new Date());
  const searchRef = useRef<HTMLInputElement | null>(null);

  const isShareAvailable = Capacitor.isNativePlatform() || !!navigator.share;
  const displayName = userLabel?.trim() || 'Mesai Takip';

  // Arama sorgusu yalnızca kapatma anında sıfırlanır. Bunu effect içinde
  // yapmak "setState in effect" (cascading render) hatasına yol açıyordu;
  // kapatma tek bir yardımcıdan geçtiği için sıfırlama da burada yapılıyor.
  const closeStart = useCallback(() => {
    setStartOpen(false);
    setQuery('');
  }, []);

  const openStart = useCallback(() => setStartOpen(true), []);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!startOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeStart();
    };

    window.addEventListener('keydown', onKeyDown);

    // Mobilde otomatik odak klavyeyi istemeden açıyor; yalnızca fare/kalem
    // bulunan cihazlarda arama alanına odaklan.
    const finePointer = window.matchMedia?.('(pointer: fine)').matches;
    if (finePointer) {
      window.setTimeout(() => searchRef.current?.focus(), 40);
    }

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [startOpen, closeStart]);

  const tiles: StartTile[] = useMemo(() => {
    const items: StartTile[] = [
      {
        id: 'stats',
        label: 'İstatistikler',
        hint: 'Yıllık özet ve ısı haritası',
        icon: <ChartColumn />,
        tone: 'sky',
        onClick: onOpenYearlyStats,
      },
      {
        id: 'settings',
        label: 'Ayarlar',
        hint: 'Maaş, izin ve görünüm',
        icon: <SettingsIcon />,
        tone: 'blue',
        onClick: onOpenSettings,
      },
      {
        id: 'backup',
        label: 'Veri Yedekle',
        hint: 'Drive veya cihaz',
        icon: <Download />,
        tone: 'green',
        onClick: onOpenDataBackup,
      },
    ];

    if (isShareAvailable) {
      items.push({
        id: 'share',
        label: 'Aylık Raporu Paylaş',
        hint: canShare ? 'Bu ayın özeti' : 'Bu ay veri yok',
        icon: <Share2 />,
        tone: 'indigo',
        onClick: onShareMonthlyStats,
        disabled: !canShare,
      });
    }

    items.push(
      {
        id: 'clear',
        label: 'Aylık Verileri Sil',
        hint: canClear ? 'Bu ayın kayıtları' : 'Silinecek veri yok',
        icon: <Trash2 />,
        tone: 'red',
        onClick: onClearMonthlyStats,
        disabled: !canClear,
      },
      {
        id: 'bilgi',
        label: 'Bilgi ve Duyurular',
        hint: 'Sürüm notları',
        icon: <AlertTriangle />,
        tone: 'amber',
        onClick: onOpenBilgi,
      },
      {
        id: 'about',
        label: 'Hakkında',
        hint: 'Uygulama bilgisi',
        icon: <Info />,
        tone: 'slate',
        onClick: onOpenAbout,
      }
    );

    return items;
  }, [
    canClear,
    canShare,
    isShareAvailable,
    onClearMonthlyStats,
    onOpenAbout,
    onOpenBilgi,
    onOpenDataBackup,
    onOpenSettings,
    onOpenYearlyStats,
    onShareMonthlyStats,
  ]);

  const normalizedQuery = query.trim().toLocaleLowerCase('tr-TR');
  const filteredTiles = normalizedQuery
    ? tiles.filter((tile) => `${tile.label} ${tile.hint}`.toLocaleLowerCase('tr-TR').includes(normalizedQuery))
    : tiles;

  const recommended = useMemo(
    () =>
      [
        {
          id: 'stats',
          label: 'İstatistikler',
          detail: 'Yıllık özet, ısı haritası ve kazanç dağılımı',
          icon: <ChartColumn />,
          tone: 'sky',
          onClick: onOpenYearlyStats,
          disabled: false,
          visible: true,
        },
        {
          id: 'share',
          label: 'Aylık raporu paylaş',
          detail: canShare ? 'Bu ayın özetini gönder' : 'Bu ay için veri yok',
          icon: <Share2 />,
          tone: 'indigo',
          onClick: onShareMonthlyStats,
          disabled: !canShare,
          visible: isShareAvailable,
        },
        {
          id: 'backup',
          label: 'Verileri yedekle',
          detail: 'Google Drive veya cihaz',
          icon: <Download />,
          tone: 'green',
          onClick: onOpenDataBackup,
          disabled: false,
          visible: true,
        },
        {
          id: 'bilgi',
          label: 'Bilgi ve duyurular',
          detail: 'Güncelleme notlarını görüntüle',
          icon: <AlertTriangle />,
          tone: 'amber',
          onClick: onOpenBilgi,
          disabled: false,
          visible: true,
        },
      ].filter(
        (item) =>
          item.visible &&
          (!normalizedQuery ||
            `${item.label} ${item.detail}`.toLocaleLowerCase('tr-TR').includes(normalizedQuery))
      ),
    [canShare, isShareAvailable, normalizedQuery, onOpenBilgi, onOpenDataBackup, onOpenYearlyStats, onShareMonthlyStats]
  );

  const closeAndRun = (action: () => void) => () => {
    closeStart();
    action();
  };

  // Görev çubuğundaki arama kutusu: yazarken Başlat menüsü açılır ve
  // sabitlenmiş kutucuklar/öneriler anında filtrelenir.
  const handleSearchChange = (value: string) => {
    setQuery(value);
    if (value.trim()) openStart();
  };

  const runFirstResult = () => {
    if (!normalizedQuery) return;
    const firstTile = filteredTiles.find((tile) => !tile.disabled);
    if (firstTile) {
      closeStart();
      firstTile.onClick();
      return;
    }
    const firstRecommended = recommended.find((item) => !item.disabled);
    if (firstRecommended) {
      closeStart();
      firstRecommended.onClick();
    }
  };

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      closeStart();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      runFirstResult();
    }
  };

  const themeIcons: Record<UiTheme, React.ReactNode> = {
    modern: <Monitor />,
    win11: <AppWindow />,
    win95: <MonitorSmartphone />,
  };

  const timeText = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const dateText = now.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });

  return (
    <>
      {startOpen && (
        <div
          className="win11-start-backdrop"
          onClick={closeStart}
          aria-hidden="true"
        />
      )}

      {startOpen && (
        <div className="win11-start-menu" role="dialog" aria-label="Başlat menüsü">
          <div className="win11-start-scroll">
            <section className="win11-start-section">
              <div className="win11-start-heading">
                <span>Sabitlenmiş</span>
                <span className="win11-start-count">{filteredTiles.length}</span>
              </div>

              {filteredTiles.length > 0 ? (
                <div className="win11-start-grid">
                  {filteredTiles.map((tile) => (
                    <button
                      key={tile.id}
                      type="button"
                      className="win11-start-tile"
                      onClick={closeAndRun(tile.onClick)}
                      disabled={tile.disabled}
                      title={tile.hint}
                    >
                      <span className={`win11-tile-icon win11-tone-${tile.tone}`}>{tile.icon}</span>
                      <span className="win11-start-tile-label">{tile.label}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="win11-start-empty">"{query.trim()}" için sonuç bulunamadı.</p>
              )}
            </section>

            {recommended.length > 0 && (
              <section className="win11-start-section">
                <div className="win11-start-heading">
                  <span>Önerilen</span>
                </div>
                <div className="win11-start-actions">
                  {recommended.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="win11-start-action"
                      onClick={closeAndRun(item.onClick)}
                      disabled={item.disabled}
                    >
                      <span className={`win11-action-icon win11-tone-${item.tone}`}>{item.icon}</span>
                      <span className="win11-start-action-text">
                        <strong>{item.label}</strong>
                        <small>{item.detail}</small>
                      </span>
                      <ChevronRight className="win11-start-action-chevron" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section className="win11-start-section win11-start-section--themes">
              <div className="win11-start-heading">
                <span>Görünüm</span>
              </div>
              <div className="win11-theme-options">
                {UI_THEME_ORDER.map((theme) => (
                  <button
                    key={theme}
                    type="button"
                    className={`win11-theme-option${theme === uiTheme ? ' is-active' : ''}`}
                    onClick={() => onSetUiTheme(theme)}
                    aria-pressed={theme === uiTheme}
                  >
                    <span className="win11-theme-option-icon">{themeIcons[theme]}</span>
                    <span>{UI_THEME_LABELS[theme]}</span>
                  </button>
                ))}
              </div>
            </section>
          </div>

          <div className="win11-start-footer">
            <div className="win11-start-user">
              <span className="win11-start-avatar">{getInitials(displayName)}</span>
              <span className="win11-start-user-name">{displayName}</span>
            </div>
          </div>
        </div>
      )}

      <div className="win11-taskbar">
        <div className="win11-taskbar-inner">
          <div className="win11-taskbar-left">
            <button
              type="button"
              className={`win11-taskbar-button win11-start-button${startOpen ? ' is-open' : ''}`}
              onClick={() => (startOpen ? closeStart() : openStart())}
              aria-label="Başlat"
              aria-expanded={startOpen}
              title="Başlat"
            >
              <span className="win11-logo" aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </span>
            </button>

            {/* Arama artık ikon değil: doğrudan yazılabilen bir kutu. Yazarken
                Başlat menüsü açılır ve sonuçlar filtrelenir; Enter ilk sonucu açar. */}
            <div
              className={`win11-taskbar-search${query ? ' has-value' : ''}`}
              onClick={() => searchRef.current?.focus()}
            >
              <Search className="win11-search-glyph" aria-hidden="true" />
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(event) => handleSearchChange(event.target.value)}
                onFocus={openStart}
                onKeyDown={handleSearchKeyDown}
                placeholder="Ara"
                aria-label="Uygulama ara"
                enterKeyHint="search"
                autoComplete="off"
                spellCheck={false}
              />
            </div>

            <button
              type="button"
              className="win11-taskbar-button win11-taskbar-app"
              onClick={onOpenAbout}
              aria-label="Mesai Takip Hakkında"
              title="Mesai Takip"
            >
              <img
                src={`${import.meta.env.BASE_URL}app_icon_win11.png`}
                alt=""
                draggable={false}
              />
              <span className="win11-taskbar-app-dot" aria-hidden="true" />
            </button>

            {/* Bilgi ve Duyurular — Başlat menüsündeki ile aynı pencereyi açar. */}
            <button
              type="button"
              className="win11-taskbar-button win11-taskbar-bilgi"
              onClick={onOpenBilgi}
              aria-label="Bilgi ve Duyurular"
              title="Bilgi ve Duyurular"
            >
              <AlertTriangle aria-hidden="true" />
            </button>
          </div>

          <div className="win11-taskbar-tray">
            <div className="win11-tray-clock" aria-label={`${timeText} ${dateText}`}>
              <span>{timeText}</span>
              <span>{dateText}</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

Win11Shell.displayName = 'Win11Shell';
