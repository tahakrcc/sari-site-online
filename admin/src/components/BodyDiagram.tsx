// Uygulamadaki BodyConditionSelector'ın web (HTML/SVG) sürümü. Araç şekli; her parçaya
// tıklayınca durum döner: Orijinal → Lokal Boyalı → Boyalı → Değişen. + Random butonu.

export type PartStatus = 'original' | 'local_paint' | 'painted' | 'replaced';
export type BodyMap = Record<string, PartStatus>;

export const BODY_PART_IDS = [
  'front_bumper', 'hood', 'roof', 'trunk', 'rear_bumper',
  'left_front_fender', 'right_front_fender', 'left_front_door', 'right_front_door',
  'left_rear_door', 'right_rear_door',
] as const;

const ORDER: PartStatus[] = ['original', 'local_paint', 'painted', 'replaced'];
export const STATUS_META: Record<PartStatus, { label: string; color: string }> = {
  original: { label: 'Orijinal', color: '#AEB4B9' },
  local_paint: { label: 'Lokal Boyalı', color: '#F39A45' },
  painted: { label: 'Boyalı', color: '#4385C4' },
  replaced: { label: 'Değişen', color: '#E95A43' },
};

export const emptyBodyMap = (): BodyMap =>
  Object.fromEntries(BODY_PART_IDS.map((id) => [id, 'original'])) as BodyMap;

export function randomBodyMap(): BodyMap {
  const map = emptyBodyMap();
  const n = Math.floor(Math.random() * 5); // 0-4 hasarlı/boyalı parça
  const ids = [...BODY_PART_IDS].sort(() => Math.random() - 0.5).slice(0, n);
  for (const id of ids) map[id] = ORDER[1 + Math.floor(Math.random() * 3)]; // local_paint/painted/replaced
  return map;
}

// Kaydetme için: durum haritasından paintedParts/replacedParts türet (lokal boya → boyalı).
export function toPaintedReplaced(map: BodyMap) {
  const paintedParts: string[] = [];
  const replacedParts: string[] = [];
  for (const [id, s] of Object.entries(map)) {
    if (s === 'replaced') replacedParts.push(id);
    else if (s === 'painted' || s === 'local_paint') paintedParts.push(id);
  }
  return { paintedParts, replacedParts };
}

// Parça SVG elemanları (uygulamadaki koordinatların aynısı).
const PART_PATHS: Record<string, { rect?: [number, number, number, number]; d?: string }> = {
  front_bumper: { rect: [108, 12, 84, 24] },
  hood: { d: 'M104 43 Q150 31 196 43 L188 112 Q150 95 112 112 Z' },
  roof: { d: 'M112 117 Q150 98 188 117 L184 260 Q150 277 116 260 Z' },
  trunk: { d: 'M116 266 Q150 282 184 266 L193 354 Q150 370 107 354 Z' },
  rear_bumper: { rect: [108, 365, 84, 24] },
  left_front_fender: { d: 'M68 55 Q91 42 105 47 L112 113 L78 101 Q68 88 68 55 Z' },
  right_front_fender: { d: 'M232 55 Q209 42 195 47 L188 113 L222 101 Q232 88 232 55 Z' },
  left_front_door: { d: 'M74 109 L111 119 L114 186 L72 175 Z' },
  right_front_door: { d: 'M226 109 L189 119 L186 186 L228 175 Z' },
  left_rear_door: { d: 'M72 181 L114 192 L115 257 L74 274 Z' },
  right_rear_door: { d: 'M228 181 L186 192 L185 257 L226 274 Z' },
};

export function BodyDiagram({ value, onChange, onRandom }: { value: BodyMap; onChange: (v: BodyMap) => void; onRandom: () => void }) {
  const cycle = (id: string) => {
    const next = ORDER[(ORDER.indexOf(value[id]) + 1) % ORDER.length];
    onChange({ ...value, [id]: next });
  };
  const count = (s: PartStatus) => Object.values(value).filter((x) => x === s).length;

  return (
    <div className="bodydiag">
      <div className="dmg-head">
        <div className="legend">
          {ORDER.map((s) => <span key={s} className="leg"><i style={{ background: STATUS_META[s].color }} /> {STATUS_META[s].label}</span>)}
        </div>
        <button type="button" className="btn" onClick={onRandom}>🎲 Random</button>
      </div>
      <p className="hint">Durumu değiştirmek için parçaya tıkla.</p>
      <div className="diagram">
        <svg viewBox="0 0 300 430" width="220" style={{ maxWidth: '100%' }}>
          {/* tekerlekler */}
          {[[54, 115], [246, 115], [54, 315], [246, 315]].map(([cx, cy]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={24} fill="#D9DDE0" stroke="#C8CDD1" strokeWidth={2} />
          ))}
          {/* tıklanabilir parçalar */}
          {BODY_PART_IDS.map((id) => {
            const p = PART_PATHS[id];
            const fill = STATUS_META[value[id]].color;
            const common = { fill, stroke: '#FFFFFF', strokeWidth: 3, style: { cursor: 'pointer' }, onClick: () => cycle(id) };
            return p.rect
              ? <rect key={id} x={p.rect[0]} y={p.rect[1]} width={p.rect[2]} height={p.rect[3]} rx={7} {...common} />
              : <path key={id} d={p.d} {...common} />;
          })}
          {/* dekoratif (cam/tavan/aynalar) */}
          <path d="M125 123 Q150 111 175 123 L173 176 L127 176 Z" fill="#E8ECEF" stroke="#FFFFFF" strokeWidth={2} />
          <rect x={128} y={184} width={44} height={66} rx={4} fill="#E3E7EA" stroke="#FFFFFF" strokeWidth={2} />
          <rect x={82} y={286} width={25} height={52} rx={4} fill="#CED3D7" />
          <rect x={193} y={286} width={25} height={52} rx={4} fill="#CED3D7" />
        </svg>
      </div>
      <div className="diag-summary">
        {ORDER.filter((s) => s !== 'original').map((s) => <span key={s}>{STATUS_META[s].label}: <strong>{count(s)}</strong></span>)}
      </div>
    </div>
  );
}
