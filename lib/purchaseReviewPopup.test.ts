import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const purchase = readFileSync('app/purchase/[id].tsx', 'utf8');

describe('purchase review popup wiring', () => {
  it('shows the modal only after purchase and celebration on the focused screen', () => {
    const success = purchase.slice(purchase.indexOf('if (transaction) {'));
    expect(success).toContain('<Modal');
    expect(success).toContain('visible={isFocused && showReviewPrompt && !showStamp && !purchasing}');
    expect(purchase).toContain('canBuyerReviewSeller(raw, player.id)');
    expect(purchase).toContain('transactionReviewed === false');
    expect(purchase).toContain('!raw.reviewPromptDismissedAt');
  });

  it('preserves postpone, Android back, and explicit review navigation', () => {
    expect(purchase).toContain('onRequestClose={() => void postponeReview()}');
    expect(purchase).toContain('await dismissReviewPrompt({ transactionId: raw.id });');
    expect(purchase).toContain('closedReviewId !== raw.id');
    expect(purchase).toContain('router.replace(`/review/${transaction.id}`)');
    expect(purchase).toContain('disabled={dismissingReview}');
  });

  it('removes temporary timing diagnostics without removing upload optimizations', () => {
    expect(existsSync('lib/performance.ts')).toBe(false);
    expect(existsSync('hooks/useLoadTiming.ts')).toBe(false);
    expect(readFileSync('app/settings.tsx', 'utf8')).not.toContain('Hız raporunu kopyala');
    const create = readFileSync('app/(tabs)/create.tsx', 'utf8');
    expect(create).toContain('uploadPipeline.preload');
    expect(create).toContain('registerMediaUpload({ token, storageId })');
    expect(create).not.toContain('timeOperation');
  });
});
