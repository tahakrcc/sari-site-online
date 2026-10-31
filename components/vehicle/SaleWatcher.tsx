import { RecentAcknowledgements } from '@/lib/recentAcknowledgements';
import { AppModal as Modal } from '@/components/ui/AppModal';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { usePathname } from 'expo-router';
import type { FunctionReturnType } from 'convex/server';
import { usePlayerStore } from '@/store/player';
import { useSettings } from '@/store/settings';
import { useDailyWheelModal } from '@/components/rewards/DailyWheelProvider';
import { TUTORIAL_CHOICE, TUTORIAL_VERSION } from '@/shared/tutorial';
import { SaleShowroom } from './SaleShowroom';

// Global receipt queue; critical transaction/studio routes are never interrupted.
export function SaleWatcher() {
  const pathname = usePathname();
  const enabled = ['/', '/messages', '/profile', '/listings', '/wanted', '/inventory', '/my-listings', '/gallery/deals'].includes(pathname)
    || pathname.startsWith('/offer/') || pathname.startsWith('/gallery/deal/') || pathname.startsWith('/listing/');
  const player = usePlayerStore((state) => state.player);
  return <PlayerSales key={player.id} enabled={enabled} />;
}
function PlayerSales({ enabled }: { enabled: boolean }) {
  const player = usePlayerStore((state) => state.player);
  const settings = useSettings();
  const { openingSettled } = useDailyWheelModal();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const steps = player.tutorialCompletedSteps ?? [];
  const tutorialBusy = player.tutorialVersion === TUTORIAL_VERSION && !steps.includes(TUTORIAL_CHOICE.skipped) && !steps.includes('onboarding.publish');
  const eligible = enabled && foreground && openingSettled && settings.ready && !tutorialBusy;
  const pending = useQuery(api.saleCelebrations.pendingTransactions, eligible ? {} : 'skip');
  const markViewed = useMutation(api.saleCelebrations.acknowledgeTransactions);
  const [batch, setBatch] = useState<{ items: FunctionReturnType<typeof api.saleCelebrations.pendingTransactions>['items']; hasMore: boolean }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const acknowledged = useRef(new RecentAcknowledgements());
  const submitting = useRef(false);
  useEffect(() => {
    // Hidden Activity effects resume after the active event has already fired.
    setForeground(AppState.currentState === 'active' || AppState.currentState == null);
    const sub = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!eligible || batch || !pending) return;
    acknowledged.current.reconcile(pending.items.map(row => row._id));
    if (!pending.items.length) return;
    const items = pending.items.filter((row) => !acknowledged.current.has(row._id));
    if (!items.length) return;
    const timer = setTimeout(() => setBatch({ items, hasMore: pending.hasMore }), 300);
    return () => clearTimeout(timer);
  }, [eligible, batch, pending]);
  const dismiss = async () => {
    if (!batch || submitting.current) return;
    submitting.current = true; setBusy(true); setError('');
    try {
      await markViewed({ ids: batch.items.map((row) => row._id) });
      batch.items.forEach((row) => acknowledged.current.add(row._id));
      setBatch(undefined);
    } catch { setError('Görüldü bilgisi kaydedilemedi. Bağlantını kontrol edip tekrar dene.'); }
    finally { submitting.current = false; setBusy(false); }
  };
  if (!batch || !eligible) return null;
  return <Modal systemBarStyle="light" visible animationType="fade" onRequestClose={() => void dismiss()}>
    <SaleShowroom items={batch.items} hasMore={batch.hasMore} animate={settings.celebration} busy={busy} error={error} onDone={() => void dismiss()} />
  </Modal>;
}
