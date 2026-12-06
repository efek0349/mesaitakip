import { storage } from './storageUtils';
import { describeBackup } from './importValidation';

/**
 * Güvenlik yedeği: verilerin ÜZERİNE YAZAN her içe aktarmadan (dosya, metin, Drive, klasör)
 * hemen önce, o anki tüm veri + ayarlar saklanır. Yanlış dosya yüklenirse kullanıcı
 * "Önceki Verilere Dön" ile eski bir haline dönebilir.
 *
 * SON 3 anlık görüntü tutulur (yeniden eskiye). Tek yuva yetmez: "yanlış dosyayı yükle, hemen
 * ardından doğrusunu yükle" sırasında tek yuva asıl verinizin yedeğini yanlış dosyanın verisiyle
 * ezerdi. Üst üste aynı içerik tekrar saklanmaz.
 *
 * Bu anahtar dışa aktarılan yedeklere GİRMEZ ve "tüm verileri sil" sırasında silinir
 * (bkz. useOvertimeData.clearAllData).
 */
export const SAFETY_BACKUP_KEY = 'mesai-safety-backup';
export const MAX_SAFETY_BACKUPS = 3;

export interface SafetyBackup {
  /** ISO zaman damgası (aynı zamanda kimlik olarak kullanılır). */
  createdAt: string;
  reason: string;
  /** exportAllData() çıktısı (JSON metni). */
  payload: string;
  /** Anlık görüntüdeki mesai kaydı sayısı (listede göstermek için). */
  entries: number;
}

const isRecord = (v: unknown): v is SafetyBackup =>
  !!v && typeof v === 'object' &&
  typeof (v as SafetyBackup).createdAt === 'string' &&
  typeof (v as SafetyBackup).payload === 'string' &&
  (v as SafetyBackup).payload.length > 0;

/** Kayıtlı anlık görüntüler, en yeni başta. Bozuk/eksik kayıtlar atılır. */
export const loadSafetyBackups = async (): Promise<SafetyBackup[]> => {
  try {
    const raw = await storage.get(SAFETY_BACKUP_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isRecord)
      .slice(0, MAX_SAFETY_BACKUPS)
      .map((b) => ({
        createdAt: b.createdAt,
        reason: String(b.reason ?? ''),
        payload: b.payload,
        entries: typeof b.entries === 'number' ? b.entries : 0,
      }));
  } catch {
    return [];
  }
};

export const saveSafetyBackup = async (payload: string, reason: string): Promise<boolean> => {
  try {
    const existing = await loadSafetyBackups();
    if (existing[0]?.payload === payload) return true; // en son anlık görüntüyle aynı: tekrar saklama
    const record: SafetyBackup = {
      createdAt: new Date().toISOString(),
      reason,
      payload,
      entries: describeBackup(payload)?.entries ?? 0,
    };
    const next = [record, ...existing].slice(0, MAX_SAFETY_BACKUPS);
    await storage.set(SAFETY_BACKUP_KEY, JSON.stringify(next));
    return true;
  } catch (error) {
    console.error('Güvenlik yedeği kaydedilemedi:', error);
    return false;
  }
};
