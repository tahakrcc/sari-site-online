import { createContext, ReactNode, useContext, useEffect, useRef, useState } from 'react';

import { useDailyWheel } from '@/hooks/api';
import { DailyPrizeWheel } from '@/components/rewards/DailyPrizeWheel';

type DailyWheelModalContextValue = {
  openWheel: () => void;
};

const DailyWheelModalContext = createContext<DailyWheelModalContextValue | null>(null);

export function DailyWheelProvider({ children }: { children: ReactNode }) {
  const wheel = useDailyWheel();
  const [visible, setVisible] = useState(false);
  const autoOpened = useRef(false);

  useEffect(() => {
    if (!wheel?.canSpin || autoOpened.current) return;
    autoOpened.current = true;
    const timer = setTimeout(() => setVisible(true), 650);
    return () => clearTimeout(timer);
  }, [wheel?.canSpin]);

  return (
    <DailyWheelModalContext.Provider value={{ openWheel: () => setVisible(true) }}>
      {children}
      {wheel ? (
        <DailyPrizeWheel
          visible={visible}
          onClose={() => setVisible(false)}
          canSpin={wheel.canSpin}
          rewards={wheel.rewards}
          lastRewardIndex={wheel.lastRewardIndex}
          nextSpinAt={wheel.nextSpinAt}
        />
      ) : null}
    </DailyWheelModalContext.Provider>
  );
}

export function useDailyWheelModal() {
  const context = useContext(DailyWheelModalContext);
  if (!context) throw new Error('useDailyWheelModal must be used inside DailyWheelProvider');
  return context;
}
