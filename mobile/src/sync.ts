import type { Library } from './archive.ts';
import { trimVersions, type Session } from './domain.ts';

export type TrashItem = {
  id: string;
  label: string;
  kind: 'garment' | 'history' | 'favorites';
  expires: number;
};
export type CloudState = { revision: number; document: Library; trash: TrashItem[] };

export function normalize(session: Session): Session {
  if (!session.looks.some((l) => l.versions && l.versions.length > 6)) return session;
  return { ...session, looks: session.looks.map(trimVersions) };
}

export function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (
    !a ||
    !b ||
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false;
  const left = a as Record<string, unknown>,
    right = b as Record<string, unknown>;
  return (
    Object.keys(left).length === Object.keys(right).length &&
    Object.keys(left).every((k) => equal(left[k], right[k]))
  );
}

function idFor(kind: 'favorites' | 'history', s: Session) {
  return kind === 'history'
    ? s.id
    : s.looks[s.index].items
        .map((x) => x.id)
        .sort()
        .join('|');
}

// Three-way merge: retain independent edits, honor removals and never recreate inventory.
export function mergeLibrary(
  base: Library | undefined,
  local: Library | undefined,
  server: Library,
): Library {
  if (!local) return server;
  const oldMedia = base && mediaRefs(base);
  const available = mediaRefs(server);
  // An edit made on a stale device must not restart an expired try-on's lifetime.
  function currentImages(s: Session): Session {
    if (!oldMedia) return s;
    const clean = <T extends { rendered?: string; renderRevision?: string }>(v: T): T => {
      if (!v.rendered || !oldMedia?.has(v.rendered) || available.has(v.rendered)) return v;
      const copy = { ...v };
      delete copy.rendered;
      delete copy.renderRevision;
      return copy;
    };
    return {
      ...s,
      looks: s.looks.map((l) =>
        l.versions ? { ...clean(l), versions: l.versions.map(clean) } : clean(l),
      ),
    };
  }
  function collection(kind: 'favorites' | 'history') {
    const index = (list: Session[]) => new Map(list.map((s) => [idFor(kind, s), s]));
    const before = index(base?.[kind] ?? []),
      next = index(local![kind]);
    const result = index(server[kind]);
    for (const key of before.keys()) if (!next.has(key)) result.delete(key);
    const edited: Session[] = [];
    for (const [key, s] of next) {
      if (equal(before.get(key), s)) continue;
      if (before.has(key) && !result.has(key)) continue;
      result.delete(key);
      edited.push(currentImages(normalize(s)));
    }
    return [...edited, ...result.values()];
  }
  const choose = <K extends keyof Library>(k: K) =>
    !base ? local[k] || server[k] : equal(base[k], local[k]) ? server[k] : local[k];
  const owned = server.owned.map((row) => {
    const cached = local.owned.find((x) => x.id === row.id);
    if (!cached) return row;
    const changed = cached.uri && cached.uri !== base?.owned.find((x) => x.id === row.id)?.uri;
    if (changed) return { ...cached, ...row, uri: cached.uri };
    return row;
  });
  const history = collection('history').slice(0, 50);
  const favorites = collection('favorites');
  const session = choose('session');
  const result: Library = {
    owned,
    history,
    favorites,
    preference: choose('preference'),
    gapAnswers: base ? choose('gapAnswers') : { ...server.gapAnswers, ...local.gapAnswers },
  };
  if (
    session &&
    (history.some((x) => x.id === session.id) || favorites.some((x) => x.id === session.id))
  )
    result.session = currentImages(normalize(session));
  const profile = choose('profile');
  if (profile) result.profile = profile;
  const revision = choose('profileRevision');
  if (revision) result.profileRevision = revision;
  return result;
}

export function mediaRefs(doc: Library) {
  const refs = new Map<string, boolean>();
  JSON.stringify(doc, (key, value) => {
    if ((key === 'uri' || key === 'rendered') && value) refs.set(value, key === 'rendered');
    return value;
  });
  return refs;
}
