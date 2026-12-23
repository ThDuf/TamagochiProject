import type { Link } from './save';

/**
 * What a device should do about the shared copy of the pet:
 * - same: nothing, both are equal
 * - push: share this device's copy
 * - pull: take the shared copy
 * - ask: these are two different pets that were both cared for; the owner must choose
 *
 * Time needs no sharing, as every copy ages alike; only care does. If two devices cared
 * for the pet while apart, the one that shared first wins, so an out-of-date device can
 * never undo what was done elsewhere.
 */
export type Step = 'same' | 'push' | 'pull' | 'ask';

export function reconcile(mine: Link, shared: Pick<Link, 'rev'> | null): Step {
  if (!shared) return 'push';
  if (shared.rev === mine.rev) return 'same';
  if (mine.seen.includes(shared.rev)) return 'push';
  return mine.seen.length > 0 || mine.fresh ? 'pull' : 'ask';
}
