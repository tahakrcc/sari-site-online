import { WebViewVehicleViewer } from './WebViewVehicleViewer';
import { Vehicle3DShell, Vehicle3DModalProps } from './Vehicle3DShell';
import { vehicleModelSlug } from '@/data/catalog';
import { useModelUrl } from '@/hooks/useVehicleModel';

// NATIVE: yalnızca WebView + model-viewer yolu. three.js / @react-three bu bundle'a
// hiç girmez (web görüntüleyici Vehicle3DModal.web.tsx'te). Model URL'si ve
// görüntüleyici yalnız modal açıkken hazırlanır.
export function Vehicle3DModal({ visible, onClose, brand, model, model3dSlug }: Vehicle3DModalProps) {
  const slug = model3dSlug ?? vehicleModelSlug(brand, model);
  const remoteUrl = useModelUrl(visible ? slug : undefined);
  const unavailable = visible && slug === undefined;

  return (
    <Vehicle3DShell
      visible={visible}
      onClose={onClose}
      brand={brand}
      model={model}
      unavailable={unavailable}
      ready={!!remoteUrl}
    >
      <WebViewVehicleViewer glbUrl={remoteUrl} />
    </Vehicle3DShell>
  );
}
