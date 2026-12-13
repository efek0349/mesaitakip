import React, { useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';
import { SalarySettings, MonthlySalary } from '../types/overtime';
import { getMonthKey, isSaturdayWorkday, getDateKey, getShiftSettingsForDatePure } from '../utils/dateUtils';
import { sanitizeAdvanceHistory } from '../utils/advanceUtils';
import { applyAttachmentChange, getAttachmentForMonth, sanitizeAttachmentHistory } from '../utils/attachmentUtils';
import { storage } from '../utils/storageUtils';
import { sanitizeImportedSettings } from '../utils/importValidation';
import { WidgetUpdate } from '../utils/widgetUpdate';
import { syncSalaryReminder } from '../utils/salaryReminder';
import { syncWorkEndReminder } from '../utils/workEndReminder';
import { syncNativeBackupScheduler } from '../utils/nativeBackupScheduler';

import { EventEmitter } from '../utils/EventEmitter';

const defaultSettings: SalarySettings = {
  firstName: '',
  lastName: '',
  monthlyGrossSalary: 28075.50,
  bonus: 0,
  monthlyWorkingHours: 225,
  weekdayMultiplier: 1.5,
  saturdayMultiplier: 1.5,
  sundayMultiplier: 2.5,
  holidayMultiplier: 2.0,
  deductBreakTime: true,
  isSaturdayWork: false,
  dailyWorkingHours: 9,
  hasSalaryAttachment: false,
  salaryAttachmentRate: 25,
  hasTES: false,
  tesRate: 3,
  defaultStartTime: '08:05',
  defaultEndTime: '18:05',
  shiftSystemEnabled: false,
  shiftSystemType: '2-shift',
  shiftStartDate: '',  // Kullanıcı vardiyayı aktif edince seçer; boş kalırsa bugün kullanılır
  shiftInitialType: 'day',
  salaryHistory: {},
  attachmentHistory: {},
  advanceHistory: {},
  autoBackupEnabled: false,
  autoBackupPeriod: 'weekly',
  lastBackupDate: '',
  salaryReminderEnabled: false,
  salaryReminderDay: 1,
  salaryReminderTime: '09:00',
  salaryReminderSkipWeekend: true,
  workEndReminderEnabled: false,
  workEndReminderMinutesBefore: 5,
  shiftStartTimes: {},
  shiftIncludesSunday: false,
  dailyMealAllowance: 0,
  dailyTravelAllowance: 0,
  departureTravelAllowance: 0,
  returnTravelAllowance: 0,
  allowanceHistory: {},
  allowanceStartDate: '',
  employmentStartDate: '',
  severanceCeiling: 73729.87,
  useOfficialRates: true,
  severanceStampTaxRate: 0.759,
  severanceBaseGross: 33030.00,
  showSeverancePay: false,
  usedAnnualLeaveDays: 0,
  noticePayCumulativeBase: 0,
  minimumWageGross: 33030,
  taxBracket1Limit: 190000, taxBracket1Rate: 15,
  taxBracket2Limit: 400000, taxBracket2Rate: 20,
  taxBracket3Limit: 1500000, taxBracket3Rate: 27,
  taxBracket4Limit: 5300000, taxBracket4Rate: 35,
  taxBracket5Rate: 40,
  shiftHistory: []
};

// Vardiya sistemi tipine göre standart varsayılan başlangıç saatleri.
// 2 vardiya: Gündüz 08:05 / Gece 20:05 — 3 vardiya: Sabah 08:05 / Öğle 16:05 / Gece 00:05.
// NOT: Bu değerler hem yeni aktivasyonda hem de eksik anahtar tamamlamada (bkz.
// updateSettings ve loadGlobalSettings'teki geriye dönük düzeltme) tek kaynaktan kullanılsın diye buraya alındı.
const getDefaultShiftStartTimes = (systemType: SalarySettings['shiftSystemType']): Record<string, string> => {
  if (systemType === '3-shift') {
    return { morning: '08:05', afternoon: '16:05', night: '00:05' };
  }
  return { day: '08:05', night: '20:05' };
};

let globalSettings: SalarySettings = { ...defaultSettings };
let isSalaryLoaded = false;
const salaryEmitter = new EventEmitter();

const salaryStore = {
  subscribe: (callback: () => void) => salaryEmitter.subscribe(callback),
  getSnapshot: () => globalSettings,
  getServerSnapshot: () => globalSettings,
};

// Load settings from storage
const loadGlobalSettings = async () => {
  if (isSalaryLoaded) return;
  try {
    await storage.migrateIfNeeded(); 
    const initialized = await storage.get('mesai-app-initialized');
    if (initialized) {
      const savedSettings = await storage.get('mesai-salary-settings');
      if (savedSettings) {
        let parsedSettings: any;
        try {
          parsedSettings = JSON.parse(savedSettings);
          if (parsedSettings === null || typeof parsedSettings !== 'object' || Array.isArray(parsedSettings)) {
            throw new Error('Kayıtlı ayarlar geçerli bir nesne değil');
          }
        } catch (parseError) {
          // Bozuk ayarlar varsayılanla sessizce ezilmeden önce ham hali karantinaya alınır.
          try { await storage.set('mesai-salary-settings-corrupt', savedSettings); } catch { /* en iyi çaba */ }
          throw parseError; // dıştaki catch varsayılan ayarlara döner (mevcut davranış)
        }
        
        // Migration for allowanceHistory: handle split travel
        let allowanceHistory = parsedSettings.allowanceHistory || {};
        if (Array.isArray(allowanceHistory)) {
          const map: { [date: string]: any } = {};
          allowanceHistory.forEach((h: any) => {
            if (h && h.date) {
              map[h.date] = { 
                meal: h.meal || 0, 
                travel: h.travel || 0,
                departure: h.departure || (h.travel ? h.travel / 2 : 0),
                return: h.return || (h.travel ? h.travel / 2 : 0)
              };
            }
          });
          allowanceHistory = map;
        } else {
          // Object format migration
          Object.keys(allowanceHistory).forEach(key => {
            const entry = allowanceHistory[key];
            if (entry && typeof entry === 'object' && entry.travel && entry.departure === undefined) {
              entry.departure = entry.travel / 2;
              entry.return = entry.travel / 2;
            }
          });
        }

        globalSettings = { 
          ...defaultSettings, 
          ...parsedSettings,
          salaryHistory: parsedSettings.salaryHistory || {},
          attachmentHistory: sanitizeAttachmentHistory(parsedSettings.attachmentHistory),
          allowanceHistory,
          // Avans geçmişi: bozuk/eksik kayıtlar ayıklanır (bkz. utils/advanceUtils.ts)
          advanceHistory: sanitizeAdvanceHistory(parsedSettings.advanceHistory)
        };
        
        // Eski varsayılan kıdem tavanı kayıtlı kaldıysa 1 Temmuz 2026 tavanına yükselt.
        if (globalSettings.severanceCeiling === 64948.77) {
          globalSettings.severanceCeiling = 73729.87;
        }

        if (globalSettings.dailyWorkingHours === undefined) {
          globalSettings.dailyWorkingHours = globalSettings.isSaturdayWork ? 7.5 : 9;
        }

        // GERİYE DÖNÜK DÜZELTME: Vardiya sistemi açık ama mevcut sistem tipi için
        // gereken saat anahtarlarından biri eksikse (örn. kullanıcı sadece "Gündüz"
        // saatini girip "Gece" alanına hiç dokunmadıysa), native taraf o vardiya için
        // sessizce defaultStartTime'a (gündüz saatine) düşüyordu. Var olan kullanıcı
        // değerlerine dokunmadan sadece eksik anahtarları makul varsayılanlarla dolduruyoruz.
        if (globalSettings.shiftSystemEnabled) {
          const shiftDefaults = getDefaultShiftStartTimes(globalSettings.shiftSystemType);
          globalSettings.shiftStartTimes = { ...shiftDefaults, ...(globalSettings.shiftStartTimes || {}) };
        }

        // Ensure split travel exists (only fill in if truly never set, not when user set it to 0)
        if (globalSettings.departureTravelAllowance === undefined && globalSettings.returnTravelAllowance === undefined) {
          const half = (Number(globalSettings.dailyTravelAllowance) || 0) / 2;
          globalSettings.departureTravelAllowance = half;
          globalSettings.returnTravelAllowance = half;
        } else {
          if (globalSettings.departureTravelAllowance === undefined) globalSettings.departureTravelAllowance = 0;
          if (globalSettings.returnTravelAllowance === undefined) globalSettings.returnTravelAllowance = 0;
        }
      }
    }
  } catch (error) {
    console.error('Ayarlar yüklenirken hata:', error);
    globalSettings = { ...defaultSettings };
  }
  isSalaryLoaded = true;
  salaryEmitter.emit();
  syncSalaryReminder(globalSettings).catch(() => {});
  syncWorkEndReminder(globalSettings).catch(() => {});
  syncNativeBackupScheduler(globalSettings).catch(() => {});
};

const saveGlobalSettings = async () => {
  try {
    await storage.set('mesai-salary-settings', JSON.stringify(globalSettings));
    salaryEmitter.emit();

    // Maaş ayarları (mesai çarpanları, TES, icra kesintisi vb.) widget'ın
    // "Bu Ay" özetini (native, bkz. MonthlyStatsCalculator.kt) de
    // etkiliyor — değişince widget'ı hemen tazele.
    if (Capacitor.getPlatform() === 'android') {
      WidgetUpdate.refresh().catch(() => {});
    }

    syncSalaryReminder(globalSettings).catch(() => {});
    syncWorkEndReminder(globalSettings).catch(() => {});
    syncNativeBackupScheduler(globalSettings).catch(() => {});
  } catch (error) {
    console.error('Maaş ayarları kaydetme hatası:', error);
  }
};

export const useSalarySettings = () => {
  const settings = useSyncExternalStore(
    salaryStore.subscribe,
    salaryStore.getSnapshot,
    salaryStore.getServerSnapshot
  );

  const [isLoaded, setIsLoaded] = React.useState(isSalaryLoaded);

  const sortedSalaryKeys = React.useMemo(() => {
    return Object.keys(settings.salaryHistory || {}).sort().reverse();
  }, [settings.salaryHistory]);

  React.useEffect(() => {
    let isMounted = true;
    const init = async () => {
      if (!isSalaryLoaded) {
        await loadGlobalSettings();
        if (isMounted) setIsLoaded(true);
      } else if (!isLoaded) {
        if (isMounted) setIsLoaded(true);
      }
    };
    init();
    return () => { isMounted = false; };
  }, [isLoaded]);

  const clearSalarySettings = React.useCallback(async () => {
    try {
      await storage.remove('mesai-salary-settings');
      globalSettings = { ...defaultSettings };
      isSalaryLoaded = false;
      salaryEmitter.emit();
    } catch (error) {
      console.error('Maaş ayarları temizleme hatası:', error);
    }
  }, []);

  const getSalaryForDate = React.useCallback((date: Date): MonthlySalary => {
    const monthKey = getMonthKey(date);
    const { salaryHistory, monthlyGrossSalary, bonus, shiftSystemEnabled, shiftSystemType, isSaturdayWorkManual: globalManual, isSaturdayWork: globalSatWork } = settings;

    let baseSalary = monthlyGrossSalary;
    let baseBonus = bonus;
    
    if (salaryHistory && salaryHistory[monthKey]) {
      const histEntry = salaryHistory[monthKey];
      baseSalary = histEntry.monthlyGrossSalary;
      baseBonus = histEntry.bonus;
    } else if (salaryHistory) {
      const mostRecentKey = sortedSalaryKeys.find(key => key <= monthKey);
      if (mostRecentKey) {
        baseSalary = salaryHistory[mostRecentKey].monthlyGrossSalary;
        baseBonus = salaryHistory[mostRecentKey].bonus;
      }
    }
    
    return {
      monthlyGrossSalary: baseSalary,
      bonus: baseBonus,
      isSaturdayWork: globalSatWork,
      isSaturdayWorkManual: globalManual,
      shiftSystemEnabled,
      shiftSystemType
    };
  }, [settings, sortedSalaryKeys]);

  const getShiftSettingsForDate = React.useCallback((date: Date) => {
    const result = getShiftSettingsForDatePure(date, settings);
    if (!result) return null;
    return {
      startDate: result.startDate,
      systemType: result.systemType,
      initialType: result.initialType,
      normalizedStartDate: result.normalizedStartDate
    };
  }, [settings]);

  const updateSettings = React.useCallback((newSettingsOrUpdater: SalarySettings | ((prev: SalarySettings) => SalarySettings), monthKey?: string, skipAllowanceHistory?: boolean) => {
    const currentSettings = globalSettings;
    const nextSettings = typeof newSettingsOrUpdater === 'function' 
      ? newSettingsOrUpdater(currentSettings) 
      : { ...newSettingsOrUpdater };

    const todayKey = getDateKey(new Date());

    if (nextSettings.shiftSystemType !== currentSettings.shiftSystemType) {
      // Sistem tipi değişti: farklı vardiya sayılarının saat anahtarları (örn. 3
      // vardiyadan kalan "night" değeri) birbirine karışmasın diye baştan temizliyoruz.
      // Doğru varsayılanlar hemen altta, systemType bağımsız olarak yeniden dolduruluyor.
      nextSettings.shiftStartTimes = {};
      if (nextSettings.shiftSystemType === '3-shift') {
        nextSettings.defaultStartTime = '08:05';
        nextSettings.defaultEndTime = '16:35';
      } else {
        nextSettings.defaultStartTime = '08:05';
        nextSettings.defaultEndTime = '18:05';
      }
    }

    // Vardiya sistemi açıkken, o an seçili sistem tipi için gereken TÜM saat
    // anahtarlarının dolu olduğundan emin ol. Kullanıcının kendi girdiği değerler
    // (varsa) korunur — sadece eksik/boş kalan anahtarlar makul varsayılanla
    // dolduruluyor. Bu, kullanıcı "Gece" alanına hiç dokunmadan kaydettiğinde
    // gece vardiyasının sessizce gündüz saatine düşmesini engelliyor.
    if (nextSettings.shiftSystemEnabled) {
      const shiftDefaults = getDefaultShiftStartTimes(nextSettings.shiftSystemType);
      nextSettings.shiftStartTimes = { ...shiftDefaults, ...(nextSettings.shiftStartTimes || {}) };
    }

    nextSettings.isSaturdayWork = isSaturdayWorkday(nextSettings);
    nextSettings.dailyWorkingHours = Number(nextSettings.dailyWorkingHours) || currentSettings.dailyWorkingHours;

    let activeDate = new Date();
    if (monthKey) {
      const [year, month] = monthKey.split('-').map(Number);
      activeDate = new Date(year, month - 1, 1);
    }
    
    const currentShift = getShiftSettingsForDate(activeDate);

    // YOL/YEMEK GÜNCELLEME: global değerler değiştiğinde (Settings ekranından)
    const allowanceChanged = 
      nextSettings.dailyMealAllowance !== currentSettings.dailyMealAllowance || 
      nextSettings.departureTravelAllowance !== currentSettings.departureTravelAllowance ||
      nextSettings.returnTravelAllowance !== currentSettings.returnTravelAllowance;

    if (allowanceChanged) {
      const departure = Number(nextSettings.departureTravelAllowance) || 0;
      const returnVal = Number(nextSettings.returnTravelAllowance) || 0;
      nextSettings.dailyTravelAllowance = departure + returnVal;

      if (skipAllowanceHistory) {
        // Settings ekranından: history'yi temizle, tüm aylar global değeri kullanır
        nextSettings.allowanceHistory = {};
      }
      // Mesai modalından bu blok tetiklenmez (global değerler değişmez)
    }

    const shiftFieldsChanged = 
      nextSettings.shiftSystemEnabled !== currentSettings.shiftSystemEnabled ||
      nextSettings.shiftSystemType !== (currentShift?.systemType || currentSettings.shiftSystemType) ||
      nextSettings.shiftStartDate !== (currentShift?.startDate || currentSettings.shiftStartDate) ||
      nextSettings.shiftInitialType !== (currentShift?.initialType || currentSettings.shiftInitialType);

    if (shiftFieldsChanged && nextSettings.shiftSystemEnabled) {
      const newHistory = [...(currentSettings.shiftHistory || [])];
      // Vardiya yeni aktif ediliyorsa (önceden kapalıydı veya history boştu)
      // startDate'i bugün olarak zorla — geçmiş aylar etkilenmesin
      const isFirstActivation = !currentSettings.shiftSystemEnabled || newHistory.length === 0;
      const startDate = isFirstActivation ? todayKey : (nextSettings.shiftStartDate || todayKey);
      
      const existingIdx = newHistory.findIndex(h => h.startDate === startDate);
      const entry = {
        startDate: startDate,
        systemType: nextSettings.shiftSystemType || '2-shift',
        initialType: nextSettings.shiftInitialType || 'day'
      };

      if (existingIdx >= 0) {
        newHistory[existingIdx] = entry;
      } else {
        newHistory.push(entry);
      }
      
      newHistory.sort((a, b) => b.startDate.localeCompare(a.startDate));
      nextSettings.shiftHistory = newHistory;
    }

    // MAAŞ HACZİ: yalnızca Settings ekranından (monthKey + skipAllowanceHistory) düzenlenir ve
    // sadece o ay ve sonrası için geçerli olur; geçmiş aylar eski değerleriyle kalır.
    if (monthKey && skipAllowanceHistory) {
      nextSettings.attachmentHistory = applyAttachmentChange(
        currentSettings, monthKey, !!nextSettings.hasSalaryAttachment, nextSettings.salaryAttachmentRate
      );
    } else {
      // Diğer kayıt yolları (mesai modalı, yedek ayarları vb.) haciz geçmişine dokunmaz.
      nextSettings.attachmentHistory = currentSettings.attachmentHistory;
    }
    // Genel alanlar, GERÇEK bugünün ayındaki geçerli değeri yansıtır (widget/native taraf bunları okur).
    if (nextSettings.attachmentHistory && Object.keys(nextSettings.attachmentHistory).length > 0) {
      const nowEffective = getAttachmentForMonth(nextSettings, getMonthKey(new Date()));
      nextSettings.hasSalaryAttachment = nowEffective.enabled;
      nextSettings.salaryAttachmentRate = nowEffective.rate;
    }

    if (monthKey) {
      const nextHistory = { ...(currentSettings.salaryHistory || {}) };
      
      nextHistory[monthKey] = {
        ...nextHistory[monthKey],
        monthlyGrossSalary: Number(nextSettings.monthlyGrossSalary),
        bonus: Number(nextSettings.bonus),
        shiftSystemEnabled: nextSettings.shiftSystemEnabled,
        shiftSystemType: nextSettings.shiftSystemType,
        defaultStartTime: nextSettings.defaultStartTime,
        defaultEndTime: nextSettings.defaultEndTime
      };
      nextSettings.salaryHistory = nextHistory;
    }
    
    globalSettings = nextSettings;
    saveGlobalSettings();
  }, [getShiftSettingsForDate]);

  const importSettings = React.useCallback((newSettings: SalarySettings) => {
    // Dışarıdan gelen ayarlar alan alan doğrulanır: türü/aralığı yanlış değerler atılır (mevcut değer
    // kalır), bilinmeyen alanlar alınmaz. Böylece bozuk bir yedek ayarları kalıcı olarak bozup
    // uygulamayı açılmaz hâle getiremez (bkz. importValidation.sanitizeImportedSettings).
    const { settings: clean, rejectedKeys, ignoredKeys } = sanitizeImportedSettings(newSettings);
    if (rejectedKeys.length > 0 || ignoredKeys.length > 0) {
      console.warn('İçe aktarılan ayarlarda atlanan alanlar:', { rejectedKeys, ignoredKeys });
    }
    globalSettings = { 
      ...settings, 
      ...(clean as Partial<SalarySettings>), 
      // Maaş geçmişi yedekten aynen alınır: kayıtlar da yedekle tamamen değiştiği için eski ve yeni
      // maaş geçmişi karışmasın. Eski yedeklerde bu alan yoksa mevcut geçmiş korunur.
      salaryHistory: clean.salaryHistory !== undefined
        ? (clean.salaryHistory as SalarySettings['salaryHistory'])
        : settings.salaryHistory,
      // Haciz geçmişi yedekten aynen alınır (genel haciz alanlarıyla tutarlı kalsın); eski yedeklerde yoksa boş.
      attachmentHistory: sanitizeAttachmentHistory(newSettings.attachmentHistory),
      // Yedekte avans bilgisi varsa (ve geçerliyse) onu al; eski yedeklerde yoksa mevcut avanslar korunur.
      advanceHistory: newSettings.advanceHistory !== undefined
        ? sanitizeAdvanceHistory(newSettings.advanceHistory)
        : settings.advanceHistory
    };
    saveGlobalSettings();
  }, [settings]);

  const getHourlyRate = React.useCallback((date?: Date) => {
    const workingHours = Number(settings.monthlyWorkingHours) || 225;
    if (workingHours <= 0) return 0;
    const salary = date ? getSalaryForDate(date) : { monthlyGrossSalary: settings.monthlyGrossSalary, bonus: settings.bonus };
    return Number(salary.monthlyGrossSalary) / workingHours;
  }, [settings, getSalaryForDate]);

  const getOvertimeRate = React.useCallback((date: Date, isHoliday: boolean = false, weeklyHours?: number) => {
    const grossHourlyRate = getHourlyRate(date);
    if (grossHourlyRate === 0) return 0;
    
    let multiplier = settings.weekdayMultiplier;
    
    if (isHoliday) {
      multiplier = settings.holidayMultiplier;
    } else if (date.getDay() === 0) {
      if (weeklyHours !== undefined && weeklyHours < 45) {
        multiplier = 2.0;
      } else {
        multiplier = settings.sundayMultiplier;
      }
    } else if (date.getDay() === 6) {
      multiplier = settings.saturdayMultiplier;
    }
    
    return Math.max(0, grossHourlyRate * multiplier);
  }, [getHourlyRate, settings]);

  return { 
    settings, 
    isLoaded, 
    updateSettings, 
    importSettings, 
    getHourlyRate, 
    getOvertimeRate, 
    getSalaryForDate, 
    getShiftSettingsForDate, 
    clearSalarySettings 
  };
};
