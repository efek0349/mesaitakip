package com.efek0349.mesaitakip;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.efek0349.mesaitakip.plugins.SafBackupPlugin;
import com.efek0349.mesaitakip.plugins.WidgetUpdatePlugin;
import com.efek0349.mesaitakip.plugins.SalaryReminderPlugin;
import com.efek0349.mesaitakip.plugins.WorkEndReminderPlugin;
import com.efek0349.mesaitakip.plugins.ReminderExclusionsPlugin;
import com.efek0349.mesaitakip.plugins.AutoBackupSchedulerPlugin;
import com.efek0349.mesaitakip.plugins.ReminderPermissionsPlugin;
import com.efek0349.mesaitakip.holidays.HolidaySyncScheduler;
import com.efek0349.mesaitakip.plugins.SecureTokenPlugin;
import com.efek0349.mesaitakip.plugins.AnalyticsPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SafBackupPlugin.class);
        registerPlugin(WidgetUpdatePlugin.class);
        registerPlugin(SalaryReminderPlugin.class);
        registerPlugin(WorkEndReminderPlugin.class);
        registerPlugin(ReminderExclusionsPlugin.class);
        registerPlugin(AutoBackupSchedulerPlugin.class);
        registerPlugin(ReminderPermissionsPlugin.class);
        registerPlugin(SecureTokenPlugin.class);
        registerPlugin(AnalyticsPlugin.class);
        super.onCreate(savedInstanceState);

        // Resmi/dini tatil verisini uygulama kapalıyken de periyodik olarak
        // taze tutmak için (bkz. HolidaySyncWorker.kt). Kullanıcıya açık bir
        // ayar sunulmuyor, bu yüzden JS'ten çağrı beklemeden burada
        // kuruluyor — WorkManager KEEP politikasıyla bu çağrı her açılışta
        // ucuz ve zararsızdır.
        HolidaySyncScheduler.ensureScheduled(this);

        // Ana ekrandaki "Mesai Ekle" widget'ı, "Ekle" işleminden sonra kısa bir
        // bilgilendirme bildirimi gösteriyor (bkz. MesaiWidgetProvider.kt).
        // Android 13 (API 33) ve üzerinde bildirim göstermek için çalışma
        // zamanı izni gerekiyor — uygulama ilk açıldığında bu izni istiyoruz.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(this, new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1001);
            }
        }
    }
}