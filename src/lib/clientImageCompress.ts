/**
 * Client-Side Image Auto-Compression for PPDB Document Uploads (KK & KTP)
 *
 * Runs 100% in the applicant's browser/phone (0% server CPU/RAM usage).
 * Automatically resizes & compresses large smartphone camera photos (6-12 MB)
 * into sharp, readable JPEG files (~250-500 KB) before upload, while passing
 * PDF files through untouched.
 */

export interface PreparedDocumentResult {
  file: File;
  compressed: boolean;
  originalSize: number;
  finalSize: number;
}

const IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|bmp|gif|heic|heif|jfif)$/i;
const PDF_EXTENSION = /\.pdf$/i;

function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || PDF_EXTENSION.test(file.name || '');
}

function isImageFile(file: File): boolean {
  return (file.type && file.type.startsWith('image/')) || IMAGE_EXTENSIONS.test(file.name || '');
}

async function decodeImageSource(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Browser tidak dapat membaca gambar ini.'));
    };
    img.src = url;
  });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}

export async function preparePpdbDocumentFile(
  file: File,
  options?: { maxDimension?: number; maxTargetBytes?: number; maxAllowedBytes?: number }
): Promise<PreparedDocumentResult> {
  const originalSize = file.size;
  const maxDimension = options?.maxDimension ?? 1800;
  const maxTargetBytes = options?.maxTargetBytes ?? 1.2 * 1024 * 1024; // ~1.2 MB target
  const maxAllowedBytes = options?.maxAllowedBytes ?? 5 * 1024 * 1024; // 5 MB server limit

  // 1. PDF: pass through unchanged
  if (isPdfFile(file)) {
    if (file.size > maxAllowedBytes) {
      throw new Error('Ukuran file PDF melebihi batas maksimal 5 MB.');
    }
    return { file, compressed: false, originalSize, finalSize: file.size };
  }

  // 2. Non-image & non-PDF: reject clearly
  if (!isImageFile(file)) {
    throw new Error('Format file belum didukung. Silakan pilih Foto (JPG/PNG) dari kamera/galeri atau file PDF.');
  }

  // 3. Image: compress client-side via Canvas to JPEG
  try {
    const source = await decodeImageSource(file);
    try {
      const { width, height } = source;
      if (!width || !height) {
        throw new Error('Dimensi gambar tidak valid.');
      }

      const scale = Math.min(1, maxDimension / Math.max(width, height));
      const targetW = Math.max(1, Math.round(width * scale));
      const targetH = Math.max(1, Math.round(height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas tidak tersedia.');

      // White background prevents transparent PNG areas from turning black in JPEG
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      source.draw(ctx, targetW, targetH);

      let blob = await canvasToJpegBlob(canvas, 0.82);
      if (blob && blob.size > maxTargetBytes) {
        blob = await canvasToJpegBlob(canvas, 0.68);
      }
      if (blob && blob.size > maxAllowedBytes) {
        blob = await canvasToJpegBlob(canvas, 0.55);
      }

      if (!blob) {
        throw new Error('Gagal mengompresi gambar.');
      }

      // If original was already small JPEG/PNG/WEBP and smaller than compressed blob, keep original
      const isStandardWebImage = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
      if (isStandardWebImage && file.size <= maxTargetBytes && file.size <= blob.size) {
        return { file, compressed: false, originalSize, finalSize: file.size };
      }

      const baseName = (file.name || 'dokumen').replace(/\.[^.]+$/, '');
      const compressedFile = new File([blob], `${baseName}.jpg`, {
        type: 'image/jpeg',
        lastModified: Date.now(),
      });

      if (compressedFile.size > maxAllowedBytes) {
        throw new Error('Ukuran foto masih terlalu besar setelah kompresi (> 5 MB). Coba ambil foto ulang dengan jarak normal.');
      }

      return {
        file: compressedFile,
        compressed: true,
        originalSize,
        finalSize: compressedFile.size,
      };
    } finally {
      source.cleanup();
    }
  } catch (err: any) {
    // Graceful fallback for legacy browsers when original file is already <= 5 MB
    if (file.size <= maxAllowedBytes && ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type.toLowerCase())) {
      return { file, compressed: false, originalSize, finalSize: file.size };
    }
    throw new Error(
      err?.message ||
        'Foto tidak dapat diproses oleh browser HP ini. Coba ambil foto langsung lewat kamera atau pilih foto JPG/PNG dari Galeri.'
    );
  }
}
