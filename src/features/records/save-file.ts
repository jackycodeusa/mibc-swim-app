import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Phone: save the file, then open the share sheet (Save to Files, Mail, AirDrop, Excel). */
export async function saveFile(name: string, bytes: Uint8Array, mimeType: string) {
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(bytes);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, { mimeType, UTI: 'org.openxmlformats.spreadsheetml.sheet', dialogTitle: name });
  }
}
