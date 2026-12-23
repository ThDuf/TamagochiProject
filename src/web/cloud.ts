// Shares the pet between one person's devices, when the page runs inside Claude.
// The copy is private to that person, in the page's own database.
import type { Link, Save } from '../core/save';
import { reconcile } from '../core/sync';

interface Snapshot {
  exists: boolean;
  data(): Record<string, unknown> | undefined;
  metadata: { fromCache: boolean; hasPendingWrites: boolean };
}
interface Doc {
  get(): Promise<Snapshot>;
  set(data: Record<string, unknown>): Promise<void>;
  onSnapshot(next: (snap: Snapshot) => void, error: (e: { code: string }) => void): () => void;
}
interface Claude {
  use(name: 'db'): Promise<{ doc(path: string): Doc } | null>;
  use(name: 'user'): Promise<{ id(): Promise<string | null> } | null>;
}

const claude = (globalThis as { claude?: Claude }).claude;
export const insideClaude = typeof claude?.use === 'function';

const RETRY = 15_000;
const SLOW = 10_000;
const MAX_SEEN = 5;

const SHARED = 'Your pet is the same on all your devices.';
const LOCAL = 'Your pet is saved on this device only for now.';
const OUTDATED = 'Your pet was saved by a newer version of this page. Reload to update.';

export interface Host {
  /** This device's copy. */
  get(): { text: string; link: Link };
  setSeen(seen: string[]): void;
  /** Replaces this device's copy. */
  adopt(other: Save): void;
  read(text: string): Save | null;
  /** Asks which of two pets to keep; null if the owner did not say. */
  choose(other: Save): Promise<'mine' | 'theirs' | null>;
  status(text: string): void;
}

export function shareWithDevices(host: Host): { changed(): void } {
  let doc: Doc | null = null;
  /** The shared copy: undefined until known, null if there is none. */
  let shared: Save | null | undefined;
  let busy = false;
  /** A snapshot came in during a write, so the order of the two is unknown. */
  let crossed = false;
  /** Sharing is off until the page is reloaded. */
  let stopped = false;

  function received(snap: Snapshot): void {
    // Only what the server confirmed counts.
    if (snap.metadata.fromCache || snap.metadata.hasPendingWrites || stopped) return;
    if (!snap.exists) shared = null;
    else {
      const text = snap.data()?.save;
      const save = typeof text === 'string' ? host.read(text) : null;
      if (!save) {
        // Never overwrite something this version cannot read.
        stopped = true;
        host.status(OUTDATED);
        return;
      }
      shared = save;
    }
    if (busy) crossed = true;
    else void settle();
  }

  async function settle(): Promise<void> {
    if (busy || stopped || shared === undefined) return;
    const { link } = host.get();
    switch (reconcile(link, shared && shared.link)) {
      case 'same':
        if (link.seen.at(-1) !== link.rev) host.setSeen([...link.seen, link.rev].slice(-MAX_SEEN));
        host.status(SHARED);
        return;
      case 'pull':
        host.adopt(shared!);
        host.status(SHARED);
        return;
      case 'push':
        return push();
      case 'ask': {
        busy = true;
        const answer = await host.choose(shared!);
        busy = crossed = false;
        if (answer === null) {
          stopped = true;
          host.status(LOCAL);
        } else if (answer === 'theirs') {
          host.adopt(shared!);
          host.status(SHARED);
        } else {
          host.setSeen([shared!.link.rev]);
          return settle();
        }
      }
    }
  }

  async function push(): Promise<void> {
    if (!doc) return;
    busy = true;
    crossed = false;
    const { text, link } = host.get();
    // Noted before it is sent: the page may close before the answer comes back.
    host.setSeen([...link.seen, link.rev].slice(-MAX_SEEN));
    try {
      await doc.set({ save: text });
      if (crossed) return void refresh();
      shared = host.read(text);
      busy = false;
      void settle(); // More may have happened meanwhile.
    } catch {
      host.setSeen(host.get().link.seen.filter((rev) => rev !== link.rev));
      host.status(LOCAL);
      setTimeout(refresh, RETRY);
    }
  }

  /** Asks the server where things stand, then carries on from there. */
  async function refresh(): Promise<void> {
    try {
      const snap = await doc!.get();
      if (snap.metadata.fromCache) throw new Error('not confirmed');
      busy = false;
      received(snap);
    } catch {
      setTimeout(refresh, RETRY);
    }
  }

  function subscribe(): void {
    doc!.onSnapshot(received, (e) => {
      if (e.code === 'unavailable') setTimeout(subscribe, RETRY);
      else {
        stopped = true;
        host.status(LOCAL);
      }
    });
  }

  async function connect(): Promise<void> {
    const [db, user] = await Promise.all([claude!.use('db'), claude!.use('user')]);
    const id = await user?.id();
    if (!db || !id) return host.status(LOCAL);
    doc = db.doc(`data/users/${id}/pet`);
    subscribe();
  }

  setTimeout(() => shared === undefined && !stopped && host.status(LOCAL), SLOW);
  connect().catch(() => host.status(LOCAL));

  return { changed: () => void settle() };
}
