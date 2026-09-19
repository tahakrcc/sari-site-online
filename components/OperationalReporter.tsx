import Constants from 'expo-constants';
import { useMutation } from 'convex/react';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { api } from '@/convex/_generated/api';

type ErrorEnvelope = {
  context: string;
  message: string;
  stack?: string;
  errorName?: string;
  source?: 'render' | 'unhandled' | 'rejection' | 'background';
};

type ErrorUtilsLike = {
  getGlobalHandler?: () => (error: Error, isFatal?: boolean) => void;
  setGlobalHandler?: (handler: (error: Error, isFatal?: boolean) => void) => void;
};

function shouldReport(event: ErrorEnvelope) {
  if (event.errorName === 'ConvexError') return false;
  return !/^(ConvexError|Validation error|ArgumentValidationError)/i.test(event.message.trim());
}

export function OperationalReporter() {
  const report = useMutation(api.operationalEvents.report);

  useEffect(() => {
    const send = (event: ErrorEnvelope) => {
      if (!shouldReport(event)) return;
      void report({
        source: event.source ?? 'background',
        severity: event.source === 'render' ? 'fatal' : 'error',
        context: event.context,
        message: event.message,
        errorName: event.errorName,
        stack: event.stack,
        platform: Platform.OS === 'ios' || Platform.OS === 'android' || Platform.OS === 'web' ? Platform.OS : 'unknown',
        appVersion: Constants.expoConfig?.version,
      }).catch(() => undefined);
    };
    (globalThis as typeof globalThis & { __APP_ERROR_REPORTER__?: (event: ErrorEnvelope) => void }).__APP_ERROR_REPORTER__ = send;

    const errorUtils = (globalThis as typeof globalThis & { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
    const previousNativeHandler = errorUtils?.getGlobalHandler?.();
    errorUtils?.setGlobalHandler?.((error, isFatal) => {
      send({ context: 'global-js-handler', message: error.message, stack: error.stack, errorName: error.name, source: 'unhandled' });
      previousNativeHandler?.(error, isFatal);
    });

    const onWebError = (event: ErrorEvent) => send({ context: 'window-error', message: event.message, stack: event.error instanceof Error ? event.error.stack : undefined, errorName: event.error instanceof Error ? event.error.name : undefined, source: 'unhandled' });
    const onWebRejection = (event: PromiseRejectionEvent) => {
      const error = event.reason instanceof Error ? event.reason : new Error(String(event.reason));
      send({ context: 'unhandled-rejection', message: error.message, stack: error.stack, errorName: error.name, source: 'rejection' });
    };
    const rejectionGlobal = globalThis as typeof globalThis & { onunhandledrejection?: (event: { reason?: unknown }) => void };
    const previousNativeRejection = rejectionGlobal.onunhandledrejection;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.addEventListener('error', onWebError);
      window.addEventListener('unhandledrejection', onWebRejection);
    } else {
      rejectionGlobal.onunhandledrejection = (event) => {
        const error = event.reason instanceof Error ? event.reason : new Error(String(event.reason));
        send({ context: 'unhandled-rejection', message: error.message, stack: error.stack, errorName: error.name, source: 'rejection' });
        previousNativeRejection?.(event);
      };
    }
    return () => {
      delete (globalThis as typeof globalThis & { __APP_ERROR_REPORTER__?: (event: ErrorEnvelope) => void }).__APP_ERROR_REPORTER__;
      if (previousNativeHandler) errorUtils?.setGlobalHandler?.(previousNativeHandler);
      if (Platform.OS !== 'web') rejectionGlobal.onunhandledrejection = previousNativeRejection;
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.removeEventListener('error', onWebError);
        window.removeEventListener('unhandledrejection', onWebRejection);
      }
    };
  }, [report]);

  return null;
}
