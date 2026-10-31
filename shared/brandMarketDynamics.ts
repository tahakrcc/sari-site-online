const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

function stableHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function unit(seed: string) {
  return stableHash(seed) / 0xffff_ffff;
}

/**
 * Her marka ve oyun günü için sabit bir doğal piyasa hedefi üretir.
 * Haber şart değildir: çoğu gün %2,5-%4,5, hareketli günlerde %4,5-%7,
 * nadiren %7-%10 hareket mümkündür.
 */
export function ambientDailyTarget(brand: string, dayKey: string) {
  const bandRoll = unit(`${brand}:${dayKey}:band`);
  const magnitudeRoll = unit(`${brand}:${dayKey}:magnitude`);
  let low: number;
  let high: number;
  let band: 'calm' | 'normal' | 'active' | 'extreme';
  if (bandRoll < 0.15) {
    [low, high, band] = [0.005, 0.02, 'calm'];
  } else if (bandRoll < 0.70) {
    [low, high, band] = [0.025, 0.045, 'normal'];
  } else if (bandRoll < 0.95) {
    [low, high, band] = [0.045, 0.07, 'active'];
  } else {
    [low, high, band] = [0.07, 0.10, 'extreme'];
  }
  const marketDirection = unit(`${dayKey}:market-direction`) >= 0.5 ? 1 : -1;
  const followsMarket = unit(`${brand}:${dayKey}:market-correlation`) < 0.3;
  const brandDirection = unit(`${brand}:${dayKey}:direction`) >= 0.5 ? 1 : -1;
  const direction = followsMarket ? marketDirection : brandDirection;
  return { target: direction * (low + (high - low) * magnitudeRoll), band };
}

export function turkeyHourProgress(now: number) {
  const date = new Date(now + 3 * 60 * 60_000);
  const hour = date.getUTCHours();
  const minute = date.getUTCMinutes();
  // Günün ilk yarısında bütün endekslerin sıfıra yakın görünmesini engeller;
  // kapanışa yaklaştıkça eğri yavaşlar ve günlük hedefe kontrollü ulaşır.
  const linearProgress = clamp((hour + minute / 60 + 1) / 24, 1 / 24, 1);
  return Math.sqrt(linearProgress);
}

export function desiredDailyReturn(args: {
  brand: string;
  dayKey: string;
  now: number;
  marketSignal: number;
  newsReturn: number;
  intradayPulse: number;
}) {
  const ambient = ambientDailyTarget(args.brand, args.dayKey).target;
  // Gerçekleşen araç satışları güçlü olduğunda doğal günlük yönü çevirebilecek
  // kadar etkili, fakat nihai ±%10 sınırını aşamayacak kadar kontrollüdür.
  const activityAdjustment = clamp(args.marketSignal, -1, 1) * 0.10;
  const endOfDayTarget = clamp(ambient + activityAdjustment + args.newsReturn, -0.10, 0.10);
  const progress = turkeyHourProgress(args.now);
  const wave = args.intradayPulse * 0.004 * Math.sin(Math.PI * progress);
  return clamp(endOfDayTarget * progress + wave, -0.10, 0.10);
}

export function nextHourlyReturn(currentPrice: number, previousClose: number, desiredReturn: number, maxMove = 0.015) {
  const desiredPrice = previousClose * (1 + clamp(desiredReturn, -0.10, 0.10));
  return clamp(desiredPrice / Math.max(0.01, currentPrice) - 1, -maxMove, maxMove);
}

export function targetPricePercent(currentPrice: number, targetPrice: number) {
  if (!Number.isFinite(currentPrice) || currentPrice <= 0 || !Number.isFinite(targetPrice)) return null;
  return (targetPrice - currentPrice) / currentPrice * 100;
}
