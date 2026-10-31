import { WebViewVehicleViewer } from '@/components/3d/WebViewVehicleViewer';
import { useModelUrl } from '@/hooks/useVehicleModel';

type Props = {
  brand: string;
  model: string;
  category: string;
  model3d: string;
  onReady: () => void;
  onError: () => void;
};

export function ChestRewardVehicle({ model3d, onReady, onError }: Props) {
  const glbUrl = useModelUrl(model3d);
  return <WebViewVehicleViewer glbUrl={glbUrl} backgroundColor="#EEEDE9"
    onLoadState={ready => { if (ready) onReady(); else onError(); }} />;
}
