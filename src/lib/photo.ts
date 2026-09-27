import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

const TARGET_BYTES = 300 * 1024;

/** Compress a camera capture to under 300 KB before upload (architecture NFR). */
export async function compressPhoto(uri: string): Promise<string> {
  let width = 1280;
  let quality = 0.6;
  let result = uri;
  for (let attempt = 0; attempt < 5; attempt++) {
    const context = ImageManipulator.manipulate(uri);
    context.resize({ width, height: null });
    const rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: quality });
    result = saved.uri;
    if (new File(result).size <= TARGET_BYTES) break;
    width = Math.round(width * 0.8);
    quality = Math.max(0.3, quality - 0.1);
  }
  return result;
}
