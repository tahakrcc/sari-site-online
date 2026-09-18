import { useEffect, useState } from 'react';

// Değeri yalnız `delayMs` boyunca değişmeden kaldıktan sonra günceller. Aramada
// her tuş için sunucuya sorgu gitmesini engeller (duraklamada tek sorgu).
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const handle = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(handle);
  }, [value, delayMs]);
  return debounced;
}
