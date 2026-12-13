import React, { useState, useCallback, useMemo } from 'react';
import { useDepsChanged } from './useDepsChanged';
import { Capacitor } from '@capacitor/core';
import { useSalarySettings } from './useSalarySettings';
import { SalarySettings as SalarySettingsType } from '../types/overtime';
import { APP_VERSION } from '../constants';
import { getMonthKey, getDateKey, isSaturdayWorkday, calculateDailyGrossHours, calculateEffectiveHours } from '../utils/dateUtils';
import { getMonthAdvances, getAdvanceDuesForMonth, sumAdvanceDues, splitIntoInstallments, parseAdvanceAmount, addAdvanceToHistory, removeAdvanceFromHistory, createAdvanceId, sanitizeInstallmentsInput, parseInstallmentsInput, canSplitIntoInstallments } from '../utils/advanceUtils';
import { showToast } from '../utils/toastUtils';
import { getAttachmentForMonth } from '../utils/attachmentUtils';
import { calculateSeverancePay, calculateNoticePay } from '../utils/salaryUtils';
import { calculateAnnualLeave } from '../utils/annualLeaveUtils';
import { calculateGrossToNet, getIncomeTaxBrackets, getMinimumWageGross, getDeductionRates, DEFAULT_INCOME_TAX_BRACKETS, DEFAULT_MINIMUM_WAGE_GROSS } from '../utils/incomeTaxUtils';

export type SettingsTab = 'general' | 'salary' | 'tax' | 'severance' | 'system';

/**
 * useSettingsLogic — Settings.tsx'in TÜM state/handler mantığı.
 * Tailwind ve Win95 versiyonları arasında PAYLAŞILAN tek doğruluk kaynağı.
 */
