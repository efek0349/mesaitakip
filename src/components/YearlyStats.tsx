import React, { lazy, Suspense } from 'react';
import { YearlyStatsTailwind } from './YearlyStatsTailwind';
// Win95 varyantı LAZY: react95 JS+CSS'i yalnızca Win95 teması etkinken
// yüklensin diye (ana pakete girmesin). Bkz. loadWin95Bundle.ts.
const YearlyStatsWin95 = lazy(() =>
  import('./win95/YearlyStatsWin95').then((m) => ({ default: m.YearlyStatsWin95 })),
);

interface YearlyStatsProps {
  isOpen: boolean;
  onClose: () => void;
  win95Enabled: boolean;
}

/**
 * YearlyStats — router component.
 * win95Enabled PROP'una göre YearlyStatsTailwind veya YearlyStatsWin95'i
 * render eder. Tüm hesaplama mantığı useYearlyStatsLogic.ts'te PAYLAŞILIYOR.
 */
export const YearlyStats: React.FC<YearlyStatsProps> = ({ win95Enabled, ...props }) => {
  if (win95Enabled) {
    return (
      <Suspense fallback={null}>
        <YearlyStatsWin95 {...props} />
      </Suspense>
    );
  }
  return <YearlyStatsTailwind {...props} />;
};