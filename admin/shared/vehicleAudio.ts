/** Original synthesized engine characters, not recordings of manufacturers. */
export const ENGINE_PROFILES = {
  compact: { label: 'Sakin benzinli', cylinders: 4, idle: 850, redline: 6200, tone: .24, rumble: .25 },
  diesel: { label: 'Dizel', cylinders: 4, idle: 750, redline: 4500, tone: .4, rumble: .65 },
  sport4: { label: 'Sportif dört silindir', cylinders: 4, idle: 1000, redline: 7800, tone: .55, rumble: .3 },
  v6: { label: 'V6 / sıralı altı', cylinders: 6, idle: 800, redline: 7000, tone: .35, rumble: .45 },
  v8: { label: 'V8', cylinders: 8, idle: 700, redline: 6800, tone: .55, rumble: .8 },
  v10: { label: 'V10', cylinders: 10, idle: 950, redline: 8500, tone: .65, rumble: .35 },
  v12: { label: 'V12', cylinders: 12, idle: 750, redline: 7600, tone: .45, rumble: .5 },
  electric: { label: 'Elektrikli', cylinders: 0, idle: 0, redline: 14000, tone: .12, rumble: 0 },
  motorcycle: { label: 'Motosiklet', cylinders: 2, idle: 1300, redline: 11000, tone: .6, rumble: .35 },
  heavy: { label: 'Ticari / ağır dizel', cylinders: 6, idle: 600, redline: 3500, tone: .45, rumble: .9 },
} as const;
export type EngineProfile = keyof typeof ENGINE_PROFILES;
export type VehicleAudio = { profile: EngineProfile; volume: number; modelSlug?: string; startupUrl?: string; idleUrl?: string; driveUrl?: string };
export type AudioVehicle = { model3d?: string; brand?: string; model?: string; category?: string; fuel?: string; defaultFuel?: string };
export function defaultEngineProfile(car: AudioVehicle): EngineProfile {
  const key = `${car.model3d ?? ''} ${car.brand ?? ''} ${car.model ?? ''}`.toLowerCase();
  if (car.category === 'electric' || /elektrik/i.test(car.fuel ?? car.defaultFuel ?? '') || /tesva|tesla|taykan|taycan|tugg|togg|atto|ex30|cybertruck/.test(key)) return 'electric';
  if (car.category === 'marine') return /yacht|azimo|lagun|oceanis|beneto/.test(key) ? 'heavy' : 'compact';
  if (car.category === 'atv') return 'motorcycle';
  if (car.category === 'utv') return 'diesel';
  if ((car.category === 'motorcycle' || /motosiklet/i.test(car.category ?? '')) || /vespo|vespa|harvin|harley|cbr|ninja|ninjo|panigale/.test(key)) return 'motorcycle';
  if (/aventador|maybo|maybach|s680|v12|chiron/.test(key)) return 'v12';
  if (/huraco|huracan|v10|r8/.test(key)) return 'v10';
  if (/corvet|corvette|mustang|charger|g63|sl63|rs7|ferroni|ferrari|continental/.test(key)) return 'v8';
  if (/supra|911|930|m4|gibli|ghibli|f-type|v6/.test(key)) return 'v6';
  if (car.category === 'commercial' || car.category === 'caravan' || /ticari|karavan|kamyon/i.test(car.category ?? '')) return 'heavy';
  if (/dizel|diesel/i.test(car.fuel ?? car.defaultFuel ?? '')) return 'diesel';
  if (/gti|type-r|rcz|sport4|wrx/.test(key)) return 'sport4';
  return 'compact';
}
export function resolvedAudio(car: AudioVehicle, saved?: Partial<VehicleAudio> | null): VehicleAudio {
  return { ...saved, profile: saved?.profile && saved.profile in ENGINE_PROFILES ? saved.profile : defaultEngineProfile(car),
    volume: Number.isFinite(saved?.volume) ? Math.max(0, Math.min(1, saved!.volume!)) : .65,
    modelSlug: car.model3d ?? saved?.modelSlug };
}
/** Stable, bounded timbre per model. The same car keeps its sound across sessions. */
export function modelAudioTimbre(slug = '') {
  let hash = 2166136261;
  for (const char of slug) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  return {
    pitch: .88 + (hash % 25) / 100 + (hash / 4294967296) * .001,
    harmonic: 1.7 + ((hash >>> 8) % 61) / 100,
    texture: .8 + ((hash >>> 16) % 41) / 100,
  };
}
export const ENGINE_START_SECONDS = 1.8;
/** Shared by the mobile WAV generator and browser startup player. */
export function synthesizeEngineStart(profile: EngineProfile, rate = 22050, modelSlug = ''): Float32Array {
  const p = ENGINE_PROFILES[profile], data = new Float32Array(Math.round(rate * ENGINE_START_SECONDS));
  const timbre = modelAudioTimbre(modelSlug);
  let phase = 0, seed = 1729;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 4294967296 * 2 - 1;
    const envelope = Math.min(1, t / .025) * Math.min(1, (ENGINE_START_SECONDS - t) / .22);
    if (!p.cylinders) {
      phase += (240 + 500 * Math.sin(Math.min(1, t / 1.6) * Math.PI / 2)) * timbre.pitch / rate;
      data[i] = envelope * (.16 * Math.sin(phase * Math.PI * 2) + .06 * Math.sin(phase * Math.PI * 4));
    } else {
      const ignition = Math.min(1, Math.max(0, (t - .18) / .2));
      const rev = Math.exp(-(((t - .72) / .35) ** 2));
      const rpm = p.idle * (1 + 1.8 * rev) * ignition + 180 * (1 - ignition);
      phase += rpm / 120 * p.cylinders * timbre.pitch / rate;
      const a = phase * Math.PI * 2;
      const exhaust = Math.sin(a) + p.tone * timbre.texture * Math.sin(a * timbre.harmonic) + .18 * Math.sin(a * 3) + p.rumble * .25 * Math.sin(a / 2);
      data[i] = envelope * (.3 * exhaust * (.3 + .7 * ignition) + noise * (.09 * (1 - ignition) + .025 * p.rumble));
    }
  }
  return data;
}
export type EngineState = { rpm: number; gear: number; shift: number; throttle: number };
export function engineStep(previous: EngineState, profile: EngineProfile, speed: number, throttle: number, dt: number): EngineState {
  const p = ENGINE_PROFILES[profile], gas = Math.max(0, Math.min(1, throttle)), velocity = Math.max(0, Math.abs(speed));
  const step = Math.max(0, Math.min(.1, dt));
  let gear = previous.gear || 1, shift = Math.max(0, previous.shift - step);
  const ratios = [0, 3.4, 2.2, 1.55, 1.18, .94, .76];
  let coupled = velocity * 44 * ratios[gear];
  if (p.cylinders && !shift) {
    if (coupled > p.redline * .84 && gear < 6) { gear++; shift = .2; }
    else if (coupled < p.redline * .27 && gear > 1) { gear--; shift = .17; }
  }
  coupled = velocity * 44 * ratios[gear];
  const target = p.cylinders ? Math.min(p.redline, Math.max(p.idle, coupled + gas * (velocity < 2 ? 1700 : 650))) : Math.min(p.redline, velocity * 230 + gas * 900);
  const rpm = previous.rpm + (target - previous.rpm) * (1 - Math.exp(-step * (gas > previous.throttle ? 6 : 9)));
  return { rpm, gear, shift, throttle: gas };
}
