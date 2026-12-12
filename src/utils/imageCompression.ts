export interface CompressedImageResult {
  dataUrl: string;
  width: number;
  height: number;
  approxKb: number;
}

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const TARGET_MAX_DATA_URL_CHARS = 280000;

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode image file. Please select a JPG, PNG, or WebP photo.'));
    };
    img.src = objectUrl;
  });
}

export async function compressImageFileForSite(
  file: File,
  options?: { maxDimension?: number; preservePngTransparency?: boolean }
): Promise<CompressedImageResult> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error('Please upload a JPG, PNG, or WebP image file.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Selected image file is larger than 15 MB. Please choose a smaller photo.');
  }

  const img = await loadImageElement(file);
  const maxDimension = options?.maxDimension ?? 1280;
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;

  if (!srcWidth || !srcHeight) {
    throw new Error('Selected image has invalid dimensions.');
  }

  const baseScale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
  let targetWidth = Math.max(1, Math.round(srcWidth * baseScale));
  let targetHeight = Math.max(1, Math.round(srcHeight * baseScale));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable to process this image.');
  }

  const preferPng = Boolean(options?.preservePngTransparency && file.type === 'image/png');
  const mimeType = preferPng ? 'image/png' : 'image/jpeg';

  let bestDataUrl = '';
  let currentScale = 1;

  for (let pass = 0; pass < 4; pass += 1) {
    const w = Math.max(1, Math.round(targetWidth * currentScale));
    const h = Math.max(1, Math.round(targetHeight * currentScale));
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    if (!preferPng) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);

    if (preferPng) {
      const pngUrl = canvas.toDataURL('image/png');
      bestDataUrl = pngUrl;
      if (pngUrl.length <= TARGET_MAX_DATA_URL_CHARS) {
        return {
          dataUrl: pngUrl,
          width: w,
          height: h,
          approxKb: Math.round((pngUrl.length * 0.75) / 1024),
        };
      }
      // Fallback to crisp JPEG if PNG exceeds size cap
      const jpegFallback = canvas.toDataURL('image/jpeg', 0.84);
      if (jpegFallback.length <= TARGET_MAX_DATA_URL_CHARS) {
        return {
          dataUrl: jpegFallback,
          width: w,
          height: h,
          approxKb: Math.round((jpegFallback.length * 0.75) / 1024),
        };
      }
    } else {
      for (const quality of [0.84, 0.74, 0.64, 0.54]) {
        const candidate = canvas.toDataURL(mimeType, quality);
        bestDataUrl = candidate;
        if (candidate.length <= TARGET_MAX_DATA_URL_CHARS) {
          return {
            dataUrl: candidate,
            width: w,
            height: h,
            approxKb: Math.round((candidate.length * 0.75) / 1024),
          };
        }
      }
    }

    currentScale *= 0.78;
  }

  if (bestDataUrl && bestDataUrl.length <= 340000) {
    return {
      dataUrl: bestDataUrl,
      width: canvas.width,
      height: canvas.height,
      approxKb: Math.round((bestDataUrl.length * 0.75) / 1024),
    };
  }

  throw new Error('Could not compress this image small enough for web storage. Try a smaller photo.');
}
