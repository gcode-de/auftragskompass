// LASTSTATE-01: the last answer of each main page, kept on this device. The
// page opens with it at once and replaces it when the server has answered.
// Nothing is read or written without a confirmed sign-in, another person never
// sees it, and signing out removes it.
import { appRevision } from './revision.js';

const prefix = 'ak-last:',
  ownerKey = prefix + 'owner',
  keepFor = 14 * 24 * 60 * 60 * 1000,
  largest = 1_000_000,
  most = 24;
type Entry<T> = { at: number; build: string; value: T };
let owner: string | null = null;

function stored(): string[] {
  const names: string[] = [];
  for (let index = 0; index < localStorage.length; ++index) {
    const name = localStorage.key(index);
    if (name?.startsWith(prefix) && name !== ownerKey) names.push(name);
  }
  return names;
}

/** Signing out, an ended session: nothing stays on the device. */
export function forgetLastState() {
  owner = null;
  try {
    for (const name of stored()) localStorage.removeItem(name);
    localStorage.removeItem(ownerKey);
  } catch {
    // Storage is blocked, so nothing was kept either.
  }
}

/** The signed-in person; someone else's entries go first. */
export function openLastState(person: string) {
  try {
    if (localStorage.getItem(ownerKey) !== person) {
      forgetLastState();
      localStorage.setItem(ownerKey, person);
    }
    owner = person;
  } catch {
    owner = null;
  }
}

export type LastState<T> = { at: number; value: T };

export function readLastState<T>(
  name: string,
  valid: (value: T) => boolean,
): LastState<T> | null {
  if (owner === null) return null;
  try {
    const entry = JSON.parse(
      localStorage.getItem(prefix + name) ?? 'null',
    ) as Entry<T> | null;
    // A newer release may expect another shape.
    if (
      !entry ||
      entry.build !== appRevision ||
      !(Date.now() - entry.at < keepFor) ||
      !valid(entry.value)
    )
      return null;
    return { at: entry.at, value: entry.value };
  } catch {
    return null;
  }
}

export function keepLastState(name: string, value: unknown) {
  if (owner === null) return;
  const key = prefix + name;
  try {
    // Another tab may have signed out or changed the person meanwhile.
    if (localStorage.getItem(ownerKey) !== owner) {
      owner = null;
      return;
    }
    const text = JSON.stringify({
      at: Date.now(),
      build: appRevision,
      value,
    });
    if (text.length > largest) {
      localStorage.removeItem(key);
      return;
    }
    const others = stored().filter((entry) => entry !== key);
    if (others.length >= most) {
      const age = (entry: string) =>
        Number(/"at":(\d+)/.exec(localStorage.getItem(entry) ?? '')?.[1] ?? 0);
      others.sort((left, right) => age(left) - age(right));
      for (const entry of others.slice(0, others.length - most + 1))
        localStorage.removeItem(entry);
    }
    localStorage.setItem(key, text);
  } catch {
    // Full or blocked storage only costs the head start. An outdated entry
    // must not stay behind, though.
    try {
      localStorage.removeItem(key);
    } catch {
      // Blocked altogether.
    }
  }
}
