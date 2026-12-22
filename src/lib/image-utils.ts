export const MAX_IMAGE_FILE_BYTES = 10 * 1024 * 1024; // 10MB

export interface CompressImageOptions {
  maxDimension?: number;
  quality?: number;
}

/**
 * Resizes and compresses an uploaded image file client-side to a compact Base64 data URL
 * so multiple prize images fit comfortably within Firebase RTDB and browser localStorage limits.
 */
export async function compressImageToBase64(
  file: File,
  options: CompressImageOptions = {}
): Promise<string> {
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('กรุณาเลือกไฟล์รูปภาพเท่านั้น (PNG, JPG, WebP)');
  }

  if (file.size > MAX_IMAGE_FILE_BYTES) {
    throw new Error('ขนาดไฟล์รูปภาพต้องไม่เกิน 10MB');
  }

  const maxDimension = options.maxDimension ?? 800;
  const quality = options.quality ?? 0.8;

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.readAsDataURL(file);
  });

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return dataUrl;
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('ไม่สามารถประมวลผลไฟล์รูปภาพได้'));
    image.src = dataUrl;
  });

  let targetWidth = img.naturalWidth || img.width || maxDimension;
  let targetHeight = img.naturalHeight || img.height || maxDimension;

  if (targetWidth > maxDimension || targetHeight > maxDimension) {
    if (targetWidth >= targetHeight) {
      targetHeight = Math.round((targetHeight * maxDimension) / targetWidth);
      targetWidth = maxDimension;
    } else {
      targetWidth = Math.round((targetWidth * maxDimension) / targetHeight);
      targetHeight = maxDimension;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, targetWidth);
  canvas.height = Math.max(1, targetHeight);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('ไม่สามารถบีบอัดรูปภาพได้ กรุณาลองใช้ไฟล์อื่นหรือวาง URL แทน');
  }

  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  try {
    const webp = canvas.toDataURL('image/webp', quality);
    if (webp.startsWith('data:image/webp')) {
      return webp;
    }
  } catch {
    // Fallback to JPEG below
  }

  try {
    const jpeg = canvas.toDataURL('image/jpeg', quality);
    if (jpeg.startsWith('data:image/jpeg')) {
      return jpeg;
    }
  } catch {
    // Fall through to error
  }

  throw new Error('ไม่สามารถบีบอัดรูปภาพได้ กรุณาลองใช้ไฟล์อื่นหรือวาง URL แทน');
}
