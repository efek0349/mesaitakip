import React from 'react';
import { Modal, TitleBar, Frame } from '@react95/core';
import { useModalCenterPosition } from '../../hooks/useModalCenterPosition';

interface MonthWarningModalWin95Props {
  isOpen: boolean;
  /** Örn. "Mart 2026" — paylaşılmak istenen ayın etiketi. */
  monthLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * MonthWarningModalWin95 — "Aylık Raporu Paylaş" sırasında, bulunduğumuz
 * aydan FARKLI bir ay paylaşılmak istendiğinde gösterilen kısa uyarının
 * Win95 görünümü (klasik uyarı penceresi: düz metin + iki buton).
 * Tailwind temasında bunun yerine sistemin Dialog.confirm penceresi kullanılır.
 */
export const MonthWarningModalWin95: React.FC<MonthWarningModalWin95Props> = ({
  isOpen,
  monthLabel,
  onConfirm,
  onCancel,
}) => {
  const position = useModalCenterPosition(300);

  if (!isOpen) return null;

  return (
    <Modal
      key={`month-warning-modal-${position.orientationKey}`}
      id="month-warning-modal"
      title="Farklı Ay"
      titleBarOptions={[
        <TitleBar.Close key="close" onClick={onCancel} />,
      ]}
      buttons={[
        { value: 'Vazgeç', onClick: onCancel },
        { value: 'Yine de Paylaş', onClick: onConfirm },
      ]}
      dragOptions={{ defaultPosition: position }}
      style={{ width: 300 }}
    >
      <div style={{ padding: 8 }}>
        <Frame boxShadow="in" style={{ padding: 10, display: 'flex', alignItems: 'center', gap: 10 }}>
          <span aria-hidden="true" style={{ fontSize: '1.25rem', lineHeight: 1 }}>⚠</span>
          <p style={{ fontSize: '0.75rem', fontWeight: 700, margin: 0 }}>
            Bu ay değil, {monthLabel} verisini paylaşıyorsunuz.
          </p>
        </Frame>
      </div>
    </Modal>
  );
};
