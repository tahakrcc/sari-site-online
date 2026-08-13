import { VehicleColor, VehicleFuel, VehicleTransmission } from '@/types/vehicle';

export type VehicleCatalogModel = {
  name: string;
  trims: string[];
  defaultFuel: VehicleFuel;
  defaultTransmission: VehicleTransmission;
  baseMarketValue: number;
};

export type VehicleCatalogBrand = {
  name: string;
  models: VehicleCatalogModel[];
};

export const vehicleCatalog: VehicleCatalogBrand[] = [
  {
    name: 'Auron',
    models: [
      { name: 'A5', trims: ['Comfort', 'Prime', 'Sport'], defaultFuel: 'Benzin', defaultTransmission: 'Otomatik', baseMarketValue: 2_250_000 },
      { name: 'Q2', trims: ['Comfort', 'Premium'], defaultFuel: 'Benzin', defaultTransmission: 'Otomatik', baseMarketValue: 1_650_000 },
    ],
  },
  {
    name: 'Velora',
    models: [
      { name: 'S5', trims: ['Touring', 'Executive'], defaultFuel: 'Hibrit', defaultTransmission: 'Otomatik', baseMarketValue: 2_280_000 },
      { name: 'S7', trims: ['Touring', 'Executive', 'Performance'], defaultFuel: 'Dizel', defaultTransmission: 'Otomatik', baseMarketValue: 2_050_000 },
    ],
  },
  {
    name: 'Nord',
    models: [
      { name: 'XR', trims: ['Trail', 'Summit'], defaultFuel: 'Hibrit', defaultTransmission: 'Otomatik', baseMarketValue: 3_100_000 },
      { name: 'N4', trims: ['Urban', 'Trail'], defaultFuel: 'Elektrik', defaultTransmission: 'Otomatik', baseMarketValue: 2_750_000 },
    ],
  },
  {
    name: 'Rivon',
    models: [
      { name: 'R3', trims: ['Dynamic', 'Sport'], defaultFuel: 'Benzin', defaultTransmission: 'Manuel', baseMarketValue: 1_350_000 },
      { name: 'R6', trims: ['Dynamic', 'Elite'], defaultFuel: 'Dizel', defaultTransmission: 'Otomatik', baseMarketValue: 2_100_000 },
    ],
  },
  {
    name: 'Eon',
    models: [
      { name: 'E6', trims: ['Standard Range', 'Long Range', 'Performance'], defaultFuel: 'Elektrik', defaultTransmission: 'Otomatik', baseMarketValue: 2_200_000 },
    ],
  },
  {
    name: 'Provan',
    models: [
      { name: 'C350', trims: ['Standart', 'Maxi', 'Jumbo'], defaultFuel: 'Dizel', defaultTransmission: 'Manuel', baseMarketValue: 1_250_000 },
    ],
  },
  {
    name: 'Ravena',
    models: [
      { name: 'R900', trims: ['Naked', 'Touring ABS', 'Sport'], defaultFuel: 'Benzin', defaultTransmission: 'Manuel', baseMarketValue: 750_000 },
    ],
  },
  {
    name: 'Maris',
    models: [
      { name: 'C41', trims: ['Hardtop', 'Flybridge'], defaultFuel: 'Dizel', defaultTransmission: 'Otomatik', baseMarketValue: 15_500_000 },
    ],
  },
  {
    name: 'Torq',
    models: [
      { name: 'X700', trims: ['Base', 'EPS 4x4', 'Pro'], defaultFuel: 'Benzin', defaultTransmission: 'Otomatik', baseMarketValue: 450_000 },
    ],
  },
  {
    name: 'Nomad',
    models: [
      { name: 'L680', trims: ['Standart', 'Premium', 'Offroad'], defaultFuel: 'Dizel', defaultTransmission: 'Otomatik', baseMarketValue: 4_100_000 },
    ],
  },
  {
    name: 'Vektor',
    models: [
      { name: 'U900', trims: ['Utility', 'Sport Pro'], defaultFuel: 'Benzin', defaultTransmission: 'Otomatik', baseMarketValue: 1_200_000 },
    ],
  },
];

export const vehicleColors: { value: VehicleColor; label: string }[] = [
  { value: 'graphite', label: 'Grafit Gri' },
  { value: 'blue', label: 'Gece Mavisi' },
  { value: 'red', label: 'Bordo Kırmızı' },
  { value: 'white', label: 'İnci Beyazı' },
  { value: 'green', label: 'Orman Yeşili' },
];
