import React from 'react';
import { Modal, TitleBar, Frame } from '@react95/core';
import { useModalCenterPosition } from '../../hooks/useModalCenterPosition';

interface EmptyDataNoticeWin95Props {
  onConfirm: () => void;
}

/**
 * "Kayıtlı veri bulunamadı" bilgilendirme ekranı (Win95 teması): klasik uyarı
 * penceresi, tek düğme. Başlık çubuğundaki kapat (X) da "Anladım" ile aynı işi yapar.
 */
export const EmptyDataNoticeWin95: React.FC<EmptyDataNoticeWin95Props> = ({ onConfirm }) => {
  const position = useModalCenterPosition(320);

  return (
    <Modal
      key={`empty-data-notice-${position.orientationKey}`}
      id="empty-data-notice"
      title="Veri bulunamadı"
      titleBarOptions={[<TitleBar.Close key="close" onClick={onConfirm} />]}
      buttons={[{ value: 'Anladım', onClick: onConfirm }]}
      dragOptions={{ defaultPosition: position }}
      style={{ width: 320 }}
    >
      <div style={{ padding: 8 }}>
        <Frame boxShadow="in" style={{ padding: 10, display: 'flex', alignItems: 'flex-start', gap: 10 }}>
          <span aria-hidden="true" style={{ fontSize: '1.25rem', lineHeight: 1 }}>ℹ</span>
          <div style={{ fontSize: '0.75rem', fontWeight: 700 }}>
            <p style={{ margin: 0 }}>
              Bu cihazda kayıtlı mesai verisi yok. Tarayıcı verilerini sildiysen kayıtların da silinmiş olabilir.
            </p>
            <p style={{ margin: '8px 0 0 0' }}>
              Yedeğin varsa Veri Yönetimi bölümünden geri yükleyebilirsin.
            </p>
          </div>
        </Frame>
      </div>
    </Modal>
  );
};
