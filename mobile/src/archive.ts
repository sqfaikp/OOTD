import type { Item, Session } from './domain.ts';
import type { GapAnswers } from './shopping.ts';
import { draftFor, parseProfile, type Profile } from './profile.ts';

export type Library = {
  profile?: Profile;
  profileRevision?: string;
  owned: Item[];
  preference: string;
  gapAnswers: GapAnswers;
  history: Session[];
  favorites: Session[];
  session?: Session;
};

export type Snapshot = { json: string; media: Map<string, string> };
export const localId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
const imageField = (key: string) => key === 'uri' || key === 'rendered';

// The same photo may be in the wardrobe, several versions and a favorite.
// Save one copy. Never serialize the rest of the store (drafts, consent, etc.).
export function pack(state: Library, previous?: Snapshot): Snapshot {
  const { owned, preference, gapAnswers, session, favorites, history } = state;
  const media = new Map<string, string>();
  const ids = new Map<string, string>();
  previous?.media.forEach((uri, id) => ids.set(uri, id));
  const { profile, profileRevision } = state;
  const data = {
    owned,
    preference,
    gapAnswers,
    session,
    favorites,
    history,
    profile,
    profileRevision,
  };
  const json = JSON.stringify(data, function (key, value) {
    if (key === 'owned' && this !== data) return undefined;
    if (!imageField(key) || !value) return value;
    const id =
      ids.get(value) ?? localId() + (value.slice(-6).match(/\.[a-zA-Z0-9]{2,5}$/)?.[0] ?? '.jpg');
    ids.set(value, id);
    media.set(id, value);
    return id;
  });
  return { json, media };
}

export function unpack({ json, media }: Snapshot): Library {
  const data: Library = JSON.parse(json, (key, value) => {
    if (!imageField(key) || !value) return value;
    if (!media.has(value)) throw Error('Missing photo');
    return media.get(value);
  });
  if (![data.owned, data.history, data.favorites].every(Array.isArray)) throw Error('Bad library');
  data.profile = parseProfile(draftFor(data.profile));
  for (const entry of [
    ...data.history,
    ...data.favorites,
    ...(data.session ? [data.session] : []),
  ]) {
    if (
      !entry.query ||
      !Array.isArray(entry.looks) ||
      (entry.looks.length && !entry.looks[entry.index])
    )
      throw Error('Bad conversation');
    entry.query.owned = data.owned;
  }
  if (data.favorites.some((x) => !x.looks.length)) throw Error('Bad favorite');
  return data;
}
