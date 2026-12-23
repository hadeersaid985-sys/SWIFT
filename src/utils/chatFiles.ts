import type { ChatAttachment } from '../types/crm';
import { apiUrl, resolveApiAssetUrl } from './apiConfig';

export const MAX_CHAT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB server upload limit
export const INLINE_DATA_URL_MAX_BYTES = 320 * 1024; // 320 KB inline for Firestore 1MB safety

export type ChatFileCategory = 'image' | 'pdf' | 'sheet' | 'doc' | 'archive' | 'audio' | 'video' | 'other';

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getFileExtension(name: string): string {
  if (!name) return '';
  const idx = name.lastIndexOf('.');
  if (idx <= 0 || idx === name.length - 1) return '';
  return name.slice(idx + 1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
}

export function getFileCategory(name: string, mimeType?: string): ChatFileCategory {
  const mime = (mimeType || '').toLowerCase();
  const ext = getFileExtension(name);

  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'].includes(ext)) {
    return 'image';
  }
  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (
    mime.includes('spreadsheet') ||
    mime.includes('excel') ||
    ['xls', 'xlsx', 'csv', 'ods'].includes(ext)
  ) {
    return 'sheet';
  }
  if (
    mime.includes('word') ||
    mime.includes('document') ||
    mime.includes('presentation') ||
    mime === 'text/plain' ||
    ['doc', 'docx', 'txt', 'rtf', 'ppt', 'pptx'].includes(ext)
  ) {
    return 'doc';
  }
  if (mime.includes('zip') || mime.includes('rar') || mime.includes('compressed') || ['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) {
    return 'archive';
  }
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'aac'].includes(ext)) {
    return 'audio';
  }
  if (mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'avi'].includes(ext)) {
    return 'video';
  }
  return 'other';
}

export function getFileCategoryMeta(category: ChatFileCategory): {
  label: string;
  bgClass: string;
  textClass: string;
} {
  switch (category) {
    case 'pdf':
      return { label: 'PDF', bgClass: 'bg-rose-100', textClass: 'text-rose-700' };
    case 'sheet':
      return { label: 'XLSX', bgClass: 'bg-emerald-100', textClass: 'text-emerald-700' };
    case 'doc':
      return { label: 'DOC', bgClass: 'bg-blue-100', textClass: 'text-blue-700' };
    case 'archive':
      return { label: 'ZIP', bgClass: 'bg-amber-100', textClass: 'text-amber-700' };
    case 'audio':
      return { label: 'AUDIO', bgClass: 'bg-purple-100', textClass: 'text-purple-700' };
    case 'video':
      return { label: 'VIDEO', bgClass: 'bg-indigo-100', textClass: 'text-indigo-700' };
    case 'image':
      return { label: 'IMG', bgClass: 'bg-teal-100', textClass: 'text-teal-700' };
    default:
      return { label: 'FILE', bgClass: 'bg-slate-200', textClass: 'text-slate-700' };
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر قراءة الملف'));
    reader.readAsDataURL(file);
  });
}

function compressImageToDataUrl(file: File, maxDim = 1280, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outType = file.type === 'image/png' && file.size < 180 * 1024 ? 'image/png' : 'image/jpeg';
        const dataUrl = canvas.toDataURL(outType, quality);
        URL.revokeObjectURL(objectUrl);
        resolve(dataUrl);
      } catch (e) {
        URL.revokeObjectURL(objectUrl);
        reject(e);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('تعذر ضغط الصورة'));
    };
    img.src = objectUrl;
  });
}

/**
 * Prepares a selected File into a ChatAttachment ready for real-time cross-device sync:
 * - Images are resized/compressed to keep Firestore & SSE lightning fast.
 * - Small files (<= 320KB) are stored inline as data URLs so they work everywhere.
 * - Larger files (up to 10MB) are uploaded to /api/chat/upload and referenced by URL.
 */
