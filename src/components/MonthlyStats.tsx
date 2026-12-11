import React, { lazy, Suspense } from 'react';
import { MonthlyStatsTailwind } from './MonthlyStatsTailwind';
// Win95 varyantı LAZY: react95 JS+CSS'i yalnızca Win95 teması etkinken yüklensin
// diye (ana pakete girmesin). Bkz. loadWin95Bundle.ts.
const MonthlyStatsWin95 = lazy(() =>
  import('./win95/MonthlyStatsWin95').then((m) => ({ default: m.MonthlyStatsWin95 })),
);

interface MonthlyStatsProps {
  currentDate: Date;
  onOpenSettings: () => void;
  onOpenDataBackup: () => void;
  win95Enabled: boolean;
}

/**
 * MonthlyStats — router component.
 * win95Enabled PROP'una göre MonthlyStatsTailwind veya MonthlyStatsWin95'i
 * render eder. Tüm hesaplama mantığı useMonthlyStatsLogic.ts'te PAYLAŞILIYOR.
 */
export const MonthlyStats: React.FC<MonthlyStatsProps> = ({ win95Enabled, ...props }) => {
  if (win95Enabled) {
    return (
      <Suspense fallback={null}>
        <MonthlyStatsWin95 {...props} />
      </Suspense>
    );
  }
  return <MonthlyStatsTailwind {...props} />;
};
