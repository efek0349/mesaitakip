import { registerPlugin } from '@capacitor/core';

export interface NativeAnalyticsPlugin {
  /**
   * Native Firebase Analytics toplamasını açar/kapatır.
   * `available=false`: bu derlemede analitik yok (ör. google-services.json eksik).
   */
  setEnabled(options: { enabled: boolean }): Promise<{ available: boolean; enabled: boolean }>;
}

/** Android eklentisi: android/.../plugins/AnalyticsPlugin.kt ("NativeAnalytics"). Web'de çağrılmaz. */
export const NativeAnalytics = registerPlugin<NativeAnalyticsPlugin>('NativeAnalytics');
