import React from 'react';
import { storage } from '../utils/storageUtils';
import { shareFile } from '../utils/fileUtils';

/**
 * Kök hata sınırı. Bir render hatası (örn. bozuk bir ayar/veri yüzünden) tüm uygulamayı beyaz
 * ekrana çevirmesin diye "güvenli mod" ekranı gösterir. Bu ekran uygulamanın hook'larına/temasına
 * BAĞIMLI DEĞİLDİR (hata onlardan kaynaklanıyor olabilir); yalnızca depolamayı ve paylaşımı kullanır.
 *
 * Kullanıcıya üç çıkış yolu sunar:
 *  1) Yeniden dene (sayfayı yenile)
 *  2) Verilerimi dışa aktar: depolamadaki ham aylık kayıtlar + ayarlar, normal bir yedek olarak
 *  3) Ayarları sıfırla: bozuk ayarlar karantinaya alınır, mesai kayıtlarına DOKUNULMAZ
 */

const SETTINGS_KEY = 'mesai-salary-settings';
const SETTINGS_QUARANTINE_KEY = 'mesai-salary-settings-corrupt';
const DATA_PREFIX = 'mesai-data-';

interface State {
  error: Error | null;
  busy: boolean;
  notice: string | null;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null, busy: false, notice: null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Beklenmeyen uygulama hatası:', error, info.componentStack);
  }

  private reload = () => window.location.reload();

  private exportRawData = async () => {
    this.setState({ busy: true, notice: null });
    try {
      const keys = await storage.keys();
      const overtime: Record<string, unknown> = {};
      for (const key of keys.filter((k) => k && k.startsWith(DATA_PREFIX))) {
        const raw = await storage.get(key);
        if (!raw) continue;
        try {
          overtime[key.slice(DATA_PREFIX.length)] = JSON.parse(raw);
        } catch {
          /* bozuk ay: atla, diğer aylar kurtarılsın */
        }
      }
      let settings: unknown;
      try {
        const rawSettings = await storage.get(SETTINGS_KEY);
        if (rawSettings) settings = JSON.parse(rawSettings);
      } catch {
        /* bozuk ayar: yedeğe girmesin */
      }
      const payload = JSON.stringify({ version: 2, overtime, settings }, null, 2);
      const stamp = new Date().toISOString().slice(0, 10);
      await shareFile(payload, `MesaiTakip-Kurtarma-${stamp}.json`, 'Mesai Takip Kurtarma Yedeği');
      this.setState({ busy: false, notice: 'Kurtarma yedeği hazırlandı.' });
    } catch (e) {
      console.error('Kurtarma yedeği hazırlanamadı:', e);
      this.setState({ busy: false, notice: 'Kurtarma yedeği hazırlanamadı.' });
    }
  };

  private resetSettings = async () => {
    const ok = window.confirm(
      'Ayarlarınız varsayılana döndürülecek (maaş, vardiya, hatırlatıcı ayarları). Mesai kayıtlarınıza dokunulmaz. Bozuk ayarların bir kopyası saklanır. Devam edilsin mi?'
    );
    if (!ok) return;
    this.setState({ busy: true, notice: null });
    try {
      const raw = await storage.get(SETTINGS_KEY);
      if (raw) await storage.set(SETTINGS_QUARANTINE_KEY, raw);
      await storage.remove(SETTINGS_KEY);
      window.location.reload();
    } catch (e) {
      console.error('Ayarlar sıfırlanamadı:', e);
      this.setState({ busy: false, notice: 'Ayarlar sıfırlanamadı.' });
    }
  };

  render() {
    const { error, busy, notice } = this.state;
    if (!error) return this.props.children;

    const button: React.CSSProperties = {
      width: '100%', padding: '14px 12px', marginTop: 10, borderRadius: 12, border: 'none',
      fontSize: 14, fontWeight: 700, color: '#fff', background: '#2563eb', opacity: busy ? 0.6 : 1,
    };
    return (
      <div
        role="alert"
        style={{
          minHeight: '100vh', boxSizing: 'border-box', padding: 24,
          paddingTop: 'max(24px, env(safe-area-inset-top))', paddingBottom: 'max(24px, env(safe-area-inset-bottom))',
          background: '#111827', color: '#f9fafb', fontFamily: 'system-ui, sans-serif',
          display: 'flex', flexDirection: 'column', justifyContent: 'center',
        }}
      >
        <h1 style={{ fontSize: 20, margin: 0 }}>Bir sorun oluştu</h1>
        <p style={{ fontSize: 14, lineHeight: 1.5, color: '#d1d5db' }}>
          Uygulama beklenmedik bir hatayla karşılaştı. Verileriniz silinmedi. Önce yeniden deneyin; olmazsa
          verilerinizi dışa aktarıp ayarları sıfırlayabilirsiniz.
        </p>
        <button style={button} onClick={this.reload} disabled={busy}>Yeniden dene</button>
        <button style={{ ...button, background: '#059669' }} onClick={this.exportRawData} disabled={busy}>
          Verilerimi dışa aktar
        </button>
        <button style={{ ...button, background: '#b45309' }} onClick={this.resetSettings} disabled={busy}>
          Ayarları sıfırla (kayıtlar kalır)
        </button>
        {notice && <p style={{ fontSize: 13, color: '#fcd34d', marginTop: 12 }}>{notice}</p>}
        <details style={{ marginTop: 16, fontSize: 12, color: '#9ca3af' }}>
          <summary>Teknik ayrıntı</summary>
          <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{error.message}</pre>
        </details>
      </div>
    );
  }
}
