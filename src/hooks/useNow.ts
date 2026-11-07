import { useEffect, useState } from 'react';

/**
 * Render sırasında Date.now() çağırmadan "şimdi" değerini verir.
 * intervalMs aralığıyla güncellenir; böylece "x dk önce" gibi göreli
 * zaman metinleri de zamanla tazelenir.
 */
export function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);

  return now;
}
