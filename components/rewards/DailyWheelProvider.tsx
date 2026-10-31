import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as StoreReview from 'expo-store-review';
import { useQuery } from 'convex/react';
import { createContext, lazy, Suspense, ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { AppFeedbackModal } from '@/components/feedback/AppFeedbackModal';
import { api } from '@/convex/_generated/api';
import { useDailyWheel } from '@/hooks/api';
import {
  markAppFeedbackReminderDismissed,
  nextAppFeedbackReminderState,
  type AppFeedbackReminderState,
} from '@/lib/app-feedback-policy';
import {
  markStoreReviewAttempted,
  nextStoreReviewPromptState,
  type StoreReviewPromptState,
} from '@/lib/store-review-policy';
import { logBackgroundError } from '@/lib/errors';
import { CORE_TUTORIAL_STEP_IDS, TUTORIAL_CHOICE } from '@/shared/tutorial';
import { usePlayerStore } from '@/store/player';
const DailyPrizeWheel = lazy(() => import('@/components/rewards/DailyPrizeWheel').then((module) => ({ default: module.DailyPrizeWheel })));

const REVIEW_STATE_KEY_PREFIX = 'sari-araba-store-review-v1';
const FEEDBACK_STATE_KEY_PREFIX = 'sari-araba-app-feedback-v1';

type DailyWheelModalContextValue = {
  openWheel: () => void;
  openFeedback: () => void;
  feedbackSubmitted: boolean;
  openingSettled: boolean;
};

const DailyWheelModalContext = createContext<DailyWheelModalContextValue | null>(null);

export function DailyWheelProvider({ children }: { children: ReactNode }) {
  const wheel = useDailyWheel();
  const feedbackStatus = useQuery(api.appFeedback.status);
  const player = usePlayerStore((state) => state.player);
  const [visible, setVisible] = useState(false);
  const [feedbackVisible, setFeedbackVisible] = useState(false);
  const [feedbackSubmittedLocally, setFeedbackSubmittedLocally] = useState(false);
  const [feedbackReminderCandidate, setFeedbackReminderCandidate] = useState<AppFeedbackReminderState | null>(null);
  const [feedbackPreparationDone, setFeedbackPreparationDone] = useState(false);
  const [openingModalDone, setOpeningModalDone] = useState(false);
  const [reviewCandidate, setReviewCandidate] = useState<StoreReviewPromptState | null>(null);
  const autoOpened = useRef(false);
  const preparedPlayerId = useRef<string | undefined>(undefined);
  const preparedFeedbackPlayerId = useRef<string | undefined>(undefined);
  const feedbackAutoOpened = useRef(false);
  const reviewAttemptStarted = useRef(false);
  const appVersion = Constants.expoConfig?.version ?? 'unknown';
  const reviewStateKey = `${REVIEW_STATE_KEY_PREFIX}:${player.id}`;
  const feedbackStateKey = `${FEEDBACK_STATE_KEY_PREFIX}:${player.id}`;
  const completedTutorial = player.tutorialCompletedSteps ?? [];
  const tutorialSettled = completedTutorial.includes(TUTORIAL_CHOICE.skipped)
    || CORE_TUTORIAL_STEP_IDS.every((step) => completedTutorial.includes(step));
  const engaged = player.stats.purchaseCount + player.stats.saleCount > 0;
  const feedbackSubmitted = feedbackSubmittedLocally || Boolean(feedbackStatus?.submitted);

  useEffect(() => {
    if (!wheel || autoOpened.current) return;
    if (!wheel.canSpin) {
      const timer = setTimeout(() => { autoOpened.current = true; setOpeningModalDone(true); }, 1_200);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => { autoOpened.current = true; setVisible(true); }, 650);
    return () => clearTimeout(timer);
  }, [wheel]);

  useEffect(() => {
    if (!player.id || preparedPlayerId.current === player.id) return;
    preparedPlayerId.current = player.id;
    let cancelled = false;
    void (async () => {
      const raw = await AsyncStorage.getItem(reviewStateKey);
      let previous: StoreReviewPromptState | null = null;
      if (raw) {
        try { previous = JSON.parse(raw) as StoreReviewPromptState; } catch { /* eski/geçersiz kayıt */ }
      }
      const next = nextStoreReviewPromptState(previous, appVersion, engaged, tutorialSettled);
      await AsyncStorage.setItem(reviewStateKey, JSON.stringify(next.state));
      if (!cancelled && next.shouldAttempt) setReviewCandidate(next.state);
    })().catch((error) => logBackgroundError('store-review-prepare', error));
    return () => { cancelled = true; };
  }, [appVersion, engaged, player.id, reviewStateKey, tutorialSettled]);

  useEffect(() => {
    if (!player.id || feedbackStatus === undefined || preparedFeedbackPlayerId.current === player.id) return;
    preparedFeedbackPlayerId.current = player.id;
    let cancelled = false;
    void (async () => {
      const raw = await AsyncStorage.getItem(feedbackStateKey);
      let previous: AppFeedbackReminderState | null = null;
      if (raw) {
        try { previous = JSON.parse(raw) as AppFeedbackReminderState; } catch { /* eski/geçersiz kayıt */ }
      }
      const next = nextAppFeedbackReminderState(previous, feedbackSubmitted, engaged, tutorialSettled);
      await AsyncStorage.setItem(feedbackStateKey, JSON.stringify(next.state));
      if (!cancelled) {
        if (next.shouldShow) setFeedbackReminderCandidate(next.state);
        setFeedbackPreparationDone(true);
      }
    })().catch((error) => {
      if (!cancelled) setFeedbackPreparationDone(true);
      logBackgroundError('app-feedback-prepare', error);
    });
    return () => { cancelled = true; };
  }, [engaged, feedbackStateKey, feedbackStatus, feedbackSubmitted, player.id, tutorialSettled]);

  useEffect(() => {
    if (!feedbackReminderCandidate || !openingModalDone || visible || feedbackVisible || feedbackAutoOpened.current) return;
    const timer = setTimeout(() => {
      if (AppState.currentState !== 'active') return;
      feedbackAutoOpened.current = true;
      setFeedbackReminderCandidate(null);
      setFeedbackVisible(true);
    }, 1_200);
    return () => clearTimeout(timer);
  }, [feedbackReminderCandidate, feedbackVisible, openingModalDone, visible]);

  useEffect(() => {
    if (!reviewCandidate || !openingModalDone || visible || feedbackVisible || feedbackReminderCandidate || !feedbackPreparationDone || reviewAttemptStarted.current) return;
    const timer = setTimeout(() => {
      if (AppState.currentState !== 'active') return;
      reviewAttemptStarted.current = true;
      void (async () => {
        if (!(await StoreReview.isAvailableAsync())) return;
        const attempted = markStoreReviewAttempted(reviewCandidate, appVersion);
        await AsyncStorage.setItem(reviewStateKey, JSON.stringify(attempted));
        await StoreReview.requestReview();
      })().catch((error) => logBackgroundError('store-review-request', error));
    }, 1_000);
    return () => clearTimeout(timer);
  }, [appVersion, feedbackPreparationDone, feedbackReminderCandidate, feedbackVisible, openingModalDone, reviewCandidate, reviewStateKey, visible]);

  const closeWheel = () => {
    setVisible(false);
    setOpeningModalDone(true);
  };

  const closeFeedback = () => {
    setFeedbackVisible(false);
    if (feedbackSubmitted) return;
    void (async () => {
      const raw = await AsyncStorage.getItem(feedbackStateKey);
      let previous: AppFeedbackReminderState = { launches: 1 };
      if (raw) {
        try { previous = JSON.parse(raw) as AppFeedbackReminderState; } catch { /* eski/geçersiz kayıt */ }
      }
      await AsyncStorage.setItem(feedbackStateKey, JSON.stringify(markAppFeedbackReminderDismissed(previous)));
    })().catch((error) => logBackgroundError('app-feedback-dismiss', error));
  };

  return (
    <DailyWheelModalContext.Provider value={{
      openWheel: () => setVisible(true),
      openFeedback: () => setFeedbackVisible(true),
      feedbackSubmitted,
      openingSettled: openingModalDone && !visible && !feedbackVisible,
    }}>
      {children}
      {wheel && visible ? (
        <Suspense fallback={null}>
        <DailyPrizeWheel
          visible={visible}
          onClose={closeWheel}
          canSpin={wheel.canSpin}
          rewards={wheel.rewards}
          adRewards={wheel.adRewards}
          canAdSpin={wheel.canAdSpin}
          adRewardIndex={wheel.adRewardIndex}
          pendingAdNonce={wheel.pendingAdNonce}
          lastRewardIndex={wheel.lastRewardIndex}
          nextSpinAt={wheel.nextSpinAt}
        />
        </Suspense>
      ) : null}
      <AppFeedbackModal
        visible={feedbackVisible}
        submitted={feedbackSubmitted}
        onClose={closeFeedback}
        onSubmitted={() => {
          setFeedbackSubmittedLocally(true);
          setFeedbackReminderCandidate(null);
        }}
      />
    </DailyWheelModalContext.Provider>
  );
}

export function useDailyWheelModal() {
  const context = useContext(DailyWheelModalContext);
  if (!context) throw new Error('useDailyWheelModal must be used inside DailyWheelProvider');
  return context;
}
