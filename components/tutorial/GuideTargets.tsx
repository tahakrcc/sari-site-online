import { createContext, type ComponentProps, ReactNode, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { LayoutRectangle, NativeScrollEvent, NativeSyntheticEvent, Platform, ScrollView, ScrollViewProps, useWindowDimensions, View, ViewProps } from 'react-native';
import { KeyboardSafeForm, type KeyboardSafeFormRef } from '@/components/ui/keyboard-safe-layout';

// Bir View'ın viewport'a göre gerçek konumunu ölçer. Web'de measureInWindow
// (React Native Web) bazı flex/scroll kaplarında hatalı (0,0'a yakın) sonuç
// döndürebildiği için doğrudan DOM getBoundingClientRect kullanılır.
function measureRect(node: View | null): Promise<GuideTargetRect | null> {
  return new Promise((resolve) => {
    if (!node) return resolve(null);
    if (Platform.OS === 'web') {
      const dom = node as unknown as { getBoundingClientRect?: () => DOMRect };
      const rect = dom.getBoundingClientRect?.();
      return resolve(rect && rect.width > 0 && rect.height > 0 ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null);
    }
    node.measureInWindow((x, y, width, height) => resolve(width > 0 && height > 0 ? { x, y, width, height } : null));
  });
}

export type GuideTargetRect = LayoutRectangle;
type MeasureTarget = () => Promise<GuideTargetRect | null>;
type RegisteredTarget = { measure: MeasureTarget; reveal?: () => Promise<void> };
type GuideTargetRegistry = {
  register: (id: string, target: RegisteredTarget) => () => void;
  measure: (id?: string) => Promise<GuideTargetRect | null>;
  revealAndMeasure: (id?: string) => Promise<GuideTargetRect | null>;
};

const GuideTargetContext = createContext<GuideTargetRegistry | null>(null);
const GuideScrollContext = createContext<((target: View) => Promise<void>) | null>(null);

export function GuideTargetProvider({ children }: { children: ReactNode }) {
  const targets = useRef(new Map<string, RegisteredTarget>());
  const register = useCallback((id: string, target: RegisteredTarget) => {
    targets.current.set(id, target);
    return () => { if (targets.current.get(id) === target) targets.current.delete(id); };
  }, []);
  const measure = useCallback(async (id?: string) => id ? (targets.current.get(id)?.measure() ?? null) : null, []);
  const revealAndMeasure = useCallback(async (id?: string) => {
    if (!id) return null;
    const target = targets.current.get(id);
    if (!target) return null;
    await target.reveal?.();
    return target.measure();
  }, []);
  const value = useMemo(() => ({ register, measure, revealAndMeasure }), [measure, register, revealAndMeasure]);
  return <GuideTargetContext.Provider value={value}>{children}</GuideTargetContext.Provider>;
}

export function GuideTarget({ id, children, ...props }: ViewProps & { id: string; children: ReactNode }) {
  const registry = useContext(GuideTargetContext);
  const revealInScroll = useContext(GuideScrollContext);
  const ref = useRef<View>(null);
  useEffect(() => registry?.register(id, {
    measure: () => new Promise((resolve) => {
      requestAnimationFrame(() => { void measureRect(ref.current).then(resolve); });
    }),
    reveal: revealInScroll && ref.current ? () => revealInScroll(ref.current!) : undefined,
  }), [id, registry, revealInScroll]);
  return <View ref={ref} collapsable={false} {...props}>{children}</View>;
}

export function GuideScrollView({ children, onScroll, scrollEventThrottle = 16, ...props }: ScrollViewProps) {
  const { height: windowHeight } = useWindowDimensions();
  const ref = useRef<ScrollView>(null);
  const containerRef = useRef<View>(null);
  const scrollY = useRef(0);
  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollY.current = event.nativeEvent.contentOffset.y;
    onScroll?.(event);
  }, [onScroll]);
  const reveal = useCallback(async (target: View) => {
    const targetRect = await measureRect(target);
    const scrollRect = await measureRect(containerRef.current);
    if (!targetRect || !scrollRect) return;
    const visibleTop = Math.max(scrollRect.y + 24, 72);
    const visibleBottom = Math.min(scrollRect.y + scrollRect.height - 24, windowHeight - 190);
    if (targetRect.y >= visibleTop && targetRect.y + targetRect.height <= visibleBottom) return;
    const nextY = Math.max(0, scrollY.current + targetRect.y - scrollRect.y - 80);
    ref.current?.scrollTo({ y: nextY, animated: true });
    await new Promise((resolve) => setTimeout(resolve, 360));
  }, [windowHeight]);
  return <GuideScrollContext.Provider value={reveal}><View ref={containerRef} collapsable={false} style={{ flex: 1 }}><ScrollView ref={ref} {...props} onScroll={handleScroll} scrollEventThrottle={scrollEventThrottle}>{children}</ScrollView></View></GuideScrollContext.Provider>;
}

export function GuideKeyboardSafeForm({
  children,
  onScroll,
  scrollEventThrottle = 16,
  ...props
}: ComponentProps<typeof KeyboardSafeForm>) {
  const { height: windowHeight } = useWindowDimensions();
  const ref = useRef<KeyboardSafeFormRef>(null);
  const containerRef = useRef<View>(null);
  const scrollY = useRef(0);
  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollY.current = event.nativeEvent.contentOffset.y;
    onScroll?.(event);
  }, [onScroll]);
  const reveal = useCallback(async (target: View) => {
    const targetRect = await measureRect(target);
    const scrollRect = await measureRect(containerRef.current);
    if (!targetRect || !scrollRect) return;
    const visibleTop = Math.max(scrollRect.y + 24, 72);
    const visibleBottom = Math.min(scrollRect.y + scrollRect.height - 24, windowHeight - 190);
    if (targetRect.y >= visibleTop && targetRect.y + targetRect.height <= visibleBottom) return;
    const nextY = Math.max(0, scrollY.current + targetRect.y - scrollRect.y - 80);
    ref.current?.scrollTo({ y: nextY, animated: true });
    await new Promise((resolve) => setTimeout(resolve, 360));
  }, [windowHeight]);

  return (
    <GuideScrollContext.Provider value={reveal}>
      <View ref={containerRef} collapsable={false} style={{ flex: 1 }}>
        <KeyboardSafeForm
          ref={ref}
          {...props}
          onScroll={handleScroll}
          scrollEventThrottle={scrollEventThrottle}
        >
          {children}
        </KeyboardSafeForm>
      </View>
    </GuideScrollContext.Provider>
  );
}

export function useGuideTargets() {
  const registry = useContext(GuideTargetContext);
  if (!registry) throw new Error('GuideTargetProvider bulunamadı.');
  return registry;
}
