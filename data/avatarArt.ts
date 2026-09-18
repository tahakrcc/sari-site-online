// Rol avatarlarının vektör (SVG) sanatı. Tek kaynak: hem uygulama (SvgXml ile
// components/ui/AvatarArt) hem tanıtım/önizleme aynı XML'i kullanır. viewBox 120×120;
// dış çerçeve/gem PlayerAvatar tarafından çizilir, burada yalnızca arka plan + karakter var.
const EYES =
  '<circle cx="52" cy="55" r="2.7" fill="#242A32"/><circle cx="68" cy="55" r="2.7" fill="#242A32"/>';
const FEMALE_EYES =
  '<path d="M47.5 54 Q52 50.5 56.5 54" stroke="#242A32" stroke-width="2" fill="none" stroke-linecap="round"/>' +
  '<path d="M63.5 54 Q68 50.5 72.5 54" stroke="#242A32" stroke-width="2" fill="none" stroke-linecap="round"/>' +
  '<circle cx="52" cy="54.5" r="2.3" fill="#242A32"/><circle cx="68" cy="54.5" r="2.3" fill="#242A32"/>';
const SMILE =
  '<path d="M54 64 Q60 67.5 66 64" stroke="#7A4B38" stroke-width="2.2" fill="none" stroke-linecap="round"/>';
const head = (skin: string) =>
  `<circle cx="40" cy="57" r="4" fill="${skin}"/><circle cx="80" cy="57" r="4" fill="${skin}"/>` +
  `<rect x="40" y="30" width="40" height="48" rx="19" fill="${skin}"/>`;
const shoulders = (shirt: string) =>
  `<path d="M14 120 Q14 92 44 87 L76 87 Q106 92 106 120 Z" fill="${shirt}"/>`;
const neck = (skin: string) => `<rect x="53" y="71" width="14" height="17" rx="6" fill="${skin}"/>`;
const collarV = (accent: string) => `<path d="M47 88 L60 98 L73 88 Z" fill="${accent}"/>`;
const bg = (accent: string) =>
  `<rect width="120" height="120" fill="#EAEDF0"/>` +
  `<path d="M0 88 L120 52 L120 88 L0 120 Z" fill="${accent}" opacity="0.13"/>`;

