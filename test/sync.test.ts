import { describe, expect, it } from 'vitest';
import type { Link } from '../src/core/save';
import { reconcile } from '../src/core/sync';

const link = (over: Partial<Link> = {}): Link => ({ rev: 'mine', seen: [], fresh: false, ...over });

describe('reconcile', () => {
  it.each([
    ['shares when nothing is shared yet', link(), null, 'push'],
    ['does nothing when equal', link(), 'mine', 'same'],
    ['shares new care on top of the last shared copy', link({ seen: ['a', 'b'] }), 'b', 'push'],
    ['shares again if the last write never arrived', link({ seen: ['a', 'b'] }), 'a', 'push'],
    ['takes care given elsewhere', link({ rev: 'b', seen: ['a', 'b'] }), 'other', 'pull'],
    ['never overwrites care given elsewhere, even after its own', link({ seen: ['a', 'b'] }), 'other', 'pull'],
    ['replaces an egg nobody has cared for', link({ fresh: true }), 'other', 'pull'],
    ['asks when two cared-for pets meet for the first time', link(), 'other', 'ask'],
  ] as const)('%s', (_, mine, rev, step) => {
    expect(reconcile(mine, rev && { rev })).toBe(step);
  });
});
