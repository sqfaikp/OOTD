import { Platform } from 'react-native';
import * as Picker from 'expo-image-picker';
import { newDraft } from './intake';

export async function pickPhotos(camera: boolean, multiple = false) {
  if (camera && Platform.OS !== 'web' && !(await Picker.requestCameraPermissionsAsync()).granted)
    throw Error('未获得相机权限。请在系统设置中允许拍照，或从相册选。');
  const launch = camera ? Picker.launchCameraAsync : Picker.launchImageLibraryAsync;
  const result = await launch({
    mediaTypes: ['images'],
    quality: 0.85,
    allowsEditing: !multiple,
    allowsMultipleSelection: multiple,
    base64: Platform.OS === 'web',
  });
  if (result.canceled) return [];
  return result.assets.map((asset) =>
    newDraft(
      asset.base64
        ? 'data:' + (asset.mimeType || 'image/jpeg') + ';base64,' + asset.base64
        : asset.uri,
    ),
  );
}
