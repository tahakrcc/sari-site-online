/** A brokerage right is consumed by a completed transfer, never by a search. */
export type BrokerageDirection = 'buy' | 'sell';

const istanbulCalendar = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function brokerageDay(now: number): string {
  if (!Number.isSafeInteger(now) || now < 0) throw new Error('BROKERAGE_INVALID_TIME');
  const parts = istanbulCalendar.formatToParts(new Date(now));
  const value = (type: 'year' | 'month' | 'day') => parts.find(part => part.type === type)?.value;
  const year = value('year'), month = value('month'), day = value('day');
  if (!year || !month || !day) throw new Error('BROKERAGE_INVALID_TIME');
  return `${year}-${month}-${day}`;
}

export function brokerageRemaining(limit: number, completed: number): number {
  if (!Number.isSafeInteger(limit) || limit < 0 || limit > 100
    || !Number.isSafeInteger(completed) || completed < 0) throw new Error('BROKERAGE_INVALID_DAILY_LIMIT');
  return Math.max(0, limit - completed);
}

export function brokerageCompletionAllowed(limit: number, completed: number, reservedAtStart: boolean): boolean {
  return brokerageRemaining(limit, completed) > 0 || reservedAtStart;
}
