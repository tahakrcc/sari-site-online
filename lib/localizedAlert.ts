import { Alert as NativeAlert, AlertButton, AlertOptions, Platform } from 'react-native';

import { translateRuntimeText } from '@/lib/localize';
import { getRuntimeLocale } from '@/lib/runtimeLocale';

export type AppAlertRequest = {
  title: string;
  message?: string;
  buttons: AlertButton[];
  options?: AlertOptions;
};

type AppAlertListener = (request: AppAlertRequest) => void;
let appAlertListener: AppAlertListener | null = null;
let pendingAlert: AppAlertRequest | null = null;

export function subscribeToAppAlerts(listener: AppAlertListener) {
  appAlertListener = listener;
  if (pendingAlert) {
    listener(pendingAlert);
    pendingAlert = null;
  }
  return () => {
    if (appAlertListener === listener) appAlertListener = null;
  };
}

export const LocalizedAlert = {
  alert(title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) {
    const locale = getRuntimeLocale();
    const request: AppAlertRequest = {
      title: translateRuntimeText(title, locale),
      message: message ? translateRuntimeText(message, locale) : message,
      buttons: (buttons?.length ? buttons : [{ text: 'Tamam' }]).map((button) => ({
        ...button,
        text: button.text ? translateRuntimeText(button.text, locale) : button.text,
      })),
      options,
    };
    if (Platform.OS === 'web') {
      if (appAlertListener) appAlertListener(request);
      else pendingAlert = request;
      return;
    }
    return NativeAlert.alert(request.title, request.message, request.buttons, request.options);
  },
};
