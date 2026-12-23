import { localId } from './archive.ts';
import { categories, type Category, type Item } from './domain.ts';

export type Draft = {
  id: string;
  uri: string;
  name: string;
  category?: Category;
  details?: string;
  error?: string;
};

export function newDraft(uri: string): Draft {
  return { id: 'photo-' + localId(), uri, name: '' };
}

export function confirmedItem(row: Draft): Item {
  if (!row.category) throw Error('请选择单品类别');
  return {
    id: row.id,
    uri: row.uri,
    category: row.category,
    name: row.name.trim() || '我的' + categories[row.category],
    details: row.details,
  };
}

export function duplicateNote(row: Draft, rows: Draft[], owned: Item[]) {
  const others = [...rows, ...owned].filter((other) => row.id !== other.id);
  if (others.some((other) => other.uri === row.uri)) return '可能已选过这张照片';
  const normalize = (name: string) => name.replace(/\s+/g, '').toLowerCase();
  if (
    row.category &&
    row.name.trim() &&
    others.some(
      (other) => other.category === row.category && normalize(other.name) === normalize(row.name),
    )
  )
    return '清单或衣橱中有同类同名衣物';
}

export function canAddMain(item: Item | undefined, owned: Item[]) {
  return (
    !!item?.uri &&
    item.id.startsWith('photo-') &&
    !item.fromWardrobe &&
    !owned.some((other) => other.id === item.id)
  );
}

// Each item is attempted once. Keep failed rows editable, remove only acknowledged saves.
export async function runQueue<T>(
  rows: Draft[],
  active: () => boolean,
  work: (row: Draft) => Promise<T>,
  finish: (row: Draft, value: T) => void,
  failure: (row: Draft, error: unknown) => boolean,
  stop: () => boolean = () => false,
) {
  for (const row of rows) {
    if (!active() || stop()) return;
    let value: T;
    try {
      value = await work(row);
    } catch (error) {
      if (!active() || !failure(row, error)) return;
      continue;
    }
    if (active()) finish(row, value);
  }
}
