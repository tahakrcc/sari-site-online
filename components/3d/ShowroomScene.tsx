import { useEffect } from 'react';

export type ShowroomSceneProps = {
  glbUrl: string;
  playing: boolean;
  departure?: boolean;
  reducedMotion: boolean;
  onDepartureComplete?: () => void;
  onReady: () => void;
  onError: () => void;
};

// Browser version uses the normal success screen; no native WebView in web bundles.
export function ShowroomScene({ onError }: ShowroomSceneProps) {
  useEffect(() => { onError(); }, [onError]);
  return null;
}
