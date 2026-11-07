import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { MonthlyData } from '../types/overtime';
import { storage } from '../utils/storageUtils';
import { EMPTY_DATA_NOTICE_DISMISSED_KEY, isMonthlyDataEmpty } from '../utils/emptyDataNotice';

/**
 * Web'de (tarayıcı/ana ekrana eklenen site/Tauri) hiç veri yokken gösterilen
 * "Kayıtlı veri bulunamadı" ekranının durumu.
 *
 * NE ZAMAN AÇILIR: oturumun İLK veri yüklemesi bittiğinde, hiçbir ayda kayıt yoksa
 * ve kullanıcı daha önce "Anladım"a basmadıysa. Bu; tarayıcı verisi silindiğinde,
 * uygulamadaki "Tüm verileri temizle" sonrasında ve ilk kez boş açılışta olur.
 *
 * NE ZAMAN AÇILMAZ: native uygulamada (orada tarayıcı verisi diye bir şey yok); veri
 * varsa; oturum içinde sonradan kayıtlar tek tek silinirse (yalnızca ilk yüklemede
 * değerlendirilir); "Anladım"dan sonra (kalıcı olarak saklanır).
 */
export const useEmptyDataNotice = (isLoaded: boolean, monthlyData: MonthlyData) => {
  const [open, setOpen] = useState(false);
  const evaluated = useRef(false);
  const dataRef = useRef(monthlyData);
  useEffect(() => {
    dataRef.current = monthlyData;
  }, [monthlyData]);

  useEffect(() => {
    if (!isLoaded || evaluated.current) return;
    evaluated.current = true;
    if (Capacitor.isNativePlatform()) return;
    if (!isMonthlyDataEmpty(dataRef.current)) return;

    storage
      .get(EMPTY_DATA_NOTICE_DISMISSED_KEY)
      .then((dismissed) => {
        if (!dismissed) setOpen(true);
      })
      .catch(() => { /* okunamazsa göstermeyiz; veriyi etkilemez */ });
  }, [isLoaded]);

  const dismiss = useCallback(() => {
    setOpen(false);
    storage.set(EMPTY_DATA_NOTICE_DISMISSED_KEY, '1').catch(() => { /* en iyi çaba */ });
  }, []);

  return { open, dismiss };
};
