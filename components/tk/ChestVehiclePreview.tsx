import { VehicleCanvas } from '@/components/3d/VehicleCanvas';

type Props = { brand: string; model: string; category: string; model3d: string };

export function ChestVehiclePreview({ brand, model, category, model3d }: Props) {
  return <VehicleCanvas brand={brand} model={model} category={category} model3dSlug={model3d}
    quality="low" controls={false} autoRotate backgroundColor="#EEEDE9" style={{ flex: 1 }} />;
}
