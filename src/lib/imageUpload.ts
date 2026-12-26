import { useEffect, useState } from 'react';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

export const UPLOAD_PREFIX = 'upload://';
export const HERO_IMAGE_DOC_ID = 'hero-banner';

const MAX_DATA_URL_BYTES = 310000; // safely below 350,000 rule limit

// In-memory cache so repeated product cards & drawers do not re-read Firestore
const imageCache = new Map<string, string>();
const inflightRequests = new Map<string, Promise<string>>();

export function isUploadedImageRef(url?: string): boolean {
  return Boolean(url && url.startsWith(UPLOAD_PREFIX));
}

export function getImageDocId(url: string): string {
  return url.slice(UPLOAD_PREFIX.length);
}

export function primeImageCache(imageId: string, dataUrl: string): void {
  imageCache.set(imageId, dataUrl);
}

export function evictImageCache(imageId: string): void {
  imageCache.delete(imageId);
}

export async function fetchUploadedImage(imageId: string): Promise<string> {
  const cached = imageCache.get(imageId);
  if (cached) return cached;

  const existingPromise = inflightRequests.get(imageId);
  if (existingPromise) return existingPromise;

  const promise = getDoc(doc(db, 'productImages', imageId))
    .then((snap) => {
      inflightRequests.delete(imageId);
      if (snap.exists()) {
        const dataUrl = String(snap.data().dataUrl || '');
        if (dataUrl) {
          imageCache.set(imageId, dataUrl);
          return dataUrl;
        }
      }
      return '';
    })
    .catch(() => {
      inflightRequests.delete(imageId);
      return '';
    });

  inflightRequests.set(imageId, promise);
  return promise;
}

export async function saveUploadedImage(
  imageId: string,
  dataUrl: string,
  altText: string,
  ownerId: string
): Promise<string> {
  const cleanId = imageId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64) || `img-${Date.now()}`;
  const mimeMatch = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,/);
  const mimeType = (mimeMatch?.[1] || 'image/jpeg') as 'image/jpeg' | 'image/png' | 'image/webp';

  if (dataUrl.length > 350000) {
    throw new Error('Image is still too large after compression. Please zoom in slightly or pick a smaller photo.');
  }

  try {
    await setDoc(doc(db, 'productImages', cleanId), {
      dataUrl,
      mimeType,
      altText: altText.trim().slice(0, 120),
      ownerId,
      updatedAt: serverTimestamp(),
    });
    primeImageCache(cleanId, dataUrl);
    return `${UPLOAD_PREFIX}${cleanId}`;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `productImages/${cleanId}`);
  }
}

export async function deleteUploadedImage(imageId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'productImages', imageId));
    evictImageCache(imageId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `productImages/${imageId}`);
  }
}

export interface ImageEditParams {
  zoom: number; // 1 to 3
  panX: number; // -1 to 1
  panY: number; // -1 to 1
  rotation: number; // 0, 90, 180, 270
  brightness: number; // 70 to 130
  contrast: number; // 70 to 130
}

export function renderEditedDataUrl(
  img: HTMLImageElement,
  outputWidth: number,
  outputHeight: number,
  edits: ImageEditParams
): string {
  const canvas = document.createElement('canvas');
  canvas.width = outputWidth;
  canvas.height = outputHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas editing is not supported in this browser.');

  ctx.fillStyle = '#F1F3EE';
  ctx.fillRect(0, 0, outputWidth, outputHeight);

  const isRotated = edits.rotation % 180 !== 0;
  const srcW = isRotated ? img.naturalHeight : img.naturalWidth;
  const srcH = isRotated ? img.naturalWidth : img.naturalHeight;

  const coverScale = Math.max(outputWidth / srcW, outputHeight / srcH);
  const drawScale = coverScale * edits.zoom;
  const drawW = img.naturalWidth * drawScale;
  const drawH = img.naturalHeight * drawScale;

  const maxPanX = Math.max(0, (srcW * drawScale - outputWidth) / 2);
  const maxPanY = Math.max(0, (srcH * drawScale - outputHeight) / 2);

  const offsetX = edits.panX * maxPanX;
  const offsetY = edits.panY * maxPanY;

  ctx.save();
  ctx.filter = `brightness(${edits.brightness}%) contrast(${edits.contrast}%)`;
  ctx.translate(outputWidth / 2 + offsetX, outputHeight / 2 + offsetY);
  ctx.rotate((edits.rotation * Math.PI) / 180);
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  // Step down JPEG quality cleanly to stay under Firestore payload limit
  let quality = 0.84;
  let result = canvas.toDataURL('image/jpeg', quality);
  while (result.length > MAX_DATA_URL_BYTES && quality > 0.35) {
    quality -= 0.08;
    result = canvas.toDataURL('image/jpeg', quality);
  }
  return result;
}

export function estimateDataUrlKB(dataUrl: string): number {
  const base64Len = dataUrl.split(',')[1]?.length || 0;
  return Math.max(1, Math.round((base64Len * 0.75) / 1024));
}

export function useResolvedImageUrl(imageUrl?: string): {
  src: string;
  loading: boolean;
} {
  const isUpload = isUploadedImageRef(imageUrl);
  const imageId = isUpload && imageUrl ? getImageDocId(imageUrl) : '';

  const [resolved, setResolved] = useState<string>(() => {
    if (!imageUrl) return '';
    if (!isUpload) return imageUrl;
    return imageCache.get(imageId) || '';
  });
  const [loading, setLoading] = useState<boolean>(() => {
    if (!isUpload) return false;
    return !imageCache.has(imageId);
  });

  useEffect(() => {
    if (!imageUrl) {
      setResolved('');
      setLoading(false);
      return;
    }
    if (!isUpload) {
      setResolved(imageUrl);
      setLoading(false);
      return;
    }
    const cached = imageCache.get(imageId);
    if (cached) {
      setResolved(cached);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    void fetchUploadedImage(imageId).then((url) => {
      if (!cancelled) {
        setResolved(url);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [imageUrl, isUpload, imageId]);

  return { src: resolved, loading };
}
