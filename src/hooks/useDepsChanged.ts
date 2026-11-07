import { useState } from 'react';

/**
 * Bağımlılıklar bir önceki render'a göre değiştiyse (veya ilk render ise) true döner.
 *
 * "Prop/state değişince başka state'i senkronize et" ihtiyacı için useEffect+setState
 * yerine React'in önerdiği "render sırasında state ayarlama" kalıbını sağlar:
 *
 *   const changed = useDepsChanged([isOpen]);
 *   if (changed && isOpen) { setX(...); }
 *
 * Böylece fazladan bir "cascading render" oluşmaz ve react-hooks/set-state-in-effect
 * kuralı ihlal edilmez. setState çağrıları YALNIZCA `changed` koşulunun içinde yapılmalıdır.
 */
export function useDepsChanged(deps: readonly unknown[]): boolean {
  const [prev, setPrev] = useState<readonly unknown[] | null>(null);
  const changed =
    prev === null ||
    prev.length !== deps.length ||
    deps.some((d, i) => !Object.is(d, prev[i]));
  if (changed) setPrev(deps);
  return changed;
}
