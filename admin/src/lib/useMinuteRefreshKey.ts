import { useEffect, useState } from 'react';

const MINUTE = 60_000;

// Admin panosunun 24 saatlik pencereleri (adminPanel.overview / operationalEvents.health)
// query içinde Date.now() ile hesaplanır — bu reaktif DEĞİLDİR. Bu anahtar dakikada bir
// değişir; useQuery argümanı olarak geçilince sorgu yeniden abone olur ve "son 24 saat"
// rakamları bayat kalmaz. Admin ekranı düşük eşzamanlılık olduğundan dakikalık yeniden
// abonelik (cache-miss) yükü önemsizdir.
export function useMinuteRefreshKey() {
  const [key, setKey] = useState(() => Math.floor(Date.now() / MINUTE));
  useEffect(() => {
    const timer = setInterval(() => setKey(Math.floor(Date.now() / MINUTE)), MINUTE);
    return () => clearInterval(timer);
  }, []);
  return key;
}
