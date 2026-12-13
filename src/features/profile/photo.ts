import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { getProfilePhotos, setMyPhoto } from '@/data/api';
import { useData } from '@/data/use-data';

/** Profile pictures are shrunk to this many pixels square before saving. */
const SIZE = 256;

/**
 * Let the signed-in person pick a picture from their photos, crop it square,
 * shrink it to a small JPEG and save it as their profile picture.
 * Returns false if they cancelled.
 */
export async function pickAndSaveProfilePhoto(): Promise<boolean> {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  if (picked.canceled || !picked.assets?.length) return false;
  const asset = picked.assets[0];

  // Crop to a centered square (the picker only crops on phones), then shrink.
  const side = Math.min(asset.width || SIZE, asset.height || SIZE);
  const context = ImageManipulator.manipulate(asset.uri);
  if (asset.width && asset.height && asset.width !== asset.height) {
    context.crop({ originX: (asset.width - side) / 2, originY: (asset.height - side) / 2, width: side, height: side });
  }
  context.resize({ width: SIZE, height: SIZE });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ base64: true, compress: 0.7, format: SaveFormat.JPEG });
  if (!saved.base64) throw new Error('That picture could not be read. Try another one.');
  await setMyPhoto(`data:image/jpeg;base64,${saved.base64}`);
  return true;
}

export function removeProfilePhoto() {
  return setMyPhoto(null);
}

/** Everyone's profile pictures, keyed by account id. Refreshes when anyone changes theirs. */
export function useProfilePhotos(): Record<string, string> {
  return useData(() => getProfilePhotos()).data ?? {};
}
