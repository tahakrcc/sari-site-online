import { VehicleCanvas } from '@/components/3d/VehicleCanvas';

type Props = {
  brand: string;
  model: string;
  category: string;
  model3d: string;
  onReady: () => void;
  onError: () => void;
};

export function ChestRewardVehicle({ brand, model, category, model3d, onReady, onError }: Props) {
  return <VehicleCanvas brand={brand} model={model} category={category} model3dSlug={model3d}
    quality="medium" controls autoRotate backgroundColor="#EEEDE9" style={{ flex: 1 }}
    onReady={onReady} onError={onError} />;
}
