import React, { useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';
import { Dialog } from '@capacitor/dialog';
import { OvertimeEntry, MonthlyData, calcTotalHours } from '../types/overtime';
import { getMonthKey, getDateKey, calculateEffectiveHours } from '../utils/dateUtils';
import { useSalarySettings } from './useSalarySettings';
import { storage } from '../utils/storageUtils';
import { WidgetUpdate } from '../utils/widgetUpdate';
import { showToast } from '../utils/toastUtils';
import { parseBackupPayload, filterImportedMonths, countEntries } from '../utils/importValidation';
import { EMPTY_DATA_NOTICE_DISMISSED_KEY } from '../utils/emptyDataNotice';
import { SAFETY_BACKUP_KEY } from '../utils/safetyBackup';

import { EventEmitter } from '../utils/EventEmitter';

const dataEmitter = new EventEmitter();

// Global data store
let globalData: MonthlyData = {};
let isDataLoaded = false;
let loadingPromise: Promise<void> | null = null;

// Store interface for useSyncExternalStore
const overtimeStore = {
  subscribe: (callback: () => void) => dataEmitter.subscribe(callback),
  getSnapshot: () => globalData,
  getServerSnapshot: (): MonthlyData => ({})
};

// Tüm eski verileri temizle (uygulama ilk açılışında)
const clearAllLegacyData = async () => {
  try {
    const allKeys = await storage.keys();
    
    // Sadece kesinlikle eski veya geçici olduğu bilinen anahtarları sil
    const LEGACY_PREFIXES = ['mesai-data-old-', 'overtime-v1-'];
    const LEGACY_EXACT = ['mesai-data', 'overtime-data', 'app-data', 'user-settings'];

    const keysToRemove = allKeys.filter(key => 
      LEGACY_EXACT.includes(key) || 
      LEGACY_PREFIXES.some(prefix => key.startsWith(prefix))
    );

    if (keysToRemove.length > 0) {
      await Promise.allSettled(keysToRemove.map(key => storage.remove(key)));
    }
    
    // Web'den native'e geçişten kalan ESKİ localStorage kayıtlarını temizle. Eskiden burada localStorage.clear()
    // çağrılıyordu: web'de Preferences'ın kendisi localStorage olduğundan (anahtarlar "CapacitorStorage." ile başlar)
    // bu, o sırada yazılmış ayarları, Drive token'larını ve tema tercihlerini de siliyordu. Artık yalnızca
    // "CapacitorStorage." ön eki OLMAYAN eski mesai/overtime anahtarları silinir; tema, yazı boyutu ve
    // "storage-migrated-to-preferences" bayrağı gibi güncel anahtarlara dokunulmaz.
    const staleLocalKeys = Object.keys(localStorage).filter(key =>
      !key.startsWith('CapacitorStorage.') &&
      (key.startsWith('mesai-') || key.startsWith('overtime-') || LEGACY_EXACT.includes(key))
    );
    staleLocalKeys.forEach(key => localStorage.removeItem(key));
  } catch (error) {
    console.error('Eski veri temizleme hatası:', error);
  }
};

// Veri hataları SESSİZ kalmasın: yükleme/kaydetme başarısız olduğunda kullanıcıya bir kez (en fazla 30 sn'de bir) bildir.
let lastDataErrorAt = 0;
const showDataError = (title: string, message: string) => {
  const now = Date.now();
  if (now - lastDataErrorAt < 30_000) return;
  lastDataErrorAt = now;
  Dialog.alert({ title, message, buttonTitle: 'Tamam' }).catch(() => {});
};
let loadFailed = false;

const validateAndCleanData = (data: any): MonthlyData => {
  if (!data || typeof data !== 'object') return {};
  const cleanData: MonthlyData = {};
  Object.keys(data).forEach(monthKey => {
    if (Array.isArray(data[monthKey])) {
      cleanData[monthKey] = data[monthKey].filter((entry: any) => {
        return entry && typeof entry.id === 'string' && typeof entry.date === 'string' && 
               (typeof entry.hours === 'number' || typeof entry.totalHours === 'number');
      }).map((entry: any) => {
        const hours = typeof entry.hours === 'number' ? entry.hours : Math.floor(entry.totalHours || 0);
        const minutes = typeof entry.minutes === 'number' ? entry.minutes : Math.round(((entry.totalHours || 0) - hours) * 60);
        
         
        const { totalHours, ...rest } = entry; // totalHours'u çıkar (varsa)
        return {
          ...rest,
          hours,
          minutes,
          type: entry.type || 'overtime',
          isFullDay: !!entry.isFullDay,
          isPaid: entry.isPaid !== undefined ? !!entry.isPaid : false,
          deductFromOvertime: !!entry.deductFromOvertime
        } as OvertimeEntry;
      });
    }
  });
  return cleanData;
};

// Native "Hızlı Mesai Ekle" widget'ı (bkz. android/.../QuickOvertimeActivity.kt),
// uygulamayı hiç açmadan, WebView'a hiç dokunmadan kendi native ekranında
// çalışıyor — asıl "WhatsApp gibi anlık" hissin kaynağı bu (JS/React/CSS
// boot maliyeti sıfır). Ama tam o yüzden, ana uygulamanın kendi
// state'ini/depolama mantığını BİLMİYOR: doğrudan `mesai-data-{ay}` anahtarına
// yazmak, eğer uygulama O SIRADA zaten açıksa ve bellekteki (globalData) eski
// haliyle bir saveGlobalData() tetiklerse, native'in az önce eklediği kaydın
// SESSİZCE ÜZERİNE YAZILIP KAYBOLMASINA yol açabilirdi (klasik "eski state
// üzerine yazma" yarış durumu — tam olarak "uygulamanın çalışmasına engel
// olmasın" isteğinin ihlali).
//
// Bunun yerine native taraf, kaydı AYRI ve SADECE KENDİSİNİN yazdığı bir
// "bekleme kuyruğu" anahtarına (`quick-widget-pending`) ekliyor. JS tarafı
// (burada, veri zaten yüklendikten SONRA, globalData'nın güncel/gerçek
// halinin üzerine) bu kuyruğu okuyup normal addOvertimeEntry mantığıyla
// birebir aynı şekilde (tarih+tür bazlı, var olanı değiştir/yoksa ekle)
// entegre ediyor, sonra kuyruğu temizliyor. Böylece native yazma ile JS'in
// kendi state'i arasında hiçbir çakışma/veri kaybı riski kalmıyor.
// Kuyruğu temizlerken: JS kaydı işlerken native taraf (widget / kısayol) kuyruğa
// yeni bir kayıt eklemiş olabilir. Kuyruğun tamamını silmek o kaydı kaybettirirdi;
// bu yüzden sadece işlenen baştaki kısım silinir, sonradan eklenenler korunur
// (native taraf kuyruğa yalnızca sona ekler).
const clearProcessedWidgetQueue = async (snapshotRaw: string, processedCount: number) => {
  const currentRaw = await storage.get('quick-widget-pending');
  if (!currentRaw || currentRaw === snapshotRaw) {
    await storage.remove('quick-widget-pending');
    return;
  }
  let remaining: unknown[] = [];
  try {
    const current = JSON.parse(currentRaw);
    if (Array.isArray(current)) remaining = current.slice(processedCount);
  } catch {
    // Bozuk kuyruk — işlenenle birlikte silinir (zaten kurtarılamaz).
  }
  if (remaining.length > 0) await storage.set('quick-widget-pending', JSON.stringify(remaining));
  else await storage.remove('quick-widget-pending');
};

let lastPendingErrorToastAt = 0;

export const processPendingWidgetEntries = async () => {
  let pending: any;
  let snapshotRaw: string;

  // 1. AŞAMA: Kuyruğu oku ve ayrıştır. Bu aşamada hata olursa (JSON gerçekten
  // bozuksa) kurtarma imkanı yoktur, güvenle silinir — aksi halde her açılışta
  // aynı hatayla sonsuz döngüye girer.
  try {
    const pendingRaw = await storage.get('quick-widget-pending');
    if (!pendingRaw) return;
    pending = JSON.parse(pendingRaw);
    snapshotRaw = pendingRaw;
  } catch (parseError) {
    console.error('Widget bekleme kuyruğu okunamadı/bozuk, temizleniyor:', parseError);
    await storage.remove('quick-widget-pending').catch(() => {});
    return;
  }

  if (!Array.isArray(pending) || pending.length === 0) {
    await storage.remove('quick-widget-pending').catch(() => {});
    return;
  }

  // 2. AŞAMA: Veriyi birleştirip kaydet. Burada bir hata olursa (örn. disk
  // dolu, storage plugin hatası) kuyruğu SİLMİYORUZ — veri kaybı olmasın
  // diye bir sonraki uygulama açılışında tekrar denenecek. Tarih+tür bazlı
  // birleştirme mantığı idempotent olduğu için (aynı kayıt tekrar işlense
  // bile aynı sonucu verir), tekrar deneme güvenlidir.
  try {
    const affectedMonthKeys = new Set<string>();

    for (const raw of pending) {
      if (!raw || typeof raw.date !== 'string') continue;
      const hours = typeof raw.hours === 'number' ? raw.hours : 0;
      const minutes = typeof raw.minutes === 'number' ? raw.minutes : 0;
      const monthKey = raw.date.slice(0, 7); // "YYYY-MM-DD" -> "YYYY-MM"
      const currentMonthData = globalData[monthKey] ? [...globalData[monthKey]] : [];

      // Widget'ta saat/dakikayı 0/0'a getirip "Ekle"ye basmak, artık o günün
      // mesai kaydını SİLMEK için kullanılıyor (kullanıcının "günü sıfırlama"
      // isteği). `delete` bayrağı native taraftan geliyor; yoksa da hours ve
      // minutes'ın ikisi de 0 ise aynı şekilde davranıyoruz (geriye dönük
      // uyumluluk için).
      const isDeleteRequest = raw.delete === true || (hours === 0 && minutes === 0);
      if (isDeleteRequest) {
        const filtered = currentMonthData.filter(entry => !(entry.date === raw.date && entry.type === 'overtime'));
        if (filtered.length !== currentMonthData.length) {
          globalData = { ...globalData, [monthKey]: filtered };
          affectedMonthKeys.add(monthKey);
        }
        continue;
      }

      const newEntry: OvertimeEntry = {
        id: `widget-${raw.date}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        date: raw.date,
        hours,
        minutes,
        type: 'overtime',
        isFullDay: false,
        isPaid: false,
        deductFromOvertime: false,
      };

      const existingIndex = currentMonthData.findIndex(entry => entry.date === newEntry.date && entry.type === newEntry.type);
      if (existingIndex >= 0) currentMonthData[existingIndex] = newEntry;
      else currentMonthData.push(newEntry);
      currentMonthData.sort((a, b) => a.date.localeCompare(b.date));

      globalData = { ...globalData, [monthKey]: currentMonthData };
      affectedMonthKeys.add(monthKey);
    }

    for (const monthKey of affectedMonthKeys) {
      // saveGlobalData hatayı yutup false döner; başarısızsa kuyruğu silmemek için fırlat.
      if (!(await saveGlobalData(monthKey))) {
        throw new Error(`Widget kaydı kalıcı hale getirilemedi (${monthKey})`);
      }
    }
    await clearProcessedWidgetQueue(snapshotRaw, pending.length);
    // Kullanıcıya geri bildirim: widget/kısayoldan eklenen kayıtlar uygulamaya işlendi.
    showToast(
      pending.length === 1 ? 'Widget kaydı uygulamaya işlendi.' : `${pending.length} widget kaydı uygulamaya işlendi.`,
      'success'
    );
  } catch (error) {
    console.error('Widget bekleme kuyruğu işlenirken hata oluştu, bir sonraki açılışta tekrar denenecek:', error);
    // Kuyruğu BİLEREK silmiyoruz — veri kaybını önlemek için.
    // Sessiz kalmak "eklendi dediği hâlde görünmüyor" sorununu gizliyordu; artık hata görünür.
    // Periyodik kontrol aynı hatayı tekrar tekrar üretebilir; toast'ı sınırla.
    if (Date.now() - lastPendingErrorToastAt > 30000) {
      lastPendingErrorToastAt = Date.now();
      showToast(`Widget kayıtları işlenemedi: ${error instanceof Error ? error.message : String(error)}`, 'error', 6000);
    }
  }
};

// Uygulama öne geldiğinde (resume / appStateChange / visibilitychange) çağrılır.
// Aynı anda birden fazla olay gelirse tek bir işlem çalışır; veri henüz yüklenmediyse
// bir şey yapmaz (ilk yükleme zaten kuyruğu işliyor).
let pendingSyncInFlight: Promise<void> | null = null;

export const syncPendingWidgetEntries = (): Promise<void> => {
  if (!isDataLoaded) return Promise.resolve();
  if (pendingSyncInFlight) return pendingSyncInFlight;
  pendingSyncInFlight = processPendingWidgetEntries().finally(() => {
    pendingSyncInFlight = null;
  });
  return pendingSyncInFlight;
};

const loadGlobalData = async () => {
  if (isDataLoaded) return;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    try {
      await storage.migrateIfNeeded();

      const initialized = await storage.get('mesai-app-initialized');
      if (!initialized) {
        await clearAllLegacyData();
        await storage.set('mesai-app-initialized', 'true');
        globalData = {};
      } else {
        const legacyData = await storage.get('mesai-data');
        // Bozuk (JSON'u çözülemeyen) eski anahtar her açılışta yüklemeyi çökertip
        // tüm veriyi erişilmez bırakmasın: ham hali karantinaya alınır, aylık
        // anahtarlardan yüklemeye geçilir.
        let legacyParsed: unknown;
        let legacyOk = false;
        if (legacyData) {
          try {
            legacyParsed = JSON.parse(legacyData);
            legacyOk = true;
          } catch (legacyError) {
            console.error('Eski mesai verisi bozuk, karantinaya alınıyor:', legacyError);
            try {
              await storage.set('mesai-corrupt-legacy', legacyData);
              await storage.remove('mesai-data');
            } catch { /* karantina yazılamazsa orijinali silme */ }
          }
        }
        if (legacyOk) {
          const validatedLegacy = validateAndCleanData(legacyParsed);
          await Promise.all(
            Object.keys(validatedLegacy).map(monthKey => 
              storage.set(`mesai-data-${monthKey}`, JSON.stringify(validatedLegacy[monthKey]))
            )
          );
          await storage.remove('mesai-data');
          globalData = validatedLegacy;
        } else {
          const allKeys = await storage.keys();
          const mesaiKeys = allKeys.filter(key => key && key.startsWith('mesai-data-'));
          
          const entries = await Promise.all(
            mesaiKeys.map(async key => {
              const data = await storage.get(key);
              return { key, data };
            })
          );

          for (const { key, data } of entries) {
            if (!data) continue;
            const monthKey = key.replace('mesai-data-', '');
            try {
              globalData[monthKey] = JSON.parse(data);
            } catch (monthError) {
              // Tek bir bozuk ay diğer tüm ayları kilitlemesin; ham hali karantinaya al.
              console.error(`Bozuk ay verisi atlandı (${monthKey}):`, monthError);
              try { await storage.set(`mesai-corrupt-${monthKey}`, data); } catch { /* en iyi çaba */ }
            }
          }
        }

        globalData = validateAndCleanData(globalData);
      }

      await processPendingWidgetEntries();

      isDataLoaded = true;
      dataEmitter.emit();
    } catch (error) {
      console.error('Veri yükleme hatası:', error);
      globalData = {};
      loadFailed = true;
    } finally {
      loadingPromise = null;
    }
  })();

  return loadingPromise;
};

const saveGlobalData = async (specificMonthKey?: string): Promise<boolean> => {
  try {
    if (specificMonthKey) {
      const data = globalData[specificMonthKey];
      const storageKey = `mesai-data-${specificMonthKey}`;
      if (data && data.length > 0) {
        await storage.set(storageKey, JSON.stringify(data));
      } else {
        await storage.remove(storageKey);
      }
    } else {
      // Tüm ayları paralel kaydet
      const savePromises = Object.keys(globalData).map(monthKey => {
        const data = globalData[monthKey];
        return storage.set(`mesai-data-${monthKey}`, JSON.stringify(data));
      });
      // allSettled: biri başarısız olsa bile hepsinin bitmesini bekle (arkada
      // yarım kalmış yazmalar sonraki geri alma/yeniden yazmayla çakışmasın).
      const results = await Promise.allSettled(savePromises);
      if (results.some(r => r.status === 'rejected')) {
        throw new Error('Bazı aylar kalıcı olarak kaydedilemedi');
      }
      
      // Artık storage.keys() çağırıp silme yapmaya gerek yok eğer
      // saveGlobalData sadece full save için kullanılıyorsa.
      // Ancak silinen ayları da temizlemek istiyorsak:
      const allKeys = await storage.keys();
      const keysToRemove = allKeys.filter(key => {
        if (key?.startsWith('mesai-data-')) {
          const monthKey = key.replace('mesai-data-', '');
          return !globalData[monthKey];
        }
        return false;
      });
      
      if (keysToRemove.length > 0) {
        await Promise.allSettled(keysToRemove.map(key => storage.remove(key)));
      }
    }
    dataEmitter.emit();

    // Uygulama İÇİNDEN bir kayıt eklenip/değiştirilip/silindiğinde "Mesai
    // Ekle" widget'ının "Bu Ay" özetini (native tarafta, bkz.
    // MonthlyStatsCalculator.kt) hemen tazelemesi için sinyal gönder —
    // aksi halde widget bir sonraki periyodik sistem güncellemesine kadar
    // eski rakamları göstermeye devam ederdi.
    if (Capacitor.getPlatform() === 'android') {
      WidgetUpdate.refresh().catch(() => {});
    }
    return true;
  } catch (error) {
    console.error('Kaydetme hatası:', error);
    return false;
  }
};

/** Ay verisini kaydeder; başarısız olursa kullanıcıyı uyarır (eskiden sonuç yok sayılıyordu: kayıt arayüzde görünür ama kalıcı olmazdı). */
const persistMonth = (monthKey: string) => {
  saveGlobalData(monthKey).then(ok => {
    if (!ok) {
      showDataError(
        'Kayıt Kaydedilemedi',
        'Veri kaydedilirken hata oluştu (cihaz depolaması dolu olabilir). Yaptığınız değişiklik uygulama kapanınca kaybolabilir. Yer açıp tekrar deneyin ya da Veri Yedekle bölümünden yedek alın.'
      );
    }
  });
};

export const useOvertimeData = () => {
  const data = useSyncExternalStore(
    overtimeStore.subscribe,
    overtimeStore.getSnapshot,
    overtimeStore.getServerSnapshot
  );

  const [isLoaded, setIsLoaded] = React.useState(isDataLoaded);
  const { settings, importSettings } = useSalarySettings();

  const monthlyData = data;

  React.useEffect(() => {
    let isMounted = true;
    const init = async () => {
      if (!isDataLoaded) {
        await loadGlobalData();
        if (loadFailed && !isDataLoaded) {
          showDataError(
            'Veriler Okunamadı',
            'Mesai verileriniz okunamadı. Verileriniz SİLİNMEDİ. Uygulamayı tamamen kapatıp yeniden açın; sorun sürerse Veri Yedekle bölümünden yedekten geri yükleyin. Bu durumda yeni kayıt eklenemez.'
          );
        }
        if (isMounted) setIsLoaded(true);
      } else if (!isLoaded) {
        if (isMounted) setIsLoaded(true);
      }
    };
    init();

    const unsubscribe = dataEmitter.subscribe(() => {
      if (isMounted) setIsLoaded(isDataLoaded);
    });

    return () => { 
      isMounted = false; 
      unsubscribe();
    };
  }, [isLoaded]);

  const addOvertimeEntry = React.useCallback((date: Date, hours: number, minutes: number, type: 'overtime' | 'leave' = 'overtime', note?: string, isFullDay: boolean = false, isPaid: boolean = false, workedHalfDay: boolean = false, deductFromOvertime: boolean = false, noAllowance: boolean = false) => {
    if (!isDataLoaded) {
      showDataError('Kayıt Eklenemedi', 'Mesai verileri yüklenemediği için kayıt eklenemiyor (mevcut verileriniz korunuyor). Uygulamayı kapatıp yeniden açın.');
      return;
    }
    const monthKey = getMonthKey(date);
    const dateKey = getDateKey(date);
    
    const newEntry: OvertimeEntry = { 
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`, 
      date: dateKey, 
      hours, 
      minutes, 
      type, 
      isFullDay, 
      isPaid,
      deductFromOvertime,
      workedHalfDay,
      noAllowance: noAllowance || undefined,
      note: note || undefined 
    };

    const currentMonthData = globalData[monthKey] ? [...globalData[monthKey]] : [];
    const existingIndex = currentMonthData.findIndex(entry => entry.date === dateKey && entry.type === type);
    
    if (existingIndex >= 0) currentMonthData[existingIndex] = newEntry;
    else currentMonthData.push(newEntry);
    
    currentMonthData.sort((a, b) => a.date.localeCompare(b.date));
    
    globalData = { ...globalData, [monthKey]: currentMonthData };
    persistMonth(monthKey);
  }, []);

  const removeOvertimeEntry = React.useCallback((date: Date, type?: 'overtime' | 'leave') => {
    if (!isDataLoaded) {
      showDataError('Kayıt Silinemedi', 'Mesai verileri yüklenemediği için silme yapılamıyor (mevcut verileriniz korunuyor). Uygulamayı kapatıp yeniden açın.');
      return;
    }
    const monthKey = getMonthKey(date);
    const dateKey = getDateKey(date);
    
    if (globalData[monthKey]) {
      const newMonthData = globalData[monthKey].filter(entry => 
        entry.date !== dateKey || (type && entry.type !== type)
      );
      
      const newGlobalData = { ...globalData };
      if (newMonthData.length === 0) {
        delete newGlobalData[monthKey];
      } else {
        newGlobalData[monthKey] = newMonthData;
      }
      
      globalData = newGlobalData;
      persistMonth(monthKey);
    }
  }, []);

  const clearMonthData = React.useCallback((year: number, month: number) => {
    if (!isDataLoaded) {
      showDataError('Veriler Silinemedi', 'Mesai verileri yüklenemediği için işlem yapılamıyor (mevcut verileriniz korunuyor). Uygulamayı kapatıp yeniden açın.');
      return;
    }
    const monthKey = getMonthKey(new Date(year, month));
    const newGlobalData = { ...globalData };
    delete newGlobalData[monthKey];
    globalData = newGlobalData;
    persistMonth(monthKey);
  }, []);

  const getOvertimeForDate = React.useCallback((date: Date, type?: 'overtime' | 'leave'): OvertimeEntry | undefined => {
    const monthKey = getMonthKey(date);
    const dateKey = getDateKey(date);
    if (!monthlyData[monthKey]) return undefined;
    return monthlyData[monthKey].find(entry => entry.date === dateKey && (!type || entry.type === type));
  }, [monthlyData]);

  const getEntriesForDate = React.useCallback((date: Date): OvertimeEntry[] => {
    const monthKey = getMonthKey(date);
    const dateKey = getDateKey(date);
    if (!monthlyData[monthKey]) return [];
    return monthlyData[monthKey].filter(entry => entry.date === dateKey);
  }, [monthlyData]);

  const getMonthlyTotal = React.useCallback((year: number, month: number, deductBreakTime: boolean): number => {
    const monthKey = getMonthKey(new Date(year, month));
    if (!monthlyData[monthKey]) return 0;
    
    return monthlyData[monthKey].reduce((total, entry) => {
      if (entry.type === 'leave') return total;
      return total + calculateEffectiveHours(
        calcTotalHours(entry), 
        deductBreakTime
      );
    }, 0);
  }, [monthlyData]);

  const getMonthlyEntries = React.useCallback((year: number, month: number): OvertimeEntry[] => {
    const monthKey = getMonthKey(new Date(year, month));
    return monthlyData[monthKey] || [];
  }, [monthlyData]);

  const hasMonthData = React.useCallback((year: number, month: number): boolean => {
    const monthKey = getMonthKey(new Date(year, month));
    return !!monthlyData[monthKey] && monthlyData[monthKey].length > 0;
  }, [monthlyData]);

  const exportAllData = React.useCallback(() => 
    JSON.stringify({ version: 2, overtime: monthlyData, settings: settings }, null, 2), 
  [monthlyData, settings]);

  const importData = React.useCallback(async (dataString: string): Promise<boolean> => {
    try {
      // 1) ÖNCE HER ŞEYİ DOĞRULA — bu aşamada hiçbir şeye dokunulmaz.
      const parsed = parseBackupPayload(dataString);
      if (!parsed) return false; // geçerli bir yedek değil; mevcut veri korunur

      const validatedData = validateAndCleanData(filterImportedMonths(parsed.overtime));

      // Dosyada kayıt var ama hiçbiri geçerli değilse bozuk/yanlış bir dosyadır;
      // "boş veriyle tam geri yükleme" mevcut tüm kayıtları silerdi.
      if (countEntries(parsed.overtime) > 0 && countEntries(validatedData) === 0) return false;

      // 2) YAZ — önce veri; ayarlar yalnızca veri kalıcı kaydedilirse uygulanır.
      const previousData = globalData;
      const previousWasLoaded = isDataLoaded;
      globalData = validatedData; // Merge yerine üzerine yaz (Full restore)
      isDataLoaded = true;
      const saved = await saveGlobalData();
      if (!saved) {
        // Kalıcı kayıt başarısız: bellekteki durumu geri al. Veri daha önce
        // yüklüyse diskteki yarım yazmayı eski haliyle düzeltmeyi dene (yüklü
        // değilken tam kayıt, diskteki tüm ayları silerdi — o yüzden atlanır).
        globalData = previousData;
        isDataLoaded = previousWasLoaded;
        if (previousWasLoaded) await saveGlobalData();
        dataEmitter.emit();
        return false;
      }

      if (parsed.settings) {
        importSettings(parsed.settings as Parameters<typeof importSettings>[0]);
      }
      return true;
    } catch (error) {
      console.error('Yedek içe aktarılamadı:', error);
      return false;
    }
  }, [importSettings]);

  const getYearlyTotal = React.useCallback((year: number, deductBreakTime: boolean, dailyWorkingHours: number = 7.5): number => {
    let yearlyTotal = 0;
    const yearPrefix = `${year}-`;
    
    Object.keys(monthlyData).forEach(monthKey => {
      if (monthKey.startsWith(yearPrefix)) {
        monthlyData[monthKey].forEach(entry => {
          if (entry.type === 'leave') {
            if (entry.deductFromOvertime && (entry.isPaid === false)) {
              const leaveHours = entry.isFullDay ? dailyWorkingHours : calcTotalHours(entry);
              yearlyTotal -= leaveHours;
            }
            return;
          }
          yearlyTotal += calculateEffectiveHours(
            calcTotalHours(entry), 
            deductBreakTime
          );
        });
      }
    });
    return Math.max(0, yearlyTotal);
  }, [monthlyData]);

  const clearAllData = React.useCallback(async () => { 
    await clearAllLegacyData(); 
    // Aylık kayıtlar (mesai-data-YYYY-MM) ve widget kuyruğu DİSKTEN silinir. Eskiden
    // yalnızca bellekteki veri sıfırlanıyordu: "HER ŞEYİ SİL"den sonra aylık anahtarlar
    // depolamada kalıyor ve uygulama bir sonraki açılışta onları yükleyip silinen
    // veriyi GERİ GETİRİYORDU. Bozuk-veri karantina kopyaları da silinir.
    try {
      const keys = await storage.keys();
      const toRemove = keys.filter(key =>
        key.startsWith('mesai-data-') ||
        key.startsWith('mesai-corrupt-') ||
        key === SAFETY_BACKUP_KEY ||
        key === 'quick-widget-pending' ||
        key === 'mesai-salary-settings-corrupt'
      );
      await Promise.allSettled(toRemove.map(key => storage.remove(key)));
    } catch (error) {
      console.error('Kayıtlı veriler silinirken hata oluştu:', error);
    }
    globalData = {}; 
    isDataLoaded = false; 
    await storage.remove('mesai-app-initialized'); 
    // Silmeden sonra "Kayıtlı veri bulunamadı" ekranı yeniden açılabilsin.
    await storage.remove(EMPTY_DATA_NOTICE_DISMISSED_KEY);
    dataEmitter.emit(); 
    // Ana ekran widget'ı eski özeti göstermesin.
    if (Capacitor.getPlatform() === 'android') {
      WidgetUpdate.refresh().catch(() => {});
    }
  }, []);

  return { 
    monthlyData, 
    isLoaded, 
    addOvertimeEntry, 
    removeOvertimeEntry, 
    clearMonthData, 
    getOvertimeForDate, 
    getEntriesForDate, 
    getMonthlyTotal, 
    hasMonthData, 
    getMonthlyEntries, 
    getYearlyTotal, 
    exportAllData, 
    importData, 
    clearAllData 
  };
};
