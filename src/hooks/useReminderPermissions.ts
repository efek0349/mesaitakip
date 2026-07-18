import { useCallback, useEffect, useState } from 'react';
import {
  checkReminderPermissions,
  openBatteryOptimizationSettings,
  openExactAlarmSettings,
  ReminderPermissionStatus,
} from '../utils/reminderPermissions';

/**
 * Hatırlatıcıların (maaş günü / mesai bitişi) GEÇ gelmesine yol açabilecek
 * iki sistem izninin durumunu takip eder: "Alarmlar ve Hatırlatıcılar"
 * (exact alarm) ve pil optimizasyonu istisnası. Ayarlar ekranı açıldığında
 * ve kullanıcı ayardan geri döndüğünde (uygulama tekrar foreground olduğunda)
 * otomatik olarak yeniden kontrol eder — kullanıcı izni verip geri gelince
 * banner kendiliğinden kaybolsun diye.
 */
export function useReminderPermissions() {
  const [status, setStatus] = useState<ReminderPermissionStatus>({
    exactAlarmGranted: true,
    batteryOptimizationIgnored: true,
  });

  const refresh = useCallback(() => {
    checkReminderPermissions().then(setStatus);
  }, []);

  useEffect(() => {
    refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  return {
    ...status,
    needsAttention: !status.exactAlarmGranted || !status.batteryOptimizationIgnored,
    refresh,
    openExactAlarmSettings,
    openBatteryOptimizationSettings,
  };
}
