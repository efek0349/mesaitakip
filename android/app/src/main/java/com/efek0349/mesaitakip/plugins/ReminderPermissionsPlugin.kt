package com.efek0349.mesaitakip.plugins

import android.app.AlarmManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import com.efek0349.mesaitakip.reminders.ExactAlarmHelper
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * ReminderPermissionsPlugin
 *
 * Maaş günü / mesai bitişi hatırlatıcılarının "bazen geç gelmesi" sorununun
 * KÖK SEBEBİ genelde iki izinden biri eksik olması:
 *
 * 1) SCHEDULE_EXACT_ALARM (Android 12+ "Alarmlar ve Hatırlatıcılar"):
 *    Kullanıcı bunu kapatırsa (ya da bazı OEM'lerde sistem otomatik geri
 *    alırsa), *Scheduler.kt dosyalarımız sessizce inexact alarm'a
 *    (AlarmManager.set) düşüyor — bu da sistemin uygun gördüğü zamana kadar
 *    dakikalarca gecikebiliyor.
 * 2) Pil optimizasyonu: Özellikle Xiaomi/MIUI, Samsung, Huawei, Oppo gibi
 *    OEM'lerde uygulama "uyuyan/kısıtlı" listesindeyse, AlarmManager doğru
 *    kurulsa bile bildirim teslimatı OEM'in kendi pil yöneticisi tarafından
 *    geciktirilebiliyor/engellenebiliyor.
 *
 * Bu plugin sadece DURUM okur ve kullanıcıyı ilgili sistem ayar ekranına
 * yönlendirir — hiçbir izni kullanıcı onayı olmadan otomatik değiştirmez.
 */
@CapacitorPlugin(name = "ReminderPermissions")
class ReminderPermissionsPlugin : Plugin() {

    @PluginMethod
    fun checkStatus(call: PluginCall) {
        val result = JSObject()
        result.put("exactAlarmGranted", isExactAlarmGranted())
        result.put("batteryOptimizationIgnored", isBatteryOptimizationIgnored())
        call.resolve(result)
    }

    /** Kullanıcıyı doğrudan "Alarmlar ve Hatırlatıcılar" izin ekranına götürür. */
    @PluginMethod
    fun openExactAlarmSettings(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
                    data = Uri.parse("package:${context.packageName}")
                }
                context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                call.resolve()
                return
            } catch (e: Exception) {
                // Bazı OEM'lerde bu ekran yok; aşağıdaki genel ayar sayfasına düş.
            }
        }
        openAppDetailsSettings(call)
    }

    /** Kullanıcıyı pil optimizasyonu istisna isteği diyaloğuna götürür. */
    @PluginMethod
    fun openBatteryOptimizationSettings(call: PluginCall) {
        try {
            val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                data = Uri.parse("package:${context.packageName}")
            }
            context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            call.resolve()
        } catch (e: Exception) {
            openAppDetailsSettings(call)
        }
    }

    private fun openAppDetailsSettings(call: PluginCall) {
        try {
            val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.parse("package:${context.packageName}")
            }
            context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            call.resolve()
        } catch (e: Exception) {
            call.reject("Ayarlar ekranı açılamadı: ${e.message}")
        }
    }

    private fun isExactAlarmGranted(): Boolean {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        return ExactAlarmHelper.canScheduleExact(alarmManager)
    }

    private fun isBatteryOptimizationIgnored(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true
        val powerManager = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        return powerManager.isIgnoringBatteryOptimizations(context.packageName)
    }
}
