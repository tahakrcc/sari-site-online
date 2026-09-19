export const WHEEL_SPIN_DURATION_MS = 4_350;
export const WHEEL_SPIN_EASING = [0.12, 0.62, 0.18, 1] as const;
// Sunucu sonucu gelene kadarki doğrusal dönüş, ana ease-out animasyonunun
// başlangıç hızına yakın olmalı; aksi halde çark önce yavaş, sonra ani hızlanır.
export const WHEEL_PENDING_TURNS_PER_SECOND = 7;
// Küçük bir çıkış gecikmesini telafi ederken ilk hızlı tıkları aynı ana
// yığmayacak kadar düşük tut.
export const WHEEL_TICK_AUDIO_LEAD_MS = 8;

export function wheelPendingTargetDegrees(
  fromDegrees: number,
  durationMs = 60_000,
) {
  return fromDegrees + WHEEL_PENDING_TURNS_PER_SECOND * 360 * (durationMs / 1_000);
}

function cubicBezierCoordinate(t: number, firstControl: number, secondControl: number) {
  const inverse = 1 - t;
  return 3 * inverse * inverse * t * firstControl
    + 3 * inverse * t * t * secondControl
    + t * t * t;
}

// Reanimated'ın cubic-bezier eğrisinde belirli bir dönüş ilerlemesine karşılık
// gelen gerçek zaman ilerlemesini bulur.
function timeProgressForAnimationProgress(progress: number) {
  const [x1, y1, x2, y2] = WHEEL_SPIN_EASING;
  let low = 0;
  let high = 1;
  for (let iteration = 0; iteration < 24; iteration += 1) {
    const middle = (low + high) / 2;
    if (cubicBezierCoordinate(middle, y1, y2) < progress) low = middle;
    else high = middle;
  }
  return cubicBezierCoordinate((low + high) / 2, x1, x2);
}

export function wheelSegmentTickDelays(
  fromDegrees: number,
  toDegrees: number,
  segmentAngle: number,
  durationMs = WHEEL_SPIN_DURATION_MS,
  audioLeadMs = WHEEL_TICK_AUDIO_LEAD_MS,
) {
  if (!Number.isFinite(fromDegrees) || !Number.isFinite(toDegrees) || toDegrees <= fromDegrees) return [];
  if (!Number.isFinite(segmentAngle) || segmentAngle <= 0 || !Number.isFinite(durationMs) || durationMs <= 0) return [];

  const distance = toDegrees - fromDegrees;
  const firstBoundary = (Math.floor(fromDegrees / segmentAngle) + 1) * segmentAngle;
  const delays: number[] = [];
  for (let boundary = firstBoundary; boundary <= toDegrees; boundary += segmentAngle) {
    const animationProgress = (boundary - fromDegrees) / distance;
    const delay = timeProgressForAnimationProgress(animationProgress) * durationMs - Math.max(0, audioLeadMs);
    delays.push(Math.max(0, Math.round(delay)));
  }
  return delays;
}