export function useSettingsLogic(isOpen: boolean, onClose: () => void, currentDate: Date) {
  const isWeb = useMemo(() => {
    try {
      return Capacitor.getPlatform() === 'web';
    } catch (e) {
      return true;
    }
  }, []);

  const { settings, updateSettings, getSalaryForDate, getShiftSettingsForDate } = useSalarySettings();
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');

  const [formData, setFormData] = useState<SalarySettingsType>(() => ({
    ...settings,
    shiftSystemEnabled: settings.shiftSystemEnabled ?? false,
    shiftSystemType: settings.shiftSystemType ?? '2-shift',
    shiftStartDate: settings.shiftStartDate ?? getDateKey(new Date()),
    shiftInitialType: settings.shiftInitialType ?? 'day',
    severanceCeiling: settings.severanceCeiling ?? 73729.87,
    useOfficialRates: settings.useOfficialRates ?? true,
    deductOvertimeTax: settings.deductOvertimeTax ?? false,
    overtimeGrossSalary: settings.overtimeGrossSalary,
    sgkEmployeeRate: settings.sgkEmployeeRate ?? 14,
    unemploymentRate: settings.unemploymentRate ?? 1,
    stampTaxRate: settings.stampTaxRate ?? 0.759,
    severanceStampTaxRate: settings.severanceStampTaxRate ?? 0.759,
    severanceBaseGross: settings.severanceBaseGross ?? 33030.00,
    usedAnnualLeaveDays: settings.usedAnnualLeaveDays ?? 0,
    noticePayCumulativeBase: settings.noticePayCumulativeBase ?? 0,
    minimumWageGross: settings.minimumWageGross ?? 33030,
    taxBracket1Limit: settings.taxBracket1Limit ?? 190000, taxBracket1Rate: settings.taxBracket1Rate ?? 15,
    taxBracket2Limit: settings.taxBracket2Limit ?? 400000, taxBracket2Rate: settings.taxBracket2Rate ?? 20,
    taxBracket3Limit: settings.taxBracket3Limit ?? 1500000, taxBracket3Rate: settings.taxBracket3Rate ?? 27,
    taxBracket4Limit: settings.taxBracket4Limit ?? 5300000, taxBracket4Rate: settings.taxBracket4Rate ?? 35,
    taxBracket5Rate: settings.taxBracket5Rate ?? 40,
    departureTravelAllowance: settings.departureTravelAllowance ?? (settings.dailyTravelAllowance ? settings.dailyTravelAllowance / 2 : 0),
    returnTravelAllowance: settings.returnTravelAllowance ?? (settings.dailyTravelAllowance ? settings.dailyTravelAllowance / 2 : 0)
  }));

  const [updateStatus, setUpdateStatus] = useState<{
    loading: boolean;
    version?: string;
    isNew?: boolean;
    error?: string;
  }>({ loading: false });

  const formSyncNeeded = useDepsChanged([isOpen, settings, currentDate, getSalaryForDate, getShiftSettingsForDate]);
  if (formSyncNeeded && isOpen) {
    const monthSalary = getSalaryForDate(currentDate);
    const shiftForDate = getShiftSettingsForDate(currentDate);

    setFormData({
      ...settings,
      monthlyGrossSalary: monthSalary.monthlyGrossSalary,
      bonus: monthSalary.bonus,
      tesRate: settings.tesRate ?? 3,
      // Haciz ay bazlı: form, ekranda gezinilen ayın geçerli haciz değerini gösterir
      hasSalaryAttachment: getAttachmentForMonth(settings, getMonthKey(currentDate)).enabled,
      salaryAttachmentRate: getAttachmentForMonth(settings, getMonthKey(currentDate)).rate,
      shiftSystemEnabled: settings.shiftSystemEnabled ?? false,
      shiftSystemType: shiftForDate?.systemType || settings.shiftSystemType || '2-shift',
      shiftStartDate: shiftForDate?.startDate || settings.shiftStartDate || getDateKey(new Date()),
      shiftInitialType: shiftForDate?.initialType || settings.shiftInitialType || 'day',
      severanceCeiling: settings.severanceCeiling ?? 73729.87,
      useOfficialRates: settings.useOfficialRates ?? true,
      deductOvertimeTax: settings.deductOvertimeTax ?? false,
      overtimeGrossSalary: settings.overtimeGrossSalary,
      sgkEmployeeRate: settings.sgkEmployeeRate ?? 14,
      unemploymentRate: settings.unemploymentRate ?? 1,
      stampTaxRate: settings.stampTaxRate ?? 0.759,
      severanceStampTaxRate: settings.severanceStampTaxRate ?? 0.759,
      severanceBaseGross: settings.severanceBaseGross ?? 33030.00,
      usedAnnualLeaveDays: settings.usedAnnualLeaveDays ?? 0,
      noticePayCumulativeBase: settings.noticePayCumulativeBase ?? 0,
      minimumWageGross: settings.minimumWageGross ?? 33030,
      taxBracket1Limit: settings.taxBracket1Limit ?? 190000, taxBracket1Rate: settings.taxBracket1Rate ?? 15,
      taxBracket2Limit: settings.taxBracket2Limit ?? 400000, taxBracket2Rate: settings.taxBracket2Rate ?? 20,
      taxBracket3Limit: settings.taxBracket3Limit ?? 1500000, taxBracket3Rate: settings.taxBracket3Rate ?? 27,
      taxBracket4Limit: settings.taxBracket4Limit ?? 5300000, taxBracket4Rate: settings.taxBracket4Rate ?? 35,
      taxBracket5Rate: settings.taxBracket5Rate ?? 40,
      departureTravelAllowance: settings.departureTravelAllowance ?? (settings.dailyTravelAllowance ? settings.dailyTravelAllowance / 2 : 0),
      returnTravelAllowance: settings.returnTravelAllowance ?? (settings.dailyTravelAllowance ? settings.dailyTravelAllowance / 2 : 0)
    });
  }

  // ─── AVANS (Maaş sekmesi) ────────────────────────────────────────────────
  // Ekranda gezinilen aya ait avanslar. Bu ekrandaki TÜM değişiklikler gibi, avans
  // ekleme/silme de taslaktır (formData üzerinde) ve "Kaydet" ile kalıcı olur.
  const advanceMonthKey = getMonthKey(currentDate);
  const advanceMonthRange = useMemo(() => {
    const [y, m] = advanceMonthKey.split('-').map(Number);
    const last = new Date(y, m, 0).getDate();
    return { min: `${advanceMonthKey}-01`, max: `${advanceMonthKey}-${String(last).padStart(2, '0')}` };
  }, [advanceMonthKey]);
  // Varsayılan tarih: ay şu anki aysa bugün, değilse ayın ilk günü
  const defaultAdvanceDate = useMemo(() => {
    const now = new Date();
    return getMonthKey(now) === advanceMonthKey ? getDateKey(now) : advanceMonthRange.min;
  }, [advanceMonthKey, advanceMonthRange]);

  const [advanceAmountInput, setAdvanceAmountInput] = useState('');
  const [advanceDateInput, setAdvanceDateInput] = useState(defaultAdvanceDate);
  // Taksit sayısı kutusu (metin). BOŞ = taksitsiz (VARSAYILAN). Kullanıcı serbestçe 2–48 girer.
  const [advanceInstallmentsInput, setAdvanceInstallmentsInputRaw] = useState('');
  const setAdvanceInstallmentsInput = useCallback((v: string) => setAdvanceInstallmentsInputRaw(sanitizeInstallmentsInput(v)), []);
  const advanceInstallments = parseInstallmentsInput(advanceInstallmentsInput); // number | null (taksitsiz)
  const advanceResetNeeded = useDepsChanged([isOpen, defaultAdvanceDate]);
  if (advanceResetNeeded && isOpen) {
    setAdvanceAmountInput('');
    setAdvanceDateInput(defaultAdvanceDate);
    setAdvanceInstallmentsInputRaw('');
  }

  const advanceMonthAdvances = useMemo(
    () => getMonthAdvances(formData.advanceHistory, advanceMonthKey),
    [formData.advanceHistory, advanceMonthKey]
  );
  // Bu ay maaştan düşecek tüm kesintiler: bu ay alınanlar + önceki aylardan gelen taksitler
  const advanceMonthDues = useMemo(
    () => getAdvanceDuesForMonth(formData.advanceHistory, advanceMonthKey),
    [formData.advanceHistory, advanceMonthKey]
  );
  const advanceMonthDueTotal = sumAdvanceDues(advanceMonthDues);
  // Yalnızca ÖNCEKİ aylarda alınmış avansların bu aya düşen taksitleri (salt okunur satırlar)
  const advanceCarryDues = useMemo(
    () => advanceMonthDues.filter(d => d.originMonthKey !== advanceMonthKey),
    [advanceMonthDues, advanceMonthKey]
  );
  const advanceInstallmentPreview = useMemo(() => {
    const amount = parseAdvanceAmount(advanceAmountInput);
    if (!advanceInstallments || !(amount > 0)) return null;
    if (!canSplitIntoInstallments(amount, advanceInstallments)) return null;
    const parts = splitIntoInstallments(amount, advanceInstallments);
    return { count: advanceInstallments, first: parts[0], last: parts[parts.length - 1] };
  }, [advanceAmountInput, advanceInstallments]);

  const handleAddAdvance = useCallback(() => {
    const amount = parseAdvanceAmount(advanceAmountInput);
    if (!(amount > 0)) {
      showToast('Geçerli bir avans tutarı gir.', 'error');
      return;
    }
    if (!advanceDateInput.startsWith(`${advanceMonthKey}-`)) {
      showToast('Avans tarihi gösterilen aya ait olmalı.', 'error');
      return;
    }
    if (advanceInstallments && !canSplitIntoInstallments(amount, advanceInstallments)) {
      showToast('Taksit tutarı en az ₺0,01 olmalı: taksit sayısını azalt veya tutarı artır.', 'error');
      return;
    }
    const entry = { id: createAdvanceId(), date: advanceDateInput, amount, installments: advanceInstallments ?? undefined };
    if (!addAdvanceToHistory(formData.advanceHistory, entry)) {
      showToast('Avans eklenemedi (tarih veya tutar geçersiz).', 'error');
      return;
    }
    setFormData(prev => ({ ...prev, advanceHistory: addAdvanceToHistory(prev.advanceHistory, entry) ?? prev.advanceHistory }));
    setAdvanceAmountInput('');
    setAdvanceInstallmentsInputRaw(''); // her yeni avans taksitsiz (boş) başlar
  }, [advanceAmountInput, advanceDateInput, advanceInstallments, advanceMonthKey, formData.advanceHistory]);

  const handleRemoveAdvance = useCallback((id: string) => {
    setFormData(prev => ({ ...prev, advanceHistory: removeAdvanceFromHistory(prev.advanceHistory, advanceMonthKey, id) }));
  }, [advanceMonthKey]);

  const handleSave = useCallback(() => {
    const monthKey = getMonthKey(currentDate);
    updateSettings(formData, monthKey, true); // true = settings ekranından, history'ye yazma
    onClose();
  }, [currentDate, updateSettings, formData, onClose]);

  const checkUpdates = useCallback(async () => {
    if (isWeb) return;
    setUpdateStatus({ loading: true, error: undefined, version: undefined });

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);

      const response = await fetch('https://api.github.com/repos/efek0349/mesaitakip/releases/latest', {
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (!response.ok) throw new Error('Güncelleme kontrolü başarısız.');

      const data = await response.json();
      const latestVersion = (data.tag_name || '').replace('v', '');

      if (!latestVersion) throw new Error('Versiyon bilgisi alınamadı.');

      const v1Parts = latestVersion.split('.').map(Number);
      const v2Parts = APP_VERSION.split('.').map(Number);
      let isNew = false;

      for (let i = 0; i < Math.max(v1Parts.length, v2Parts.length); i++) {
        const p1 = v1Parts[i] || 0;
        const p2 = v2Parts[i] || 0;
        if (p1 > p2) { isNew = true; break; }
        if (p1 < p2) { isNew = false; break; }
      }

      setUpdateStatus({
        loading: false,
        version: latestVersion,
        isNew: isNew
      });
    } catch (error: any) {
      setUpdateStatus({
        loading: false,
        error: error.name === 'AbortError' ? 'Bağlantı zaman aşımına uğradı.' : 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.'
      });
    }
  }, [isWeb]);

  /**
   * handleInputChange — value parametresi SalarySettingsType[K] | string olarak
   * genişletildi. Sebep: sayısal alanlar (monthlyGrossSalary, bonus, vb.) form
   * tipinde `number`, ama <input> elementlerinden gelen e.target.value her
   * zaman `string`. Fonksiyon gövdesi zaten numericFields.includes(field) ile
   * bunu doğru işliyordu (orijinal kod, runtime'da hatasız) — ama TS strict
   * modda statik olarak bunu çıkaramadığı için gerçek `tsc` derlemesi tip
   * hatası veriyordu. Tipi gerçek kullanımla eşleştirerek düzelttim.
   */
  const handleInputChange = useCallback(<K extends keyof SalarySettingsType>(field: K, value: SalarySettingsType[K] | string) => {
    const numericFields: (keyof SalarySettingsType)[] = [
      'monthlyGrossSalary', 'bonus', 'monthlyWorkingHours', 'dailyWorkingHours',
      'tesRate', 'salaryAttachmentRate', 'dailyMealAllowance', 'dailyTravelAllowance',
      'departureTravelAllowance', 'returnTravelAllowance',
      'severanceCeiling', 'severanceStampTaxRate', 'severanceBaseGross',
      'weekdayMultiplier', 'saturdayMultiplier', 'sundayMultiplier', 'holidayMultiplier',
      'usedAnnualLeaveDays',
      'minimumWageGross',
      'taxBracket1Limit', 'taxBracket1Rate',
      'taxBracket2Limit', 'taxBracket2Rate',
      'taxBracket3Limit', 'taxBracket3Rate',
      'taxBracket4Limit', 'taxBracket4Rate',
      'taxBracket5Rate',
      'overtimeGrossSalary', 'sgkEmployeeRate', 'unemploymentRate', 'stampTaxRate'
    ];

    if (numericFields.includes(field)) {
      let stringValue = String(value).replace(/[^0-9.,]/g, '').replace(',', '.');
      const parts = stringValue.split('.');
      if (parts.length > 2) {
        stringValue = parts[0] + '.' + parts.slice(1).join('');
      }
      setFormData(prev => ({ ...prev, [field]: stringValue as any }));
      return;
    }

    if (field === 'shiftSystemType') {
      const newType = value as '2-shift' | '3-shift';
      setFormData(prev => {
        const next = { ...prev, shiftSystemType: newType };
        // Sistem tipi değişince önceki tipin saat anahtarları (örn. 3 vardiyadan
        // kalan "night") karışmasın diye temizleyip, yeni tip için standart
        // varsayılanları dolduruyoruz.
        if (newType === '3-shift') {
          next.defaultStartTime = '08:05';
          next.defaultEndTime = '16:35';
          next.shiftStartTimes = { morning: '08:05', afternoon: '16:05', night: '00:05' };
        } else {
          next.defaultStartTime = '08:05';
          next.defaultEndTime = '18:05';
          next.shiftStartTimes = { day: '08:05', night: '20:05' };
        }
        next.isSaturdayWork = isSaturdayWorkday(next);
        const gross = calculateDailyGrossHours(next.defaultStartTime, next.defaultEndTime);
        next.dailyWorkingHours = calculateEffectiveHours(gross, next.deductBreakTime);
        return next;
      });
      return;
    }

    if (field === 'shiftSystemEnabled' && value === true) {
      // Vardiya sistemi ilk kez açılıyor: kullanıcı "Gece" (veya 3 vardiyada
      // "Öğle"/"Gece") alanına hiç dokunmadan kaydederse eksik kalmasın diye,
      // o an seçili sistem tipi için eksik olan saat anahtarlarını (varsa
      // kullanıcının girdiği değerlere dokunmadan) makul varsayılanla dolduruyoruz.
      setFormData(prev => {
        const type = prev.shiftSystemType || '2-shift';
        const defaults = type === '3-shift'
          ? { morning: '08:05', afternoon: '16:05', night: '00:05' }
          : { day: '08:05', night: '20:05' };
        return {
          ...prev,
          shiftSystemEnabled: true,
          shiftStartTimes: { ...defaults, ...(prev.shiftStartTimes || {}) }
        };
      });
      return;
    }

    if (field === 'defaultStartTime' || field === 'defaultEndTime' || field === 'shiftInitialType') {
      setFormData(prev => {
        const next = { ...prev, [field]: value };
        next.isSaturdayWork = isSaturdayWorkday(next);
        const gross = calculateDailyGrossHours(next.defaultStartTime, next.defaultEndTime);
        next.dailyWorkingHours = calculateEffectiveHours(gross, next.deductBreakTime);
        return next;
      });
      return;
    }

    if (field === 'hasSalaryAttachment' && value === true) {
      setFormData(prev => {
        const hasRate = prev.salaryAttachmentRate && Number(prev.salaryAttachmentRate) > 0;
        return {
          ...prev,
          hasSalaryAttachment: true,
          salaryAttachmentRate: hasRate ? prev.salaryAttachmentRate : (25 as any)
        };
      });
      return;
    }

    if (field === 'hasTES' && value === true) {
      setFormData(prev => {
        const hasRate = prev.tesRate && Number(prev.tesRate) > 0;
        return {
          ...prev,
          hasTES: true,
          tesRate: hasRate ? prev.tesRate : (3 as any)
        };
      });
      return;
    }

    setFormData(prev => ({ ...prev, [field]: value }));
  }, []);

  const handleNumericFocus = useCallback((e: React.FocusEvent<HTMLInputElement>) => {
    if (e.target.value === '0' || e.target.value === '0.00' || e.target.value === '0.0') {
      e.target.value = '';
    }
    requestAnimationFrame(() => e.target.select());
  }, []);

  const handleNumericBlur = useCallback(<K extends keyof SalarySettingsType>(field: K) => (e: React.FocusEvent<HTMLInputElement>) => {
    if (e.target.value.trim() === '') {
      setFormData(prev => ({ ...prev, [field]: '0' as any }));
    }
  }, []);

  const severancePreview = useMemo(() => {
    const monthSalary = getSalaryForDate(currentDate);
    return calculateSeverancePay(formData, monthSalary);
  }, [formData, currentDate, getSalaryForDate]);

  const noticePayPreview = useMemo(() => {
    return calculateNoticePay(formData, Number(formData.noticePayCumulativeBase) || 0, getIncomeTaxBrackets(formData));
  }, [formData]);

  const annualLeavePreview = useMemo(() => {
    return calculateAnnualLeave(formData);
  }, [formData]);

  // --- Brüt/Net Maaş Hesaplayıcı (gelir vergisi dilimi otomatik tespiti) ---
  const [taxCalcGross, setTaxCalcGross] = useState('');
  const [taxCalcCumulativeBase, setTaxCalcCumulativeBase] = useState('');

  const handleTaxCalcGrossChange = useCallback((value: string) => {
    let stringValue = value.replace(/[^0-9.,]/g, '').replace(',', '.');
    const parts = stringValue.split('.');
    if (parts.length > 2) stringValue = parts[0] + '.' + parts.slice(1).join('');
    setTaxCalcGross(stringValue);
  }, []);

  const handleTaxCalcCumulativeBaseChange = useCallback((value: string) => {
    let stringValue = value.replace(/[^0-9.,]/g, '').replace(',', '.');
    const parts = stringValue.split('.');
    if (parts.length > 2) stringValue = parts[0] + '.' + parts.slice(1).join('');
    setTaxCalcCumulativeBase(stringValue);
  }, []);

  const taxCalcResult = useMemo(() => {
    const gross = Number(taxCalcGross);
    if (!gross || gross <= 0) return null;
    return calculateGrossToNet(gross, Number(taxCalcCumulativeBase) || 0, {
      brackets: getIncomeTaxBrackets(formData),
      minimumWageGross: getMinimumWageGross(formData),
      rates: getDeductionRates(formData),
    });
  }, [taxCalcGross, taxCalcCumulativeBase, formData]);

  const applyTaxCalcResultToSalary = useCallback(() => {
    if (!taxCalcResult) return;
    handleInputChange('monthlyGrossSalary', taxCalcResult.netSalary.toFixed(2));
  }, [taxCalcResult, handleInputChange]);

  const resetTaxSettingsToDefault = useCallback(() => {
    setFormData(prev => ({
      ...prev,
      minimumWageGross: DEFAULT_MINIMUM_WAGE_GROSS,
      taxBracket1Limit: DEFAULT_INCOME_TAX_BRACKETS[0].upTo, taxBracket1Rate: DEFAULT_INCOME_TAX_BRACKETS[0].rate * 100,
      taxBracket2Limit: DEFAULT_INCOME_TAX_BRACKETS[1].upTo, taxBracket2Rate: DEFAULT_INCOME_TAX_BRACKETS[1].rate * 100,
      taxBracket3Limit: DEFAULT_INCOME_TAX_BRACKETS[2].upTo, taxBracket3Rate: DEFAULT_INCOME_TAX_BRACKETS[2].rate * 100,
      taxBracket4Limit: DEFAULT_INCOME_TAX_BRACKETS[3].upTo, taxBracket4Rate: DEFAULT_INCOME_TAX_BRACKETS[3].rate * 100,
      taxBracket5Rate: DEFAULT_INCOME_TAX_BRACKETS[4].rate * 100,
    }));
  }, []);

  /**
   * Ayın Günü (1-31), Kaç Dakika Önce (1-60) gibi sınırlı tam sayı alanları
   * için: YAZARKEN (onChange'de) sınırlama/dönüştürme YAPILMAZ — sadece ham
   * string state'e yazılır, böylece "7" veya "07" gibi tek haneli/başında
   * sıfır olan değerler serbestçe yazılabilir. Sınırlama SADECE odaktan
   * çıkınca (onBlur) uygulanır. Her tuş vuruşunda Math.min/max ile anlık
   * clamp yapmak, controlled input'un değerini/imleç konumunu her seferinde
   * sıfırlıyordu — bu da örn. "7" yazmaya çalışırken alanın "1"e sabitlenip
   * bir sonraki basılan rakamın başa eklenerek "71"e (sonra 31'e clamp)
   * dönüşmesine yol açıyordu.
   */
  const handleBoundedIntegerBlur = useCallback(<K extends keyof SalarySettingsType>(field: K, min: number, max: number, fallback: number) => (e: React.FocusEvent<HTMLInputElement>) => {
    const raw = e.target.value.trim();
    let n = parseInt(raw, 10);
    if (isNaN(n)) n = fallback;
    n = Math.min(max, Math.max(min, n));
    setFormData(prev => ({ ...prev, [field]: n as any }));
  }, []);

  return {
    isWeb,
    activeTab, setActiveTab,
    formData,
    updateStatus,
    handleSave,
    checkUpdates,
    handleInputChange,
    handleNumericFocus,
    handleNumericBlur,
    handleBoundedIntegerBlur,
    severancePreview,
    noticePayPreview,
    annualLeavePreview,
    taxCalcGross,
    setTaxCalcGross: handleTaxCalcGrossChange,
    taxCalcCumulativeBase,
    setTaxCalcCumulativeBase: handleTaxCalcCumulativeBaseChange,
    taxCalcResult,
    applyTaxCalcResultToSalary,
    resetTaxSettingsToDefault,
    // avans
    advanceMonthAdvances, advanceMonthDueTotal, advanceCarryDues,
    advanceInstallmentsInput, setAdvanceInstallmentsInput, advanceInstallmentPreview,
    advanceAmountInput, setAdvanceAmountInput,
    advanceDateInput, setAdvanceDateInput,
    advanceMonthRange,
    handleAddAdvance, handleRemoveAdvance,
  };
}
