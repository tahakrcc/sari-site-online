export const CAR_PART_IDS = [
  'front_bumper', 'hood', 'roof', 'trunk', 'rear_bumper',
  'left_front_fender', 'right_front_fender', 'left_front_door', 'right_front_door',
  'left_rear_door', 'right_rear_door', 'left_rear_fender', 'right_rear_fender',
] as const;

export const VEHICLE_PART_CATALOGS = {
  motorcycle: [
    ['front_fairing', 'Ön grenaj'], ['fuel_tank', 'Yakıt deposu'], ['handlebar', 'Gidon'],
    ['front_fork', 'Ön maşa'], ['frame', 'Şasi'], ['engine', 'Motor'],
    ['exhaust', 'Egzoz'], ['rear_fairing', 'Arka grenaj'],
  ],
  atv: [
    ['front_guard', 'Ön koruma'], ['hood', 'Ön kaporta'], ['handlebar', 'Gidon'],
    ['frame', 'Şasi'], ['left_panel', 'Sol gövde paneli'], ['right_panel', 'Sağ gövde paneli'],
    ['suspension', 'Süspansiyon'], ['cargo_rack', 'Yük demiri'],
  ],
  utv: [
    ['front_guard', 'Ön koruma'], ['hood', 'Kaput'], ['roll_cage', 'Koruma kafesi'],
    ['frame', 'Şasi'], ['left_panel', 'Sol gövde paneli'], ['right_panel', 'Sağ gövde paneli'],
    ['suspension', 'Süspansiyon'], ['cargo_bed', 'Yük kasası'],
  ],
  airplane: [
    ['fuselage', 'Gövde'], ['left_wing', 'Sol kanat'], ['right_wing', 'Sağ kanat'],
    ['tail', 'Kuyruk'], ['engine', 'Motor'], ['cockpit', 'Kokpit'], ['avionics', 'Aviyonik sistemler'],
    ['landing_gear', 'İniş takımı'],
  ],
  helicopter: [
    ['fuselage', 'Gövde'], ['rotor', 'Ana rotor'], ['tail_rotor', 'Kuyruk rotoru'],
    ['tail', 'Kuyruk'], ['engine', 'Motor'], ['cockpit', 'Kokpit'], ['avionics', 'Aviyonik sistemler'],
    ['landing_gear', 'İniş takımı'],
  ],
  tractor: [
    ['hood', 'Kaput'], ['engine', 'Motor'], ['frame', 'Şasi'], ['steering', 'Direksiyon'],
    ['front_axle', 'Ön aks'], ['rear_axle', 'Arka aks'], ['hydraulics', 'Hidrolik sistem'], ['pto', 'Kuyruk mili'],
  ],
  marine: [
    ['hull', 'Gövde'], ['deck', 'Güverte'], ['transom', 'Ayna'], ['engine', 'Motor'],
    ['propeller', 'Pervane'], ['steering', 'Dümen sistemi'], ['electrical', 'Elektrik sistemi'],
    ['cabin', 'Kabin'],
  ],
} as const;

export const CAR_PART_LABELS: Record<(typeof CAR_PART_IDS)[number], string> = {
  front_bumper: 'Ön tampon', hood: 'Kaput', roof: 'Tavan', trunk: 'Bagaj kapağı', rear_bumper: 'Arka tampon',
  left_front_fender: 'Sol ön çamurluk', right_front_fender: 'Sağ ön çamurluk',
  left_front_door: 'Sol ön kapı', right_front_door: 'Sağ ön kapı',
  left_rear_door: 'Sol arka kapı', right_rear_door: 'Sağ arka kapı',
  left_rear_fender: 'Sol arka çamurluk', right_rear_fender: 'Sağ arka çamurluk',
};

export function usesCarConditionDiagram(category?: string) {
  return !category || !Object.prototype.hasOwnProperty.call(VEHICLE_PART_CATALOGS, category);
}

export function vehiclePartEntries(category?: string): ReadonlyArray<readonly [string, string]> {
  if (category && category in VEHICLE_PART_CATALOGS) {
    return VEHICLE_PART_CATALOGS[category as keyof typeof VEHICLE_PART_CATALOGS];
  }
  return CAR_PART_IDS.map((id) => [id, CAR_PART_LABELS[id]] as const);
}

export function vehiclePartIds(category?: string) {
  return vehiclePartEntries(category).map(([id]) => id);
}

export function vehiclePartLabel(partId: string, category?: string) {
  return vehiclePartEntries(category).find(([id]) => id === partId)?.[1] ?? partId.replaceAll('_', ' ');
}
