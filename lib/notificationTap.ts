let lastTapAt = Number.NEGATIVE_INFINITY;
let lastResponseCheckAt = Number.NEGATIVE_INFINITY;

export function noteNotificationTap() {
  lastTapAt = performance.now();
}

export function notificationTappedSince(time: number) {
  return lastTapAt >= time - 1_000;
}

export function noteNotificationResponseChecked() {
  lastResponseCheckAt = performance.now();
}

export function notificationResponseCheckedSince(time: number) {
  return lastResponseCheckAt >= time;
}
