import { WebViewVehicleViewer } from '@/components/3d/WebViewVehicleViewer';
import { useModelUrl } from '@/hooks/useVehicleModel';

type Props = { brand: string; model: string; category: string; model3d: string };

export function ChestVehiclePreview({ model3d }: Props) {
  const glbUrl = useModelUrl(model3d);
  return <WebViewVehicleViewer glbUrl={glbUrl} backgroundColor="#EEEDE9" />;
}
