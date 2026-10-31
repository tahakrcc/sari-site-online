const NAVIGATION_LOCK_MS = 700;

export type NavigationHref = string | {
  pathname: string;
  params?: Record<string, string | number | (string | number)[] | null | undefined>;
};

export type NavigationTarget = {
  pathname: string;
  params: Record<string, string | string[] | null>;
  hasQueryParams: boolean;
};

let pendingNavigation: { key: string; startedAt: number } | null = null;

export function normalizeRoutePath(path: string): string {
  const withoutQuery = path.split(/[?#]/, 1)[0] || '/';
  const withoutGroups = withoutQuery.replace(/\/(\([^/]+\))/g, '');
  const withLeadingSlash = withoutGroups.startsWith('/') ? withoutGroups : `/${withoutGroups}`;
  return withLeadingSlash.length > 1 ? withLeadingSlash.replace(/\/+$/, '') : '/';
}

export function resolveNavigationTarget(href: NavigationHref): NavigationTarget {
  if (typeof href === 'string') {
    const [rawPath, rawQuery = ''] = href.split('?');
    const params: Record<string, string | string[] | null> = {};
    const search = new URLSearchParams(rawQuery.split('#', 1)[0]);
    for (const key of new Set(search.keys())) {
      const values = search.getAll(key);
      params[key] = values.length > 1 ? values : values[0] ?? '';
    }
    return { pathname: normalizeRoutePath(rawPath), params, hasQueryParams: search.size > 0 };
  }

  const rawParams = href.params ?? {};
  const params: Record<string, string | string[] | null> = {};
  for (const [key, value] of Object.entries(rawParams)) {
    if (value === undefined) continue;
    params[key] = value === null ? null : Array.isArray(value) ? value.map(String) : String(value);
  }

  const consumed = new Set<string>();
  const expandedPath = href.pathname.replace(/\[([^./\]]+)\]/g, (segment, key: string) => {
    const value = params[key];
    if (value === undefined || value === null) return segment;
    consumed.add(key);
    return encodeURIComponent(Array.isArray(value) ? value.join('/') : value);
  });
  const queryParams = Object.fromEntries(Object.entries(params).filter(([key]) => !consumed.has(key)));
  return {
    pathname: normalizeRoutePath(expandedPath),
    params: queryParams,
    hasQueryParams: Object.keys(queryParams).length > 0,
  };
}

export function isRouteActive(pathname: string, href: NavigationHref): boolean {
  return normalizeRoutePath(pathname) === resolveNavigationTarget(href).pathname;
}

type NavigationStack = {
  index?: number;
  routes: readonly { name: string; params?: unknown; state?: NavigationStack }[];
};

/** Consecutive copies of the same screen should be left with one Back press. */
export function duplicateBackCount(state: NavigationStack | undefined): number {
  let current = state;
  while (current?.routes.length) {
    const index = Math.min(current.index ?? current.routes.length - 1, current.routes.length - 1);
    const active = current.routes[index];
    let previous = index - 1;
    while (previous >= 0 && current.routes[previous].name === active.name
      && JSON.stringify(current.routes[previous].params ?? null) === JSON.stringify(active.params ?? null)) previous--;
    if (previous < index - 1 && previous >= 0) return index - previous;
    current = active.state;
  }
  return 1;
}

export function claimNavigation(key: string, now = Date.now()): boolean {
  // Bir geçiş sürerken ikinci bir hedefe dokunmak da aynı ekranı tekrar açmak
  // kadar tehlikelidir: iki komut arka arkaya stack'e yazılabilir. Geçiş hedefe
  // ulaştığında kilit erken kalkar; ulaşmazsa kısa zaman aşımı kullanıcıyı
  // kilitli bırakmaz.
  if (pendingNavigation && now - pendingNavigation.startedAt < NAVIGATION_LOCK_MS) return false;
  pendingNavigation = { key, startedAt: now };
  return true;
}

export function settleNavigation(pathname: string): void {
  if (!pendingNavigation) return;
  const normalizedPath = normalizeRoutePath(pathname);
  if (pendingNavigation.key.startsWith('__') || pendingNavigation.key === normalizedPath) {
    pendingNavigation = null;
  }
}

export function resetNavigationGateForTests(): void {
  pendingNavigation = null;
}
