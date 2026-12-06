import { Capacitor, registerPlugin } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

/**
 * Google Drive token'ları (access / refresh / PKCE doğrulayıcı) için güvenli depo.
 *
 * Android: SecureTokenPlugin (Kotlin) değeri Android Keystore'daki AES-256-GCM anahtarıyla şifreleyip
 * ayrı bir SharedPreferences dosyasına (mesai_secure_tokens) yazar. Bu dosya Android yedeklemesinden
 * HARİÇ tutulur (res/xml/data_extraction_rules.xml, backup_rules.xml), yani token'lar ne bulut
 * yedeğine ne cihaz aktarımına girer.
 *
 * Web / eklenti yoksa / eklenti hata verirse: eski davranışa (Capacitor Preferences) düşülür; uygulama
 * hiçbir durumda "giriş yapılamıyor" hâline gelmez, yalnızca koruma o durumda daha zayıf kalır.
 *
 * Eski sürümlerden kalan düz metin token'lar ilk okunduğunda güvenli depoya TAŞINIR ve Preferences'tan silinir.
 */

interface SecureTokensPlugin {
  get(options: { key: string }): Promise<{ value?: string | null }>;
  set(options: { key: string; value: string }): Promise<void>;
  remove(options: { key: string }): Promise<void>;
}

const native: SecureTokensPlugin | null =
  Capacitor.getPlatform() === 'android' ? registerPlugin<SecureTokensPlugin>('SecureTokens') : null;

// Capacitor Preferences ile aynı şekli kullanır; googleDriveService'te çağrı noktalarını değiştirmek yeterli.
export const secureTokens = {
  async get({ key }: { key: string }): Promise<{ value: string | null }> {
    if (native) {
      try {
        const { value } = await native.get({ key });
        if (value != null) return { value };
      } catch {
        /* eklenti yok/bozuk: eski depoya düş */
      }
    }
    // Eski sürümden kalan düz metin kayıt (ya da eklenti olmayan platform)
    const { value: legacy } = await Preferences.get({ key });
    if (legacy != null && native) {
      try {
        await native.set({ key, value: legacy });
        await Preferences.remove({ key });
      } catch {
        /* taşınamadı: düz metin kalsın, ileride tekrar denenir */
      }
    }
    return { value: legacy ?? null };
  },

  async set({ key, value }: { key: string; value: string }): Promise<void> {
    if (native) {
      try {
        await native.set({ key, value });
        await Preferences.remove({ key }); // düz metin kopyayı sil
        return;
      } catch {
        /* güvenli depo kullanılamadı: aşağıda Preferences'a yaz */
      }
    }
    await Preferences.set({ key, value });
  },

  async remove({ key }: { key: string }): Promise<void> {
    if (native) {
      try {
        await native.remove({ key });
      } catch {
        /* yoksay */
      }
    }
    await Preferences.remove({ key });
  },
};
