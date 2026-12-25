// Sama dengan batas di BE/src/images.js.
const MAX_IMAGE_CHARS = 200_000

export async function compressReviewImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  try {
    // Perkecil bertahap sampai cukup ringan untuk halaman.
    for (const [maxSide, quality] of [[1200, 0.72], [960, 0.68], [720, 0.6], [560, 0.5]]) {
      const image = drawJpeg(bitmap, maxSide, quality)
      if (image.length <= MAX_IMAGE_CHARS) return image
    }
  } finally {
    bitmap.close?.()
  }
  throw new Error('Foto terlalu besar setelah dikompresi, coba foto lain.')
}

function drawJpeg(bitmap: ImageBitmap, maxSide: number, quality: number): string {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')
  if (context) {
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  }

  return canvas.toDataURL('image/jpeg', quality)
}
