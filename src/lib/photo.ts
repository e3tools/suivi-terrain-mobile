import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/** Small enough to upload in a few seconds on rural 3G; the spec's ceiling is 300 KB. */
const TARGET_BYTES = 200 * 1024;
const LONG_SIDE_PX = 1280;
const MIN_LONG_SIDE_PX = 640;

export type CompressedPhoto = { uri: string; bytes: number };

/**
 * Shrink a camera capture before it is stored or uploaded: the long side is capped
 * (portrait or landscape), then JPEG quality and size step down until it fits.
 */
export async function compressPhoto(uri: string, width: number, height: number): Promise<CompressedPhoto> {
  const portrait = height > width;
  let longSide = Math.min(LONG_SIDE_PX, Math.max(width, height) || LONG_SIDE_PX);
  let quality = 0.55;
  let result: CompressedPhoto = { uri, bytes: Number.POSITIVE_INFINITY };
  for (let attempt = 0; attempt < 6; attempt++) {
    const context = ImageManipulator.manipulate(uri);
    context.resize(portrait ? { width: null, height: longSide } : { width: longSide, height: null });
    const rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: quality });
    result = { uri: saved.uri, bytes: new File(saved.uri).size };
    if (result.bytes <= TARGET_BYTES) break;
    longSide = Math.max(MIN_LONG_SIDE_PX, Math.round(longSide * 0.85));
    quality = Math.max(0.3, quality - 0.08);
  }
  return result;
}
