// Older deployments return only the three release switches. An omitted
// capability never grants access to a newer endpoint or request format.
export const serverCapabilities = [
  'gamePresence', 'offerCount', 'inboxCleanup', 'vehicleAudio', 'mysteryGarages',
  'chestOdds', 'chestBonuses', 'collectibleEditing', 'collectibleNews', 'extendedCatalog',
] as const;
type Capability = typeof serverCapabilities[number];

export function supports(state: unknown, capability: Capability) {
  return !!state && typeof state === 'object' && 'capabilities' in state
    && Array.isArray(state.capabilities) && state.capabilities.includes(capability);
}
