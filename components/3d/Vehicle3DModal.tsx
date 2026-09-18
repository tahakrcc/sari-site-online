import { VehicleCanvas } from './VehicleCanvas';
import { Vehicle3DShell, Vehicle3DModalProps } from './Vehicle3DShell';
import { vehicleModelSlug } from '@/data/catalog';
import { useVehicleModelSource } from '@/hooks/useVehicleModel';

// WEB (varsayılan) sürüm: r3f (three.js) Canvas yolu. Native için Metro
// otomatik olarak Vehicle3DModal.native.tsx'i seçer; böylece three.js / @react-three
// mobil bundle'a HİÇ girmez. Kaynak yalnız modal açıkken çözülür.
export function Vehicle3DModal({ visible, onClose, brand, model, model3dSlug, condition }: Vehicle3DModalProps) {
  const slug = model3dSlug ?? vehicleModelSlug(brand, model);
  const source = useVehicleModelSource(visible ? slug : undefined);
  const unavailable = visible && slug === undefined;

  return (
    <Vehicle3DShell
      visible={visible}
      onClose={onClose}
      brand={brand}
      model={model}
      unavailable={unavailable}
      ready={!!source}
    >
      <VehicleCanvas brand={brand} model={model} model3dSlug={model3dSlug} condition={condition} autoRotate quality="high" />
    </Vehicle3DShell>
  );
}
