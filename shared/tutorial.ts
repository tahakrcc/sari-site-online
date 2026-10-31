export const TUTORIAL_VERSION = 3;
export const TUTORIAL_CHOICE = {
  guided: 'onboarding.choice.guided',
  skipped: 'onboarding.choice.skipped',
} as const;
export const CORE_TUTORIAL_STEP_IDS = [
  'onboarding.welcome', 'onboarding.market', 'onboarding.sell', 'onboarding.price', 'onboarding.publish',
] as const;

export function tutorialStage(completed: ReadonlySet<string>, hasVehicle: boolean, inCreate: boolean, form: { vehicleId: string; photos: number }) {
  if (completed.has('onboarding.publish')) return 'done';
  if (!completed.has('onboarding.welcome')) return 'welcome';
  if (!hasVehicle) return completed.has('onboarding.market') ? 'waiting' : 'market';
  if (!completed.has('onboarding.sell') || !inCreate) return 'sell';
  if (!form.vehicleId) return 'vehicle';
  if (form.photos < 1) return 'photos';
  if (!completed.has('onboarding.price')) return 'price';
  return 'publish';
}
