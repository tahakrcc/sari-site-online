import { describe, expect, it } from 'vitest';
import { selectBrokerageScene } from './brokerageBackdrop';

describe('full-scene expression selection', () => {
  it('uses the expression when available', () => {
    expect(selectBrokerageScene(1, 2, 0, new Set())).toBe(2);
  });
  it('keeps the same seller when an expression is missing or fails', () => {
    expect(selectBrokerageScene(1, undefined, 0, new Set())).toBe(1);
    expect(selectBrokerageScene(1, 2, 0, new Set([2]))).toBe(1);
  });
  it('uses the safe background when both images fail or seller is unknown', () => {
    expect(selectBrokerageScene(1, 2, 0, new Set([1, 2]))).toBe(0);
    expect(selectBrokerageScene(undefined, undefined, 0, new Set())).toBe(0);
  });
  it('does not retain anger when the next state is neutral', () => {
    expect(selectBrokerageScene(1, undefined, 0, new Set([2]))).toBe(1);
  });
});
