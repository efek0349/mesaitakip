import React from 'react';
import { createPortal } from 'react-dom';
import { Modal, TitleBar, Frame, Button } from '@react95/core';
import { useModalCenterPosition } from '../../hooks/useModalCenterPosition';
import type { HelpContent } from '../../utils/settingsHelpContent';

interface InfoHelpWin95Props {
  content: HelpContent;
  /** Dikkat çekmek için buton "!" gösterir (örn. eksik izin uyarısı). */
  attention?: boolean;
}

/**
 * Küçük "i" butonu + açtığı Win95 açıklama penceresi.
 *
 * ÖNEMLİ: Pencere document.body'ye portal edilir. Ayarlar penceresi (React95 Modal) kendi
 * `transform: translate(x, y)` değerine sahip; bu yüzden içine normal render edilen bir Modal'ın
 * `position: fixed` konumu ekrana değil Ayarlar penceresine göre hesaplanıyor ve Ayarlar'ın x
 * kaydırması üstüne eklenip pencereyi sağa kaçırıyordu. Portal ile ekrana göre ortalanır.
 */
export const InfoHelpWin95: React.FC<InfoHelpWin95Props> = ({ content, attention = false }) => {
  const [open, setOpen] = React.useState(false);
  const position = useModalCenterPosition(320);
  const close = () => setOpen(false);
  // React95 her Modal'ı `id` ile global bir kayıt defterine (görev çubuğu + z-index sırası) yazar.
  // Sabit id kullanılırsa aynı anda açık iki bilgi penceresi AYNI kayda düşer: biri kapanınca
  // kayıt silinir, diğeri görev çubuğundan kaybolup Ayarlar'ın arkasına düşer ve açık kalır.
  // Bu yüzden her bileşen örneği (her "i" butonu) kendine özgü bir id alır.
  const modalId = `info-help-${React.useId()}`;

  return (
    <>
      <Button
        type="button"
        onClick={() => setOpen(true)}
        title={content.title}
        aria-label={content.title}
        style={{ minWidth: 0, width: 20, height: 20, padding: 0, fontWeight: 700, fontSize: '0.6875rem', lineHeight: 1, color: '#1a1a1a' }}
      >
        {attention ? '!' : 'i'}
      </Button>

      {open && createPortal(
        // React olayları portal'dan GEÇERLİ React ağacındaki üst bileşenlere (Ayarlar penceresi)
        // kabarcıklanır: Ayarlar'ın Modal'ı onMouseDown'da kendini "aktif" yapıp bu pencerenin
        // ÜSTÜNE çıkıyordu — "Tamam"a basınca tıklama Ayarlar'a gidiyor, pencere kapanmıyordu.
        // Bu sarmalayıcı mousedown/touchstart'ı burada keser (display: contents → yerleşimi etkilemez).
        <div
          style={{ display: 'contents' }}
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
        >
        <Modal
          key={`info-help-modal-${position.orientationKey}`}
          id={modalId}
          title={content.title}
          titleBarOptions={[<TitleBar.Close key="close" onClick={close} />]}
          buttons={[{ value: 'Tamam', onClick: close }]}
          dragOptions={{ defaultPosition: position }}
          style={{ width: 320 }}
        >
          <div style={{ padding: 8 }}>
            <Frame boxShadow="in" style={{ padding: 8, maxHeight: Math.min(300, position.maxHeight), overflowY: 'auto' }}>
              {content.intro && (
                <p style={{ fontSize: '0.6875rem', fontWeight: 700, margin: '0 0 8px' }}>{content.intro}</p>
              )}
              {content.sections.map((section) => (
                <div key={section.title} style={{ marginBottom: 8 }}>
                  <div style={{ fontSize: '0.6875rem', fontWeight: 700 }}>▪ {section.title}</div>
                  <div style={{ fontSize: '0.625rem', marginTop: 2 }}>{section.body}</div>
                </div>
              ))}
            </Frame>
          </div>
        </Modal>
        </div>,
        document.body
      )}
    </>
  );
};
