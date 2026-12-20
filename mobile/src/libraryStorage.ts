import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import type { Snapshot } from './archive';

function directory(id: string) {
  if (!/^[a-z0-9-]+$/.test(id)) throw Error('Invalid library');
  return new Directory(Paths.document, 'ootd-library-' + id);
}

export async function readLibrary(id: string): Promise<Snapshot | undefined> {
  const json = await AsyncStorage.getItem('ootd.index.' + id);
  if (!json) return;
  const folder = directory(id);
  const media = new Map<string, string>();
  if (folder.exists)
    for (const file of folder.list()) if (file instanceof File) media.set(file.name, file.uri);
  return { json, media };
}

export async function writeLibrary(id: string, next: Snapshot, previous?: Snapshot) {
  const folder = directory(id);
  folder.create({ idempotent: true });
  for (const [key, uri] of next.media) {
    if (previous?.media.has(key)) continue;
    const dest = new File(folder, key);
    if (uri.startsWith('data:image/jpeg;base64,'))
      await dest.write(uri.slice(uri.indexOf(',') + 1), { encoding: 'base64' });
    else await new File(uri).copy(dest);
  }
  // Never remove media belonging to the last committed index before a successful save.
  await AsyncStorage.setItem('ootd.index.' + id, next.json);
  previous?.media.forEach((_, key) => {
    if (next.media.has(key)) return;
    try {
      new File(folder, key).delete();
    } catch {
      // Retry unreferenced files on the next launch.
    }
  });
}
