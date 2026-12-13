import React from 'react';
import { Download, Settings, Share2, Trash2, AlertTriangle, MonitorSmartphone, AppWindow, ChartColumn } from 'lucide-react';
import { Capacitor } from '@capacitor/core';

interface ActionIconsProps {
  onOpenDataBackup: () => void;
  onOpenSettings: () => void;
  onShareMonthlyStats: () => void;
  onClearMonthlyStats: () => void;
  onOpenBilgi: () => void;
  onOpenYearlyStats: () => void;
  onToggleWin95?: () => void;
  onToggleWin11?: () => void;
  canShare: boolean;
  canClear: boolean;
  className?: string;
}

export const ActionIcons: React.FC<ActionIconsProps> = React.memo(({
  onOpenDataBackup,
  onOpenSettings,
  onShareMonthlyStats,
  onClearMonthlyStats,
  onOpenBilgi,
  onOpenYearlyStats,
  onToggleWin95,
  onToggleWin11,
  canShare,
  canClear,
  className
}) => {
  const isShareAvailable = Capacitor.isNativePlatform() || !!navigator.share;

// Ortak buton geometrisi — TÜM ikon butonları (tema geçişleri, Ayarlar,
// Yedekle, Paylaş, Sil, Bilgi) bunu paylaşır. Önceden tema geçişleri ve Bilgi
// `p-2.5`/`border-b-4` (40px yüksek) iken Ayarlar/Yedekle/Paylaş/Sil
// `p-2`/`border-b-2` (34px) idi; bu yüzden ikonlar farklı boyutta kutularda
// duruyormuş gibi görünüyordu. Tek sınıfla hepsi aynı 40px'lik kutuya oturur.
  const buttonClass = "group relative flex items-center justify-center p-2.5 rounded-lg border-b-4 active:border-b-0 active:translate-y-1 transition-all overflow-hidden";

  return (
    <div className={`flex items-center justify-end gap-1.5 ${className}`}>      

      {/* Hızlı tema geçişleri — her ekran boyutunda ve yönde görünür. */}
      <div className="flex items-center gap-1.5">
        {/* Windows 11 Modu — Fluent görünüm */}
        {onToggleWin11 && (
          <button
            onClick={onToggleWin11}
            className={`${buttonClass} bg-gradient-to-br from-sky-400 to-blue-700 border-blue-900 text-white shadow-md`}
            aria-label="Windows 11 Görünümünü Aç"
            title="Windows 11 Görünümünü Aç"
          >
            <AppWindow className="w-4 h-4 relative z-10 group-hover:scale-110 transition-transform" />
          </button>
        )}

        {/* Win95 Modu — açılabilir retro görünüm */}
        {onToggleWin95 && (
          <button
            onClick={onToggleWin95}
            className={`${buttonClass} bg-gradient-to-br from-teal-500 to-teal-700 border-teal-900 text-white shadow-md`}
            aria-label="Win95 Görünümünü Aç"
            title="Win95 Görünümünü Aç"
          >
            <MonitorSmartphone className="w-4 h-4 relative z-10 group-hover:scale-110 transition-transform" />
          </button>
        )}
      </div>

      {/* İstatistikler — yıllık özet, ısı haritası ve kazanç dağılımı */}
      <button
        onClick={onOpenYearlyStats}
        className={`${buttonClass} bg-gradient-to-br from-cyan-500 to-sky-600 text-white shadow-[0_4px_10px_-2px_rgba(2,132,199,0.5),inset_0_1px_2px_rgba(255,255,255,0.4)] border-sky-800`}
        aria-label="İstatistikler"
        title="Yıllık İstatistikler"
      >
        <div className="absolute top-0 left-0 right-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
        <ChartColumn className="w-4 h-4 relative z-10 group-hover:scale-110 transition-transform" />
      </button>

      {/* Maaş Ayarları */}
      <button 
        onClick={onOpenSettings} 
        className={`${buttonClass} bg-gradient-to-br from-blue-500 to-blue-600 text-white shadow-[0_4px_10px_-2px_rgba(59,130,246,0.5),inset_0_1px_2px_rgba(255,255,255,0.4)] border-blue-800`}
        aria-label="Ayarlar"
      >
        <div className="absolute top-0 left-0 right-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
        <Settings className="w-4 h-4 relative z-10 group-hover:rotate-45 transition-transform duration-300" />
      </button>

      {/* Yedekle */}
      <button 
        onClick={onOpenDataBackup} 
        className={`${buttonClass} bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-[0_4px_10px_-2px_rgba(16,185,129,0.5),inset_0_1px_2px_rgba(255,255,255,0.4)] border-emerald-800`}
        aria-label="Veri Yedekle"
      >
        <div className="absolute top-0 left-0 right-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
        <Download className="w-4 h-4 relative z-10 group-active:translate-y-1 transition-transform" />
      </button>

      {/* Paylaş (native mobil ve web mobil) */}
      {isShareAvailable && (
        <button 
          onClick={() => canShare && onShareMonthlyStats()} 
          disabled={!canShare}
          className={`${buttonClass} ${
            canShare 
              ? 'bg-gradient-to-br from-indigo-500 to-indigo-600 text-white shadow-[0_4px_10px_-2px_rgba(79,70,229,0.5),inset_0_1px_2px_rgba(255,255,255,0.4)] border-indigo-800' 
              : 'bg-gray-100 dark:bg-gray-800 text-gray-400 opacity-40 cursor-not-allowed border-gray-300 dark:border-gray-900'
          }`}
          aria-label="Aylık Raporu Paylaş"
        >
          {canShare && <div className="absolute top-0 left-0 right-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />}
          <Share2 className="w-4 h-4 relative z-10 group-active:scale-90 transition-transform" />
        </button>
      )}

      {/* Sil */}
      <button 
        onClick={() => canClear && onClearMonthlyStats()} 
        disabled={!canClear}
        className={`${buttonClass} ${
          canClear 
            ? 'bg-gradient-to-br from-red-500 to-red-600 text-white shadow-[0_4px_10px_-2px_rgba(239,68,68,0.5),inset_0_1px_2px_rgba(255,255,255,0.4)] border-red-800' 
            : 'bg-gray-100 dark:bg-gray-800 text-gray-400 opacity-40 cursor-not-allowed border-gray-300 dark:border-gray-900'
        }`}
        aria-label="Aylık Verileri Sil"
      >
        {canClear && <div className="absolute top-0 left-0 right-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />}
        <Trash2 className="w-4 h-4 relative z-10 group-active:scale-110 transition-transform" />
      </button>

      {/* Bilgi ve Duyurular */}
      <button 
        onClick={onOpenBilgi} 
        className={`${buttonClass} bg-gradient-to-br from-gray-700 to-gray-900 border-gray-950 text-yellow-400 shadow-md`}
        aria-label="Bilgi ve Duyurular"
      >
        <AlertTriangle className="w-4 h-4 animate-pulse group-hover:scale-110 transition-transform" />
      </button>
    </div>
  );
});

ActionIcons.displayName = 'ActionIcons';
