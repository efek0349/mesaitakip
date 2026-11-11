import React from 'react';
import { Modal, TitleBar, Frame, Button } from '@react95/core';
import { useModalCenterPosition } from '../../hooks/useModalCenterPosition';
import {
  ATTACHMENT_HELP_INTRO,
  ATTACHMENT_HELP_SECTIONS,
  ATTACHMENT_HELP_TITLE,
} from '../../utils/attachmentHelpContent';

/** Maaş Haczi satırının yanındaki küçük "i" butonu ve açtığı Win95 açıklama penceresi. */
export const SalaryAttachmentInfoWin95: React.FC = () => {
  const [open, setOpen] = React.useState(false);
  const position = useModalCenterPosition(320);
  const close = () => setOpen(false);
  // Sabit id, aynı anda açık pencerelerin React95 kayıt defterinde çakışmasına yol açar.
  const modalId = `attachment-info-${React.useId()}`;

  return (
    <>
      <Button
        type="button"
        onClick={() => setOpen(true)}
        title="Maaş haczi nasıl çalışır?"
        aria-label="Maaş haczi nasıl çalışır?"
        style={{ minWidth: 0, width: 20, height: 20, padding: 0, fontWeight: 700, fontSize: '0.6875rem', lineHeight: 1 }}
      >
        i
      </Button>

      {open && (
        <Modal
          key={`attachment-info-modal-${position.orientationKey}`}
          id={modalId}
          title={ATTACHMENT_HELP_TITLE}
          titleBarOptions={[<TitleBar.Close key="close" onClick={close} />]}
          buttons={[{ value: 'Tamam', onClick: close }]}
          dragOptions={{ defaultPosition: position }}
          style={{ width: 320 }}
        >
          <div style={{ padding: 8 }}>
            <Frame boxShadow="in" style={{ padding: 8, maxHeight: 300, overflowY: 'auto' }}>
              <p style={{ fontSize: '0.6875rem', fontWeight: 700, margin: '0 0 8px' }}>{ATTACHMENT_HELP_INTRO}</p>
              {ATTACHMENT_HELP_SECTIONS.map((section) => (
                <div key={section.title} style={{ marginBottom: 8 }}>
                  <div style={{ fontSize: '0.6875rem', fontWeight: 700 }}>▪ {section.title}</div>
                  <div style={{ fontSize: '0.625rem', marginTop: 2 }}>{section.body}</div>
                </div>
              ))}
            </Frame>
          </div>
        </Modal>
      )}
    </>
  );
};
