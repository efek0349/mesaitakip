import { useLayoutEffect } from 'react';

/**
 * Win95 görev çubuğundaki "Start" düğmesinin etiketini Türkçeleştirir.
 *
 * @react95/core'un TaskBar bileşeni etiketi kaynakta SABİT yazıyor (`children: "Start"`); dışarıdan
 * değiştirmek için bir prop yok. Etiket, düğmenin içinde (ikonun yanında) sade bir METİN DÜĞÜMÜ olarak duruyor.
 * Bu kanca o metin düğümünün değerini değiştirir. Paketi yamamaktan (patch-package) daha az kırılgandır ve
 * ekran okuyucular için erişilebilir ad da doğru ("Başlat") kalır.
 *
 * React etiketi tekrar yazmaz: çocuk metni her render'da aynı ("Start") olduğu için DOM'a dokunmaz. TaskBar yine
 * de yeniden bağlanırsa (remount) MutationObserver değeri tekrar uygular. react95'in iç yapısı değişir ve düğme
 * bulunamazsa hiçbir şey yapmaz (etiket "Start" olarak kalır, uygulama bozulmaz).
 */
const TASKBAR_SELECTOR = '.win95-taskbar-safe-area';
const START_BUTTON_SELECTOR = `${TASKBAR_SELECTOR} > button[aria-haspopup="menu"]`;

export const useWin95StartLabel = (label: string = 'Başlat'): void => {
  useLayoutEffect(() => {
    const apply = () => {
      const button = document.querySelector<HTMLElement>(START_BUTTON_SELECTOR);
      if (!button) return;
      button.childNodes.forEach((node) => {
        if (node.nodeType === Node.TEXT_NODE && node.nodeValue === 'Start') node.nodeValue = label;
      });
    };
    apply();

    const taskbar = document.querySelector(TASKBAR_SELECTOR);
    if (!taskbar) return;
    const observer = new MutationObserver(apply);
    observer.observe(taskbar, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [label]);
};
