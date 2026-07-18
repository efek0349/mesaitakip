import { registerPlugin, Capacitor } from '@capacitor/core';

// ReminderPermissions — native köprü (bkz.
// android/.../plugins/ReminderPermissionsPlugin.kt).
//
// Maaş günü / mesai bitişi hatırlatıcılarının "bazen geç gelmesi" sorununun
// kök sebebi genelde iki sistem izninden biri eksik olması: "Alarmlar ve
// Hatırlatıcılar" (exact alarm) ve pil optimizasyonu istisnası. Bu modül
// sadece DURUM okur ve kullanıcıyı ilgili ayar ekranına yönlendirir —
// hiçbir izni kullanıcı onayı olmadan otomatik değiştirmez.
export interface ReminderPermissionsPlugin {
  checkStatus(): Promise<{
    exactAlarmGranted: boolean;
    batteryOptimizationIgnored: boolean;
  }>;
  openExactAlarmSettings(): Promise<void>;
  openBatteryOptimizationSettings(): Promise<void>;
}

export const ReminderPermissions = registerPlugin<ReminderPermissionsPlugin>('ReminderPermissions');

export interface ReminderPermissionStatus {
  exactAlarmGranted: boolean;
  batteryOptimizationIgnored: boolean;
}

/**
 * İzin durumunu okur. Web'de (Capacitor native platformu yokken) her zaman
 * "sorun yok" döner — uyarı sadece gerçek Android cihazda anlamlı.
 */
export async function checkReminderPermissions(): Promise<ReminderPermissionStatus> {
  if (!Capacitor.isNativePlatform()) {
    return { exactAlarmGranted: true, batteryOptimizationIgnored: true };
  }
  try {
    return await ReminderPermissions.checkStatus();
  } catch (e) {
    // Plugin bulunamadı/eski APK sürümü vb. — sessizce "sorun yok" varsay,
    // uyarı banner'ı yanlışlıkla gösterilmesin.
    return { exactAlarmGranted: true, batteryOptimizationIgnored: true };
  }
}

export async function openExactAlarmSettings(): Promise<void> {
  try {
    await ReminderPermissions.openExactAlarmSettings();
  } catch (e) {
    // yoksay
  }
}

export async function openBatteryOptimizationSettings(): Promise<void> {
  try {
    await ReminderPermissions.openBatteryOptimizationSettings();
  } catch (e) {
    // yoksay
  }
}
