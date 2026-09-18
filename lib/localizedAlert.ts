import { AlertButton, AlertOptions } from 'react-native';

import { sanitizeAlertMessage, sanitizeAlertTitle } from '@/lib/errorPresentation';

export type AppAlertRequest = {
  title: string;
  message?: string;
  buttons: AlertButton[];
  options?: AlertOptions;
};

type AppAlertListener = (request: AppAlertRequest) => void;
let appAlertListener: AppAlertListener | null = null;
const pendingAlerts: AppAlertRequest[] = [];
const recentAlerts = new Map<string, number>();
const DEDUPE_WINDOW_MS = 1_500;

export function subscribeToAppAlerts(listener: AppAlertListener) {
  appAlertListener = listener;
  pendingAlerts.splice(0).forEach(listener);
  return () => {
    if (appAlertListener === listener) appAlertListener = null;
  };
}

export const LocalizedAlert = {
  alert(title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) {
    const request: AppAlertRequest = {
      title: sanitizeAlertTitle(title),
      message: sanitizeAlertMessage(message),
      buttons: buttons?.length ? buttons : [{ text: 'Tamam' }],
      options,
    };
    const fingerprint = request.message || request.title;
    const now = Date.now();
    const lastShownAt = recentAlerts.get(fingerprint) ?? 0;
    if (now - lastShownAt < DEDUPE_WINDOW_MS) return;
    recentAlerts.set(fingerprint, now);
    if (recentAlerts.size > 50) {
      for (const [key, shownAt] of recentAlerts) {
        if (now - shownAt >= DEDUPE_WINDOW_MS) recentAlerts.delete(key);
      }
    }

    if (appAlertListener) appAlertListener(request);
    else pendingAlerts.push(request);
  },
};
