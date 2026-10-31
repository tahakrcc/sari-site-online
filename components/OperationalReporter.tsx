import Constants from 'expo-constants';
import { useConvexAuth, useConvexConnectionState, useMutation } from 'convex/react';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { useAuthToken } from '@convex-dev/auth/react';

import { api } from '@/convex/_generated/api';

import { createOperationalReporter, normalizeReportedError, type ErrorEnvelope } from '@/lib/operationalReporter';
import { usePlayerStore } from '@/store/player';

type ErrorUtilsLike = {
  getGlobalHandler?: () => (error: Error, isFatal?: boolean) => void;
  setGlobalHandler?: (handler: (error: Error, isFatal?: boolean) => void) => void;
};

export function OperationalReporter() {
  const report = useMutation(api.operationalEvents.report);

  const { isAuthenticated } = useConvexAuth();
  const authToken = useAuthToken();
  const connection = useConvexConnectionState();
  const playerId = usePlayerStore(state => state.player.id);
  const canSend = useRef(false);
  canSend.current = isAuthenticated && authToken !== null && connection.isWebSocketConnected && Boolean(playerId);

  useEffect(() => {
    const send = createOperationalReporter(event => report({
        ...event,
        platform: Platform.OS === 'ios' || Platform.OS === 'android' || Platform.OS === 'web' ? Platform.OS : 'unknown',
        appVersion: Constants.expoConfig?.version,
      }), () => canSend.current);
    const reporterGlobal = globalThis as typeof globalThis & { __APP_ERROR_REPORTER__?: (event: ErrorEnvelope) => void };
    const previousReporter = reporterGlobal.__APP_ERROR_REPORTER__;
    reporterGlobal.__APP_ERROR_REPORTER__ = send;

    const errorUtils = (globalThis as typeof globalThis & { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
    const previousNativeHandler = errorUtils?.getGlobalHandler?.();
    const nativeHandler = (error: Error, isFatal?: boolean) => {
      send({ context: 'global-js-handler', message: error.message, stack: error.stack, errorName: error.name, source: 'unhandled', severity: isFatal ? 'fatal' : 'error' });
      previousNativeHandler?.(error, isFatal);
    };
    errorUtils?.setGlobalHandler?.(nativeHandler);

    const onWebError = (event: ErrorEvent) => send({ context: 'window-error', message: event.message, stack: event.error instanceof Error ? event.error.stack : undefined, errorName: event.error instanceof Error ? event.error.name : undefined, source: 'unhandled' });
    const onWebRejection = (event: PromiseRejectionEvent) => {
      const error = normalizeReportedError(event.reason);
      send({ context: 'unhandled-rejection', message: error.message, stack: error.stack, errorName: error.name, source: 'rejection' });
    };
    const rejectionGlobal = globalThis as typeof globalThis & { onunhandledrejection?: (event: { reason?: unknown }) => void };
    const previousNativeRejection = rejectionGlobal.onunhandledrejection;
    const nativeRejection = (event: { reason?: unknown }) => {
      const error = normalizeReportedError(event.reason);
      send({ context: 'unhandled-rejection', message: error.message, stack: error.stack, errorName: error.name, source: 'rejection' });
      previousNativeRejection?.(event);
    };
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.addEventListener('error', onWebError);
      window.addEventListener('unhandledrejection', onWebRejection);
    } else {
      rejectionGlobal.onunhandledrejection = nativeRejection;
    }
    return () => {
      if (reporterGlobal.__APP_ERROR_REPORTER__ === send) reporterGlobal.__APP_ERROR_REPORTER__ = previousReporter;
      if (previousNativeHandler && errorUtils?.getGlobalHandler?.() === nativeHandler) errorUtils.setGlobalHandler?.(previousNativeHandler);
      if (Platform.OS !== 'web' && rejectionGlobal.onunhandledrejection === nativeRejection) rejectionGlobal.onunhandledrejection = previousNativeRejection;
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.removeEventListener('error', onWebError);
        window.removeEventListener('unhandledrejection', onWebRejection);
      }
    };
  }, [report]);

  return null;
}
