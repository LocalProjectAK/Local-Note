import type {StoredImage} from '../types/notebook';

export const LOCAL_IMAGE_SCHEME = 'local-img://';
export const MAX_IMAGE_DIMENSION = 1600;
export const SUPPORTED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export function isSupportedImageType(mimeType: string): boolean {
  return SUPPORTED_IMAGE_MIME_TYPES.has(mimeType.toLowerCase());
}

export function buildLocalImageSrc(imageId: string): string {
  return `${LOCAL_IMAGE_SCHEME}${imageId}`;
}

export function parseLocalImageId(src: string | null | undefined): string | null {
  if (!src) return null;
  if (!src.startsWith(LOCAL_IMAGE_SCHEME)) return null;
  const id = src.slice(LOCAL_IMAGE_SCHEME.length).trim();
  return id || null;
}

export function extractImageIdsFromHtml(html: string): string[] {
  if (!html) return [];
  const ids: string[] = [];
  const seen = new Set<string>();
  const imgTagRe = /<img\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = imgTagRe.exec(html)) !== null) {
    const tag = match[0];
    const dataIdMatch = tag.match(/\bdata-image-id\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const srcMatch = tag.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const fromDataId = (dataIdMatch?.[1] ?? dataIdMatch?.[2] ?? '').trim();
    const fromSrc = parseLocalImageId(srcMatch?.[1] ?? srcMatch?.[2] ?? '');
    const id = fromDataId || fromSrc || '';
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

export function storedImageToDataUrl(img: StoredImage): string {
  return `data:${img.mimeType};base64,${img.dataBase64}`;
}

export function storedImageToBytes(img: StoredImage): Uint8Array {
  const binary = atob(img.dataBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function storedImageToBlob(img: StoredImage): Blob {
  const bytes = storedImageToBytes(img);
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  return new Blob([buf], {type: img.mimeType});
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function computeScaledDimensions(
  width: number,
  height: number,
  maxDim: number = MAX_IMAGE_DIMENSION,
): {width: number; height: number} {
  if (width <= 0 || height <= 0) return {width: 1, height: 1};
  const largest = Math.max(width, height);
  if (largest <= maxDim) {
    return {width: Math.round(width), height: Math.round(height)};
  }
  const scale = maxDim / largest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

const MISSING_IMAGE_SVG_DATA_URL =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="72" viewBox="0 0 240 72"><rect width="240" height="72" rx="6" fill="#f1f5f9" stroke="#cbd5e1"/><text x="120" y="40" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#64748b">Local image unavailable</text></svg>',
  );

function replaceOrInsertSrcAttr(imgTag: string, resolvedUrl: string): string {
  const safeUrl = resolvedUrl.replace(/"/g, '&quot;');
  if (/\bsrc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i.test(imgTag)) {
    return imgTag.replace(
      /\bsrc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i,
      `src="${safeUrl}"`,
    );
  }
  if (imgTag.endsWith('/>')) {
    return `${imgTag.slice(0, -2)} src="${safeUrl}" />`;
  }
  return `${imgTag.slice(0, -1)} src="${safeUrl}">`;
}

/**
 * Shared local image resolver used by live Export Preview, HTML export, PDF export, and DOCX export.
 */
export async function resolveNoteImages(
  html: string,
  getImage: (imageId: string) => Promise<StoredImage | null>,
  mode: 'objectUrl' | 'dataUrl' = 'dataUrl',
  acquireObjectUrl?: (img: StoredImage) => string,
): Promise<{html: string; imagesById: Map<string, StoredImage>}> {
  const imagesById = new Map<string, StoredImage>();
  const ids = extractImageIdsFromHtml(html);

  await Promise.all(
    ids.map(async (id) => {
      const img = await getImage(id);
      if (img) {
        imagesById.set(id, img);
      }
    }),
  );

  if (!html) {
    return {html: '', imagesById};
  }

  const resolvedHtml = html.replace(/<img\b[^>]*>/gi, (tag) => {
    const dataIdMatch = tag.match(/\bdata-image-id\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const srcMatch = tag.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const fromDataId = (dataIdMatch?.[1] ?? dataIdMatch?.[2] ?? '').trim();
    const rawSrc = srcMatch?.[1] ?? srcMatch?.[2] ?? '';
    const imageId = fromDataId || parseLocalImageId(rawSrc);

    if (!imageId) {
      return tag;
    }

    const asset = imagesById.get(imageId);
    if (!asset) {
      return replaceOrInsertSrcAttr(tag, MISSING_IMAGE_SVG_DATA_URL);
    }

    const resolvedUrl =
      mode === 'objectUrl' && acquireObjectUrl
        ? acquireObjectUrl(asset)
        : storedImageToDataUrl(asset);
    return replaceOrInsertSrcAttr(tag, resolvedUrl);
  });

  return {html: resolvedHtml, imagesById};
}

export async function compressImageFile(file: Blob): Promise<{
  mimeType: string;
  dataBase64: string;
  width: number;
  height: number;
}> {
  const mime = (file.type || 'image/png').toLowerCase();
  if (!isSupportedImageType(mime)) {
    throw new Error(
      'Unsupported image format. Please use PNG, JPG, WebP, or GIF.',
    );
  }

  const tempUrl = URL.createObjectURL(file);
  try {
    const imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = tempUrl;
    });

    const naturalWidth = imgEl.naturalWidth || 1;
    const naturalHeight = imgEl.naturalHeight || 1;
    const {width, height} = computeScaledDimensions(
      naturalWidth,
      naturalHeight,
      MAX_IMAGE_DIMENSION,
    );

    // Keep reasonably sized GIFs directly to preserve potential animation
    if (
      mime === 'image/gif' &&
      file.size <= 2 * 1024 * 1024 &&
      naturalWidth <= MAX_IMAGE_DIMENSION &&
      naturalHeight <= MAX_IMAGE_DIMENSION
    ) {
      const buf = await file.arrayBuffer();
      return {
        mimeType: 'image/gif',
        dataBase64: bytesToBase64(new Uint8Array(buf)),
        width: naturalWidth,
        height: naturalHeight,
      };
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not allocate canvas for image compression.');
      }
      ctx.drawImage(imgEl, 0, 0, width, height);

      // Preserve transparency for PNG/WebP via WebP/PNG, otherwise use compressed JPEG/WebP
      const targetMime =
        mime === 'image/png' || mime === 'image/webp'
          ? 'image/webp'
          : 'image/jpeg';

      let outputBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, targetMime, 0.85),
      );
      if (!outputBlob) {
        outputBlob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/png'),
        );
      }

      if (!outputBlob) {
        const fallbackBuf = await file.arrayBuffer();
        return {
          mimeType: mime,
          dataBase64: bytesToBase64(new Uint8Array(fallbackBuf)),
          width: naturalWidth,
          height: naturalHeight,
        };
      }

      // If original was already small and compressed turned out larger, keep original
      const finalBlob =
        width === naturalWidth &&
        height === naturalHeight &&
        outputBlob.size > file.size &&
        file.size <= 1.5 * 1024 * 1024
          ? file
          : outputBlob;

      const finalMime = finalBlob.type || targetMime;
      const finalBytes = new Uint8Array(await finalBlob.arrayBuffer());
      return {
        mimeType: finalMime,
        dataBase64: bytesToBase64(finalBytes),
        width,
        height,
      };
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    URL.revokeObjectURL(tempUrl);
  }
}

export class ImageUrlRegistry {
  private urls = new Map<string, string>();

  acquire(img: StoredImage): string {
    const existing = this.urls.get(img.id);
    if (existing) return existing;
    const blob = storedImageToBlob(img);
    const objectUrl = URL.createObjectURL(blob);
    this.urls.set(img.id, objectUrl);
    return objectUrl;
  }

  getCached(imageId: string): string | undefined {
    return this.urls.get(imageId);
  }

  releaseUnused(keepImageIds: Set<string>): void {
    for (const [id, url] of this.urls.entries()) {
      if (!keepImageIds.has(id)) {
        URL.revokeObjectURL(url);
        this.urls.delete(id);
      }
    }
  }

  revoke(imageId: string): void {
    const url = this.urls.get(imageId);
    if (url) {
      URL.revokeObjectURL(url);
      this.urls.delete(imageId);
    }
  }

  revokeAll(): void {
    for (const url of this.urls.values()) {
      URL.revokeObjectURL(url);
    }
    this.urls.clear();
  }
}

export const editorImageUrlRegistry = new ImageUrlRegistry();