export async function prepareChatAttachment(file: File): Promise<ChatAttachment> {
  if (file.size > MAX_CHAT_FILE_BYTES) {
    throw new Error(`حجم الملف "${file.name}" أكبر من الحد المسموح (10 ميجابايت)`);
  }

  const isImg = file.type.startsWith('image/') && file.type !== 'image/svg+xml' && file.type !== 'image/gif';
  const id = `att-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

  // 1. Compress standard raster images client-side first
  if (isImg) {
    try {
      const compressed = await compressImageToDataUrl(file);
      const approxBytes = Math.round((compressed.length * 3) / 4);
      if (approxBytes <= INLINE_DATA_URL_MAX_BYTES) {
        return {
          id,
          name: file.name,
          size: formatFileSize(approxBytes),
          type: 'image',
          url: compressed,
          mimeType: compressed.startsWith('data:image/png') ? 'image/png' : 'image/jpeg',
          fileSizeBytes: approxBytes,
          storage: 'inline'
        };
      }
      // If compressed image is still larger, upload to server
      const res = await fetch(apiUrl('/api/chat/upload'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: compressed.startsWith('data:image/png') ? 'image/png' : 'image/jpeg',
          dataUrl: compressed
        })
      });
      if (res.ok) {
        const data = await res.json();
        return {
          id,
          name: file.name,
          size: formatFileSize(data.sizeBytes || approxBytes),
          type: 'image',
          url: resolveApiAssetUrl(data.url),
          mimeType: data.mimeType || 'image/jpeg',
          fileSizeBytes: data.sizeBytes || approxBytes,
          storage: 'server'
        };
      }
      return {
        id,
        name: file.name,
        size: formatFileSize(approxBytes),
        type: 'image',
        url: compressed,
        mimeType: 'image/jpeg',
        fileSizeBytes: approxBytes,
        storage: 'inline'
      };
    } catch {
      // Fallback below
    }
  }

  // 2. Small files inline
  const rawDataUrl = await readFileAsDataUrl(file);
  if (file.size <= INLINE_DATA_URL_MAX_BYTES) {
    return {
      id,
      name: file.name,
      size: formatFileSize(file.size),
      type: file.type.startsWith('image/') ? 'image' : 'file',
      url: rawDataUrl,
      mimeType: file.type || 'application/octet-stream',
      fileSizeBytes: file.size,
      storage: 'inline'
    };
  }

  // 3. Larger files (up to 10MB) uploaded to Express backend storage
  const res = await fetch(apiUrl('/api/chat/upload'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      dataUrl: rawDataUrl
    })
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || `فشل رفع الملف "${file.name}"`);
  }
  const data = await res.json();
  return {
    id,
    name: file.name,
    size: formatFileSize(data.sizeBytes || file.size),
    type: file.type.startsWith('image/') ? 'image' : 'file',
    url: resolveApiAssetUrl(data.url),
    mimeType: data.mimeType || file.type || 'application/octet-stream',
    fileSizeBytes: data.sizeBytes || file.size,
    storage: 'server'
  };
}

/**
 * Triggers a safe client-side file download (works inside iframes without window.open).
 */
export function downloadChatAttachment(att: ChatAttachment): void {
  try {
    const a = document.createElement('a');
    a.href = resolveApiAssetUrl(att.url);
    a.download = att.name || 'file';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } catch (err) {
    console.warn('[Chat] Download failed:', err);
  }
}

export interface ClipboardLike {
  items?: ArrayLike<{ kind?: string; type?: string; getAsFile?: () => File | null }>;
  files?: ArrayLike<File>;
}

const MIME_TO_IMAGE_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg'
};

/**
 * Generates a readable timestamped screenshot filename for pasted clipboard images.
 */
export function buildScreenshotFileName(mimeType = 'image/png', now: Date = new Date()): string {
  const normalizedMime = String(mimeType || 'image/png').split(';')[0].trim().toLowerCase();
  const ext = MIME_TO_IMAGE_EXT[normalizedMime] || 'png';
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(
    now.getHours()
  )}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  return `screenshot-${stamp}.${ext}`;
}

function isGenericPastedImageName(name: string): boolean {
  const trimmed = String(name || '').trim().toLowerCase();
  return !trimmed || trimmed === 'image.png' || trimmed === 'image.jpg' || trimmed === 'image.jpeg' || trimmed === 'blob';
}

/**
 * Extracts image File objects from a paste event's clipboardData (supports Windows Snipping Tool,
 * macOS screenshots, mobile clipboard, and browser "Copy image"). Returns [] for text-only pastes
 * so normal text pasting is untouched.
 */
export function extractPastedImageFiles(
  clipboardData?: ClipboardLike | null,
  now: Date = new Date()
): File[] {
  if (!clipboardData) return [];

  const rawImages: File[] = [];

  if (clipboardData.items && clipboardData.items.length > 0) {
    for (let i = 0; i < clipboardData.items.length; i++) {
      const item = clipboardData.items[i];
      if (!item || item.kind !== 'file') continue;
      if (!String(item.type || '').toLowerCase().startsWith('image/')) continue;
      const file = typeof item.getAsFile === 'function' ? item.getAsFile() : null;
      if (file) rawImages.push(file);
    }
  }

  if (rawImages.length === 0 && clipboardData.files && clipboardData.files.length > 0) {
    for (let i = 0; i < clipboardData.files.length; i++) {
      const file = clipboardData.files[i];
      if (file && String(file.type || '').toLowerCase().startsWith('image/')) {
        rawImages.push(file);
      }
    }
  }

  if (rawImages.length === 0) return [];

  return rawImages.map((file, idx) => {
    const mime = String(file.type || 'image/png').split(';')[0].trim().toLowerCase();
    const shouldRename = isGenericPastedImageName(file.name);
    if (!shouldRename) return file;

    const baseName = buildScreenshotFileName(mime, now);
    const finalName =
      rawImages.length > 1
        ? baseName.replace(/(\.[^.]+)$/, `-${idx + 1}$1`)
        : baseName;

    try {
      return new File([file], finalName, {
        type: mime || 'image/png',
        lastModified: file.lastModified || now.getTime()
      });
    } catch {
      return file;
    }
  });
}

/**
 * Formats voice note duration in seconds as m:ss (e.g. 0:07, 1:42).
 */
export function formatAudioDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Prepares a recorded audio Blob into a cross-device ChatAttachment:
 * - Small clips (<= 320KB) stored inline as data URLs so they sync seamlessly everywhere.
 * - Larger clips (up to 10MB) uploaded to /api/chat/upload.
 */
export async function prepareAudioAttachment(blob: Blob, durationSec: number): Promise<ChatAttachment> {
  if (blob.size > MAX_CHAT_FILE_BYTES) {
    throw new Error('حجم الرسالة الصوتية أكبر من الحد المسموح (10 ميجابايت)');
  }

  const rawMime = (blob.type || 'audio/webm').split(';')[0].trim().toLowerCase();
  const ext =
    rawMime.includes('mp4') || rawMime.includes('aac')
      ? 'm4a'
      : rawMime.includes('ogg')
      ? 'ogg'
      : rawMime.includes('wav')
      ? 'wav'
      : rawMime.includes('mpeg') || rawMime.includes('mp3')
      ? 'mp3'
      : 'webm';

  const id = `voice-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const fileName = `voice-note-${Date.now()}.${ext}`;
  const cleanDuration = Math.max(1, Math.round(durationSec || 1));

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر تجهيز الرسالة الصوتية'));
    reader.readAsDataURL(blob);
  });

  if (blob.size <= INLINE_DATA_URL_MAX_BYTES) {
    return {
      id,
      name: fileName,
      size: formatFileSize(blob.size),
      type: 'audio',
      url: dataUrl,
      mimeType: rawMime,
      fileSizeBytes: blob.size,
      durationSec: cleanDuration,
      storage: 'inline'
    };
  }

  const res = await fetch(apiUrl('/api/chat/upload'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName,
      mimeType: rawMime,
      dataUrl
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || 'فشل رفع الرسالة الصوتية');
  }

  const data = await res.json();
  return {
    id,
    name: fileName,
    size: formatFileSize(data.sizeBytes || blob.size),
    type: 'audio',
    url: resolveApiAssetUrl(data.url),
    mimeType: data.mimeType || rawMime,
    fileSizeBytes: data.sizeBytes || blob.size,
    durationSec: cleanDuration,
    storage: 'server'
  };
}

