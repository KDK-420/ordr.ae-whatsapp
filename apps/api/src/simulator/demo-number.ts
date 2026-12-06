/**
 * Demo customers have WhatsApp ids that no real phone can have. Their messages run through the
 * same ConversationService as real webhooks; only the last hop (sending to Meta) is skipped.
 * Kept in a file of its own so anything may ask "is this a demo number" without loading the simulator.
 */
export const DEMO_WA_PREFIX = "000";

export function isDemoWaId(waId: string): boolean {
  return waId.startsWith(DEMO_WA_PREFIX);
}
