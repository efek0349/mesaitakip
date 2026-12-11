import React, { lazy, Suspense } from 'react';
import { ToastTailwind } from './ToastTailwind';
// Win95 varyantı LAZY: react95 JS+CSS'i yalnızca Win95 teması etkinken yüklensin
// diye (ana pakete girmesin). Bkz. loadWin95Bundle.ts.
const ToastWin95 = lazy(() =>
  import('./win95/ToastWin95').then((m) => ({ default: m.ToastWin95 })),
);

interface ToastProps {
  win95Enabled: boolean;
}

/**
 * Toast — router component. win95Enabled prop'una göre seçim yapar.
 * Bu component'in mantığı (toastEmitter subscribe) çok basit olduğu için
 * ayrı bir hook'a çıkarılmadı — her iki görsel versiyon kendi state'ini
 * tutuyor (ikisi de aynı toastEmitter'a subscribe oluyor, çelişki riski yok
 * çünkü her zaman sadece biri DOM'da render ediliyor).
 */
export const Toast: React.FC<ToastProps> = ({ win95Enabled }) => {
  if (win95Enabled) {
    return (
      <Suspense fallback={null}>
        <ToastWin95 />
      </Suspense>
    );
  }
  return <ToastTailwind />;
};
