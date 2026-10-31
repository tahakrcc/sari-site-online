import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ OS: 'ios', source: vi.fn() }));
vi.mock('react-native', () => ({ Platform: state, View: 'View', StyleSheet: { create: (value: unknown) => value } }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
vi.mock('@react-three/fiber/native', () => ({ Canvas: 'Canvas', useThree: vi.fn(), useFrame: vi.fn() }));
vi.mock('@react-three/drei/native', () => ({ OrbitControls: 'OrbitControls' }));
vi.mock('@/hooks/useIsFocused', () => ({ useIsFocused: () => true }));
vi.mock('./StudioEnvironment', () => ({ StudioEnvironment: 'StudioEnvironment' }));
vi.mock('./VehicleModel', () => ({ VehicleModel: 'VehicleModel' }));
vi.mock('./GalleryBuilding', () => ({ GalleryBuilding: 'GalleryBuilding' }));
vi.mock('@/data/catalog', () => ({ vehicleModelSlug: () => 'catalog-car', vehicleModelYaw: () => 0, GALLERY_CAR_HEADING: 0 }));
vi.mock('@/hooks/useVehicleModel', () => ({ useVehicleModelSource: state.source }));
import { VehicleCanvas } from './VehicleCanvas';

vi.stubGlobal('React', React);
afterEach(() => vi.clearAllMocks());

it.each(['android', 'ios', 'web'])('%s only requests a model when the canvas renders it', platform => {
  state.OS = platform;
  const render = (VehicleCanvas as unknown as { render: (props: object, ref: null) => unknown }).render;
  for (let i = 0; i < 1000; i++) render({ model3dSlug: `car-${i}` }, null);
  expect(state.source).toHaveBeenCalledTimes(1000);
  for (let i = 0; i < 1000; i++) {
    expect(state.source).toHaveBeenNthCalledWith(i + 1, platform === 'web' ? `car-${i}` : undefined);
  }
});
