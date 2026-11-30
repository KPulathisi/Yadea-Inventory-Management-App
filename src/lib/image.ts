/**
 * Browser-only: shrinks a photo before upload so it is quick on mobile data and
 * small in Storage (free tier = 1 GB). Phone photos of 3-5 MB become ~100-300 KB.
 * Output is always JPEG (every browser can encode it; Safari can't encode WebP).
 */
const MAX_SIDE = 1200;
const QUALITY = 0.82;

export async function compressImage(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Please choose an image file");

  // createImageBitmap applies the EXIF orientation, so portrait phone photos stay upright.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error("This photo format is not supported. Try a JPEG or PNG.");
  });

  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not process the photo");
  ctx.fillStyle = "#ffffff"; // transparent PNGs get a white background in JPEG
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  for (const quality of [QUALITY, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob) break;
    if (blob.size <= 1.5 * 1024 * 1024 || quality === 0.55) return blob;
  }
  throw new Error("Could not compress the photo");
}
