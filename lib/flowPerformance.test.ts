import { beforeEach, describe, expect, it } from 'vitest';
import { flowPerformanceSnapshot, resetFlowPerformance, startFlowTiming } from './flowPerformance';

describe('flow performance measurements', () => {
  beforeEach(resetFlowPerformance);

  it('records completed, failed and cancelled flows once without storing identifiers', () => {
    const complete = startFlowTiming('district_transition');
    complete('success');
    complete('error');
    startFlowTiming('district_transition')('error');
    startFlowTiming('district_transition')('cancelled');
    const stat = flowPerformanceSnapshot().district_transition;
    expect(stat).toMatchObject({ started: 3, succeeded: 1, failed: 1, cancelled: 1 });
    expect(stat.p50Ms).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(flowPerformanceSnapshot())).not.toMatch(/ownerId|vehicleId|galleryName|adUnitId/);
  });

  it('ignores a timing completed after a session reset', () => {
    const stale = startFlowTiming('album_save');
    resetFlowPerformance();
    stale('success');
    expect(flowPerformanceSnapshot().album_save).toMatchObject({ started: 0, succeeded: 0 });
  });
});
