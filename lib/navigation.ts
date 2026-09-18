import { useCallback, useEffect, useMemo, useRef } from 'react';
import { type Href, usePathname, useRouter } from 'expo-router';
import {
  claimNavigation,
  normalizeRoutePath,
  resolveNavigationTarget,
  settleNavigation,
} from './navigationPolicy';

export { isRouteActive } from './navigationPolicy';

/**
 * Uygulamadaki tüm programatik geçişler için tek güvenli kapı:
 * aynı ekranı yeniden eklemez, hızlı çift dokunmayı yutar ve daha önce
 * açılmış bir rotayı yeni kopya oluşturmak yerine yeniden kullanır.
 */
export function useSafeRouter() {
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(normalizeRoutePath(pathname));
  pathnameRef.current = normalizeRoutePath(pathname);

  useEffect(() => settleNavigation(pathname), [pathname]);

  const go = useCallback((href: Href) => {
    const target = resolveNavigationTarget(href);
    if (pathnameRef.current === target.pathname) {
      if (target.hasQueryParams) router.setParams(target.params as never);
      return;
    }
    if (!claimNavigation(target.pathname)) return;
    router.navigate(href);
  }, [router]);

  const replace = useCallback((href: Href) => {
    const target = resolveNavigationTarget(href);
    if (pathnameRef.current === target.pathname) {
      if (target.hasQueryParams) router.setParams(target.params as never);
      return;
    }
    if (!claimNavigation(target.pathname)) return;
    router.replace(href);
  }, [router]);

  const dismissTo = useCallback((href: Href) => {
    const target = resolveNavigationTarget(href);
    if (pathnameRef.current === target.pathname) return;
    if (!claimNavigation(target.pathname)) return;
    router.dismissTo(href);
  }, [router]);

  const dismiss = useCallback((count = 1) => {
    if (!claimNavigation('__dismiss__')) return;
    router.dismiss(count);
  }, [router]);

  const dismissAll = useCallback(() => {
    if (!claimNavigation('__dismiss_all__')) return;
    router.dismissAll();
  }, [router]);

  const back = useCallback(() => {
    if (!claimNavigation('__back__')) return;
    router.canGoBack() ? router.back() : router.replace('/');
  }, [router]);

  return useMemo(() => ({
    ...router,
    push: go,
    navigate: go,
    replace,
    dismiss,
    dismissAll,
    dismissTo,
    back,
  }), [back, dismiss, dismissAll, dismissTo, go, replace, router]);
}
