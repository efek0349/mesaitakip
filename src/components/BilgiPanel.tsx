import React, { lazy, Suspense } from 'react';
import { BilgiPanelTailwind } from './BilgiPanelTailwind';
// Win95 varyantı LAZY: react95 JS+CSS'i yalnızca Win95 teması etkinken yüklensin
// diye (ana pakete girmesin). Bkz. loadWin95Bundle.ts.
const BilgiPanelWin95 = lazy(() =>
  import('./win95/BilgiPanelWin95').then((m) => ({ default: m.BilgiPanelWin95 })),
);

interface BilgiPanelProps {
  win95Enabled: boolean;
}

export const BilgiPanel: React.FC<BilgiPanelProps> = ({ win95Enabled }) => {
  if (win95Enabled) {
    return (
      <Suspense fallback={null}>
        <BilgiPanelWin95 />
      </Suspense>
    );
  }
  return <BilgiPanelTailwind />;
};
