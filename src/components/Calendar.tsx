import React, { lazy, Suspense } from 'react';
import { CalendarTailwind } from './CalendarTailwind';
// Win95 varyantı LAZY: react95 JS+CSS'i yalnızca Win95 teması etkinken yüklensin
// diye (ana pakete girmesin). Bkz. loadWin95Bundle.ts — Win95 seçilince önden ısıtılır.
const CalendarWin95 = lazy(() =>
  import('./win95/CalendarWin95').then((m) => ({ default: m.CalendarWin95 })),
);

interface CalendarProps {
  currentDate: Date;
  onDateChange: (date: Date) => void;
  onDateClick: (date: Date) => void;
  win95Enabled: boolean;
}

/**
 * Calendar — router component.
 *
 * win95Enabled PROP'una göre CalendarTailwind veya CalendarWin95'i render eder.
 * Tüm veri/hesaplama mantığı useCalendarLogic.ts'te PAYLAŞILIYOR — burada
 * sadece görsel katman seçimi yapılıyor.
 *
 * win95Enabled bilgisi App.tsx'ten PROP olarak geliyor — burada tekrar
 * useTheme() ÇAĞRILMIYOR. Sebep: useTheme kendi useState'lerini barındıran
 * bir hook; App.tsx ve Calendar.tsx'te ayrı ayrı çağrılırsa iki bağımsız
 * state kopyası oluşur (ikisi de localStorage'dan okur ama birbirinden
 * senkron olmayabilir) — bu React'te klasik bir "duplicate state" hatasıdır.
 * Tek doğruluk kaynağı App.tsx'teki useTheme() çağrısı olmalı.
 */
export const Calendar: React.FC<CalendarProps> = ({ win95Enabled, ...props }) => {
  if (win95Enabled) {
    return (
      <Suspense fallback={null}>
        <CalendarWin95 {...props} />
      </Suspense>
    );
  }

  return <CalendarTailwind {...props} />;
};
