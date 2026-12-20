import { Asset } from 'expo-asset';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import { images } from './images';
import type { Item } from './domain';

// Only called after consent. Re-encode locally, never send a filename or asset URI.
export async function referencePhoto(item: Item) {
  let uri = item.uri;
  if (!uri && images[item.id]) {
    const asset = await Asset.fromModule(images[item.id]).downloadAsync();
    uri = asset.localUri ?? asset.uri;
  }
  if (!uri) return undefined;
  const context = ImageManipulator.manipulate(uri);
  try {
    const original = await context.renderAsync();
    const { width, height } = original;
    original.release();
    if (Math.max(width, height) > 1152)
      context.resize(width > height ? { width: 1152 } : { height: 1152 });
    const reduced = await context.renderAsync();
    try {
      const result = await reduced.saveAsync({
        format: SaveFormat.JPEG,
        compress: 0.82,
        base64: true,
      });
      if (Platform.OS !== 'web' && result.uri !== uri) {
        try {
          new File(result.uri).delete();
        } catch {
          /* Expo may already have cleared the cache. */
        }
      }
      if (!result.base64 || result.base64.length > 1999900) throw Error('请裁小图片后再试。');
      return 'data:image/jpeg;base64,' + result.base64;
    } finally {
      reduced.release();
    }
  } finally {
    context.release();
  }
}
