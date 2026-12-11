import React from 'react';
import { Frame, ProgressBar } from '@react95/core';
// React95 global stilleri bu chunk ile birlikte gelir (bkz. win95Styles.ts).
import './win95Styles';

interface Win95SplashProps {
  appIconSrc: string;
  progress: number;
}

/**
 * Win95 açılış (splash) ekranı.
 *
 * App.tsx'ten AYRI, lazy yüklenen bir modüle taşındı: böylece `@react95/core`
 * (Frame/ProgressBar) hem JS hem CSS olarak yalnızca Win95 teması etkinse
 * indirilir; Windows 11 / Klasik ilk açılışında ana pakete girmez.
 */
export const Win95Splash: React.FC<Win95SplashProps> = ({ appIconSrc, progress }) => (
  <div className="win95-desktop fixed inset-0 flex items-center justify-center z-[9999]">
    <Frame className="win95-window-enter" boxShadow="out" style={{ width: 260, padding: '28px 24px' }}>
      <div className="flex flex-col items-center" style={{ gap: 16 }}>
        <img
          src={appIconSrc}
          alt="App Icon"
          style={{ width: 64, height: 64, objectFit: 'cover', imageRendering: 'pixelated' }}
        />
        <span style={{ fontSize: 15, fontWeight: 700, textAlign: 'center', lineHeight: 1.2 }}>
          Mesai Takip
        </span>
        <div style={{ width: '100%' }}>
          {/* ÖNEMLİ: ProgressBar'ın varsayılan genişliği 150px SABİT
              (React95'in kendi kaynak kodundan doğrulandı) — kapsayıcı
              div'in width:100% vermesi yetmiyor, ProgressBar'a width
              prop'u AYRICA verilmeli. Bu eksikti, bar her zaman 150px
              kalıp 260px'lik pencerenin solunda duruyordu. */}
          <ProgressBar
            percent={Math.min(100, Math.max(0, Math.round(progress)))}
            width="100%"
          />
        </div>
        <span style={{ fontSize: 11, textAlign: 'center' }}>
          {progress >= 100 ? 'Hazır!' : 'Veriler Yükleniyor...'}
        </span>
      </div>
    </Frame>
  </div>
);