const wrap = (inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">${inner}</svg>`;

// ——— Sürücü: kısa saç + güneş gözlüğü (sürücü göstergesi) ———
const driver = wrap(
  bg('#FFD21C') +
    shoulders('#173F57') +
    collarV('#FFD21C') +
    neck('#D9A06F') +
    head('#D9A06F') +
    '<path d="M39 47 Q39 27 60 27 Q81 27 81 47 Q73 37 60 37 Q47 37 39 47 Z" fill="#2B211E"/>' +
    SMILE +
    '<g>' +
    '<rect x="44" y="50" width="13" height="9" rx="4" fill="#20242B"/>' +
    '<rect x="63" y="50" width="13" height="9" rx="4" fill="#20242B"/>' +
    '<path d="M57 53.5 L63 53.5" stroke="#20242B" stroke-width="2"/>' +
    '<path d="M44 52 L38 50.5" stroke="#20242B" stroke-width="2" stroke-linecap="round"/>' +
    '<path d="M76 52 L82 50.5" stroke="#20242B" stroke-width="2" stroke-linecap="round"/>' +
    '<rect x="46.5" y="52" width="4" height="2" rx="1" fill="#46505B"/>' +
    '</g>',
);

// ——— Yarışçı: yarış kaskı + vizör ———
const racer = wrap(
  '<rect width="120" height="120" fill="#EAEDF0"/>' +
    '<path d="M0 88 L120 52 L120 84 L0 116 Z" fill="#B72B32" opacity="0.09"/>' +
    '<path d="M16 120 Q16 92 46 88 L74 88 Q104 92 104 120 Z" fill="#8E1F27"/>' +
    '<path d="M46 88 L60 103 L74 88 Z" fill="#F4F4F4"/>' +
    '<rect x="55" y="96" width="10" height="24" rx="4" fill="#C62C34"/>' +
    '<path d="M27 63 Q27 23 60 23 Q93 23 93 63 L93 73 Q93 85 80 87 L40 87 Q27 85 27 73 Z" fill="#C62C34"/>' +
    '<path d="M60 23 Q93 23 93 63 L93 73 Q93 85 80 87 L63 87 Q79 68 75 41 Q71 27 60 23 Z" fill="#A82730" opacity="0.55"/>' +
    '<path d="M39 47 Q44 29 60 28 Q51 38 48 53 Z" fill="#E8565C" opacity="0.7"/>' +
    '<path d="M52 25 Q60 22.5 68 25 L65 43 Q60 40.5 55 43 Z" fill="#F4F4F4"/>' +
    '<path d="M32 58 Q32 50 42 49 L78 49 Q88 50 88 58 L88 66 Q88 74 78 74 L42 74 Q32 74 32 66 Z" fill="#1E222A"/>' +
    '<path d="M41 55 L59 52.5 L49 71 L38 67 Z" fill="#5AA6C4" opacity="0.55"/>' +
    '<rect x="44" y="55" width="5" height="15" rx="2.5" fill="#EAF6FF" opacity="0.5"/>' +
    '<rect x="32" y="74" width="56" height="3.5" rx="1.75" fill="#F4F4F4" opacity="0.85"/>' +
    '<rect x="50" y="80" width="20" height="4" rx="2" fill="#8E1F27"/>',
);

// ——— Usta: iş kepi + göğüste cıvata rozeti ———
const mechanic = wrap(
  bg('#E9B949') +
    shoulders('#285C48') +
    collarV('#E9B949') +
    neck('#8E583B') +
    head('#8E583B') +
    '<path d="M39 46 Q39 26 60 26 Q81 26 81 46 Z" fill="#2E6B54"/>' +
    '<path d="M39 46 L28 50 Q27 46 33 45 Z" fill="#24503B"/>' +
    '<rect x="39" y="43" width="42" height="3.6" fill="#E9B949"/>' +
    '<circle cx="60" cy="27.5" r="2" fill="#E9B949"/>' +
    EYES +
    SMILE +
    '<circle cx="60" cy="101" r="4.5" fill="#E9B949"/><rect x="58.4" y="99" width="3.2" height="12" rx="1.5" fill="#E9B949"/><circle cx="60" cy="101" r="1.7" fill="#285C48"/>',
);

// ——— Gezgin: geniş kenarlı kaşif şapkası + pusula rozeti ———
const navigator = wrap(
  bg('#8CD9FF') +
    shoulders('#365E7D') +
    collarV('#8CD9FF') +
    neck('#EDC09A') +
    head('#EDC09A') +
    EYES +
    SMILE +
    '<ellipse cx="60" cy="43" rx="35" ry="7.5" fill="#2E4A5B"/>' +
    '<path d="M44 43 Q44 24 60 24 Q76 24 76 43 Z" fill="#3C5F79"/>' +
    '<rect x="44" y="37.5" width="32" height="4.5" fill="#8CD9FF"/>' +
    '<g><circle cx="60" cy="105" r="6" fill="#EAF6FF"/><path d="M60 101 L62 106 L60 105 L58 106 Z" fill="#C0392B"/><path d="M60 109 L58 104 L60 105 L62 104 Z" fill="#365E7D"/></g>',
);

// ——— Galerici: yana taralı saç + takım elbise + kravat ———
const dealer = wrap(
  bg('#FFD21C') +
    shoulders('#232323') +
    '<path d="M48 88 L60 97 L72 88 L72 120 L48 120 Z" fill="#F4F4F4"/>' +
    '<path d="M46 87 L60 97 L53 111 Z" fill="#1A1A1A"/>' +
    '<path d="M74 87 L60 97 L67 111 Z" fill="#1A1A1A"/>' +
    '<path d="M57 97 L63 97 L61.5 114 L58.5 114 Z" fill="#FFD21C"/>' +
    '<path d="M57 97 L63 97 L60 101 Z" fill="#D9B21A"/>' +
    neck('#E2B184') +
    head('#E2B184') +
    '<path d="M39 47 Q39 26 60 26 Q81 26 81 47 Q79 34 63 34 Q57 41 52 34 Q45 34 39 47 Z" fill="#5B3828"/>' +
    EYES +
    SMILE,
);

// ——— Koleksiyoncu: düzgün saç + göğüste yıldız madalya + parıltı ———
const collector = wrap(
  bg('#D4B5FF') +
    '<path d="M95 28 l1.6 4.4 4.4 1.6 -4.4 1.6 -1.6 4.4 -1.6 -4.4 -4.4 -1.6 4.4 -1.6 z" fill="#B98BEA" opacity="0.6"/>' +
    shoulders('#49346B') +
    collarV('#D4B5FF') +
    neck('#C98761') +
    head('#C98761') +
    '<path d="M39 46 Q39 26 60 26 Q81 26 81 46 Q73 36 60 36 Q47 36 39 46 Z" fill="#6D4027"/>' +
    EYES +
    SMILE +
    '<g><circle cx="60" cy="105" r="7" fill="#D4B5FF"/><path d="M60 100 L61.6 103.6 L65.5 104 L62.4 106.4 L63.4 110.2 L60 108 L56.6 110.2 L57.6 106.4 L54.5 104 L58.4 103.6 Z" fill="#49346B"/></g>',
);

// Kadın karakterler erkek karşılıklarının rolünü ve renk dilini korur. Böylece
// aynı kilit/başarı iki görünüm için de anlamını kaybetmez.
const driverFemale = wrap(
  bg('#FFD21C') +
    shoulders('#173F57') + collarV('#FFD21C') + neck('#D9A06F') +
    '<path d="M35 52 Q35 24 60 24 Q85 24 85 52 L82 84 L70 76 L50 76 L38 84 Z" fill="#2B211E"/>' +
    head('#D9A06F') +
    '<path d="M39 48 Q39 27 60 27 Q81 27 81 48 Q72 36 61 36 Q50 43 39 48 Z" fill="#2B211E"/>' +
    '<path d="M39 49 Q35 62 40 75" stroke="#2B211E" stroke-width="6" fill="none" stroke-linecap="round"/>' +
    '<path d="M81 49 Q85 62 80 75" stroke="#2B211E" stroke-width="6" fill="none" stroke-linecap="round"/>' +
    SMILE +
    '<g><rect x="44" y="50" width="13" height="9" rx="4" fill="#20242B"/><rect x="63" y="50" width="13" height="9" rx="4" fill="#20242B"/><path d="M57 53.5 L63 53.5" stroke="#20242B" stroke-width="2"/><path d="M44 52 L38 50.5" stroke="#20242B" stroke-width="2" stroke-linecap="round"/><path d="M76 52 L82 50.5" stroke="#20242B" stroke-width="2" stroke-linecap="round"/><rect x="46.5" y="52" width="4" height="2" rx="1" fill="#46505B"/></g>',
);

const racerFemale = wrap(
  '<rect width="120" height="120" fill="#EAEDF0"/>' +
    '<path d="M0 88 L120 52 L120 84 L0 116 Z" fill="#B72B32" opacity="0.09"/>' +
    '<path d="M16 120 Q16 92 46 88 L74 88 Q104 92 104 120 Z" fill="#8E1F27"/>' +
    '<path d="M46 88 L60 103 L74 88 Z" fill="#F4F4F4"/><rect x="55" y="96" width="10" height="24" rx="4" fill="#C62C34"/>' +
    '<path d="M86 72 Q103 78 96 94 Q92 82 80 82 Z" fill="#161616"/><path d="M27 63 Q27 23 60 23 Q93 23 93 63 L93 73 Q93 85 80 87 L40 87 Q27 85 27 73 Z" fill="#C62C34"/>' +
    '<path d="M60 23 Q93 23 93 63 L93 73 Q93 85 80 87 L63 87 Q79 68 75 41 Q71 27 60 23 Z" fill="#A82730" opacity="0.55"/>' +
    '<path d="M39 47 Q44 29 60 28 Q51 38 48 53 Z" fill="#E8565C" opacity="0.7"/><path d="M52 25 Q60 22.5 68 25 L65 43 Q60 40.5 55 43 Z" fill="#F4F4F4"/>' +
    '<path d="M32 58 Q32 50 42 49 L78 49 Q88 50 88 58 L88 66 Q88 74 78 74 L42 74 Q32 74 32 66 Z" fill="#1E222A"/>' +
    '<path d="M41 55 L59 52.5 L49 71 L38 67 Z" fill="#5AA6C4" opacity="0.55"/><rect x="44" y="55" width="5" height="15" rx="2.5" fill="#EAF6FF" opacity="0.5"/>' +
    '<path d="M60 58 Q70 58 78 54" stroke="#EAF6FF" stroke-width="1.2" opacity="0.55"/><rect x="32" y="74" width="56" height="3.5" rx="1.75" fill="#F4F4F4" opacity="0.85"/><rect x="50" y="80" width="20" height="4" rx="2" fill="#8E1F27"/>',
);

const mechanicFemale = wrap(
  bg('#E9B949') + shoulders('#285C48') + collarV('#E9B949') + neck('#8E583B') +
    '<circle cx="78" cy="31" r="11" fill="#171717"/>' + head('#8E583B') +
    '<path d="M39 46 Q39 26 60 26 Q81 26 81 46 Z" fill="#2E6B54"/><path d="M39 46 L28 50 Q27 46 33 45 Z" fill="#24503B"/><rect x="39" y="43" width="42" height="3.6" fill="#E9B949"/><circle cx="60" cy="27.5" r="2" fill="#E9B949"/>' +
    '<path d="M41 44 Q39 58 42 74" stroke="#171717" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M79 44 Q82 58 78 74" stroke="#171717" stroke-width="5" fill="none" stroke-linecap="round"/>' +
    FEMALE_EYES + SMILE +
    '<circle cx="60" cy="101" r="4.5" fill="#E9B949"/><rect x="58.4" y="99" width="3.2" height="12" rx="1.5" fill="#E9B949"/><circle cx="60" cy="101" r="1.7" fill="#285C48"/>',
);

const navigatorFemale = wrap(
  bg('#8CD9FF') + shoulders('#365E7D') + collarV('#8CD9FF') + neck('#EDC09A') +
    '<path d="M35 50 Q34 25 60 24 Q86 25 85 50 L82 87 L69 76 L51 76 L38 87 Z" fill="#B36A2E"/>' +
    head('#EDC09A') + FEMALE_EYES + SMILE +
    '<path d="M39 48 Q42 31 60 29 Q78 31 81 48 Q72 36 60 37 Q48 36 39 48 Z" fill="#B36A2E"/>' +
    '<ellipse cx="60" cy="43" rx="35" ry="7.5" fill="#2E4A5B"/><path d="M44 43 Q44 24 60 24 Q76 24 76 43 Z" fill="#3C5F79"/><rect x="44" y="37.5" width="32" height="4.5" fill="#8CD9FF"/>' +
    '<g><circle cx="60" cy="105" r="6" fill="#EAF6FF"/><path d="M60 101 L62 106 L60 105 L58 106 Z" fill="#C0392B"/><path d="M60 109 L58 104 L60 105 L62 104 Z" fill="#365E7D"/></g>',
);

const dealerFemale = wrap(
  bg('#FFD21C') + shoulders('#232323') +
    '<path d="M48 88 L60 97 L72 88 L72 120 L48 120 Z" fill="#F4F4F4"/><path d="M46 87 L60 97 L53 111 Z" fill="#1A1A1A"/><path d="M74 87 L60 97 L67 111 Z" fill="#1A1A1A"/><path d="M57 97 L63 97 L61.5 114 L58.5 114 Z" fill="#FFD21C"/><path d="M57 97 L63 97 L60 101 Z" fill="#D9B21A"/>' +
    neck('#E2B184') + '<path d="M35 52 Q35 25 60 25 Q85 25 85 52 L81 82 L72 72 L48 72 L39 82 Z" fill="#5B3828"/>' + head('#E2B184') +
    '<path d="M39 48 Q39 26 60 26 Q81 26 81 48 Q72 32 62 34 Q54 43 39 48 Z" fill="#5B3828"/><path d="M40 45 L39 72" stroke="#5B3828" stroke-width="6" stroke-linecap="round"/><path d="M80 45 L81 72" stroke="#5B3828" stroke-width="6" stroke-linecap="round"/>' + FEMALE_EYES + SMILE,
);

const collectorFemale = wrap(
  bg('#D4B5FF') +
    '<path d="M95 28 l1.6 4.4 4.4 1.6 -4.4 1.6 -1.6 4.4 -1.6 -4.4 -4.4 -1.6 4.4 -1.6 z" fill="#B98BEA" opacity="0.6"/>' +
    shoulders('#49346B') + collarV('#D4B5FF') + neck('#C98761') +
    '<path d="M34 53 Q34 24 60 24 Q86 24 86 53 L82 88 L70 76 L50 76 L38 88 Z" fill="#6D4027"/>' + head('#C98761') +
    '<path d="M39 48 Q39 25 60 25 Q81 25 81 48 Q71 35 60 36 Q49 35 39 48 Z" fill="#6D4027"/><path d="M40 47 Q34 61 39 79" stroke="#6D4027" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M80 47 Q86 61 81 79" stroke="#6D4027" stroke-width="7" fill="none" stroke-linecap="round"/>' +
    FEMALE_EYES + SMILE +
    '<g><circle cx="60" cy="105" r="7" fill="#D4B5FF"/><path d="M60 100 L61.6 103.6 L65.5 104 L62.4 106.4 L63.4 110.2 L60 108 L56.6 110.2 L57.6 106.4 L54.5 104 L58.4 103.6 Z" fill="#49346B"/></g>',
);

// ——— Yönetici: altın taç + altın çerçeveli güneş gözlüğü + yıldız rozeti +
// ışıltılı koyu-altın arka plan. Diğerlerinden belirgin şekilde ayrışsın. ———
const admin = wrap(
  '<defs>' +
    '<radialGradient id="a_glow" cx="50%" cy="40%" r="70%">' +
      '<stop offset="0%" stop-color="#4A3A12"/>' +
      '<stop offset="55%" stop-color="#1B1626"/>' +
      '<stop offset="100%" stop-color="#0A0812"/>' +
    '</radialGradient>' +
    '<linearGradient id="a_gold" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#FFE879"/>' +
      '<stop offset="100%" stop-color="#E0A400"/>' +
    '</linearGradient>' +
  '</defs>' +
  '<rect width="120" height="120" fill="url(#a_glow)"/>' +
  '<g opacity="0.16" fill="#FFD21C">' +
    '<path d="M60 56 L14 4 L32 2 Z"/><path d="M60 56 L106 4 L88 2 Z"/>' +
    '<path d="M60 56 L4 38 L2 56 Z"/><path d="M60 56 L116 38 L118 56 Z"/>' +
  '</g>' +
  shoulders('#0F172A') +
  '<path d="M47 88 L60 99 L73 88 Z" fill="#EF4444"/>' +
  '<path d="M57 99 L60 112 L63 99 Z" fill="#B91C1C"/>' +
  neck('#F4D2BA') +
  head('#F4D2BA') +
  '<path d="M39 46 Q39 27 60 27 Q81 27 81 46 Q73 37 60 37 Q47 37 39 46 Z" fill="#1A1A1A"/>' +
  SMILE +
  '<g>' +
    '<rect x="44" y="50" width="13" height="9" rx="4" fill="#15181E"/>' +
    '<rect x="63" y="50" width="13" height="9" rx="4" fill="#15181E"/>' +
    '<path d="M57 53.5 L63 53.5" stroke="url(#a_gold)" stroke-width="2"/>' +
    '<path d="M44 52 L38 50.5" stroke="url(#a_gold)" stroke-width="2" stroke-linecap="round"/>' +
    '<path d="M76 52 L82 50.5" stroke="url(#a_gold)" stroke-width="2" stroke-linecap="round"/>' +
  '</g>' +
  '<g>' +
    '<path d="M40 31 L40 16 L50 24 L60 11 L70 24 L80 16 L80 31 Z" fill="url(#a_gold)" stroke="#B8860B" stroke-width="1.4" stroke-linejoin="round"/>' +
    '<rect x="39" y="30" width="42" height="6" rx="2" fill="url(#a_gold)" stroke="#B8860B" stroke-width="1"/>' +
    '<circle cx="60" cy="13" r="2.7" fill="#EF4444"/>' +
    '<circle cx="40.5" cy="17" r="2" fill="#38BDF8"/>' +
    '<circle cx="79.5" cy="17" r="2" fill="#38BDF8"/>' +
    '<circle cx="50" cy="33" r="1.5" fill="#B91C1C"/><circle cx="60" cy="33" r="1.5" fill="#B91C1C"/><circle cx="70" cy="33" r="1.5" fill="#B91C1C"/>' +
  '</g>' +
  '<g>' +
    '<circle cx="46" cy="98" r="5.5" fill="url(#a_gold)" stroke="#B8860B" stroke-width="1.1"/>' +
    '<path d="M46 94.6 L47.1 97 L49.6 97.3 L47.6 99 L48.2 101.5 L46 100.1 L43.8 101.5 L44.4 99 L42.4 97.3 L44.9 97 Z" fill="#7A1015"/>' +
  '</g>',
);

const ART: Record<string, string> = {
  driver,
  driver_female: driverFemale,
  racer,
  racer_female: racerFemale,
  mechanic,
  mechanic_female: mechanicFemale,
  navigator,
  navigator_female: navigatorFemale,
  dealer,
  dealer_female: dealerFemale,
  collector,
  collector_female: collectorFemale,
  admin,
};

// İstenen stilin SVG XML'i (bilinmeyen/eski stiller Sürücü'ye düşer).
export function avatarArtXml(style?: string): string {
  return (style && ART[style]) || ART.driver;
}
