import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from './useIsFocused';

export function useScreenActive() {
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => listener.remove();
  }, []);
  return focused && foreground;
}
