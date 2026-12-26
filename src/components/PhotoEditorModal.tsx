import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { RotateCw, Upload, X } from 'lucide-react';
import {
  estimateDataUrlKB,
  renderEditedDataUrl,
  type ImageEditParams,
} from '../lib/imageUpload';

interface PhotoEditorModalProps {
  open: boolean;
  title: string;
  initialSrc?: string;
  aspectWidth: number;
  aspectHeight: number;
  saving?: boolean;
  onClose: () => void;
  onApply: (dataUrl: string) => Promise<void> | void;
}

const DEFAULT_EDITS: ImageEditParams = {
  zoom: 1,
  panX: 0,
  panY: 0,
  rotation: 0,
  brightness: 100,
  contrast: 100,
};

export function PhotoEditorModal({
  open,
  title,
  initialSrc = '',
  aspectWidth,
  aspectHeight,
  saving = false,
  onClose,
  onApply,
}: PhotoEditorModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [sourceUrl, setSourceUrl] = useState(initialSrc);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [edits, setEdits] = useState<ImageEditParams>(DEFAULT_EDITS);
  const [previewUrl, setPreviewUrl] = useState('');
  const [loadError, setLoadError] = useState('');
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSourceUrl(initialSrc);
    setEdits(DEFAULT_EDITS);
    setLoadError('');
    setPreviewUrl('');
  }, [open, initialSrc]);

  useEffect(() => {
    if (!open || !sourceUrl) {
      setImgEl(null);
      setPreviewUrl('');
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!cancelled) {
        setLoadError('');
        setImgEl(img);
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        setImgEl(null);
        setLoadError('Could not load this image for editing. Please choose a photo file from your device.');
      }
    };
    img.src = sourceUrl;

    return () => {
      cancelled = true;
    };
  }, [open, sourceUrl]);

  useEffect(() => {
    if (!imgEl) {
      setPreviewUrl('');
      return;
    }
    try {
      const url = renderEditedDataUrl(imgEl, aspectWidth, aspectHeight, edits);
      setPreviewUrl(url);
    } catch {
      setLoadError('Unable to edit this external image due to browser security. Please upload a local photo.');
    }
  }, [imgEl, aspectWidth, aspectHeight, edits]);

  if (!open) return null;

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setLoadError('Please select a valid image file (JPG, PNG, or WebP).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSourceUrl(reader.result);
        setEdits(DEFAULT_EDITS);
        setLoadError('');
      }
    };
    reader.onerror = () => {
      setLoadError('Could not read the selected file.');
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (!previewUrl) return;
    setApplying(true);
    try {
      await onApply(previewUrl);
    } finally {
      setApplying(false);
    }
  };

  const previewKB = previewUrl ? estimateDataUrlKB(previewUrl) : 0;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#E0E5DC] max-w-2xl w-full my-auto flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 h-14 border-b border-[#E0E5DC] flex items-center justify-between shrink-0">
          <h2 className="font-display text-2xl font-semibold text-[#18221D]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close photo editor"
            className="p-1.5 text-[#526058] hover:text-[#18221D] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border border-[#1F4A38] text-[#1F4A38] hover:bg-[#F1F3EE] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {sourceUrl ? 'Choose Different Photo' : 'Upload Photo from Device'}
            </button>
            {previewUrl && (
              <span className="font-mono-nums text-xs text-[#526058]">
                {aspectWidth}×{aspectHeight}px · {previewKB} KB
              </span>
            )}
          </div>

          {loadError && (
            <div className="p-3 bg-[#FEF3F2] border border-[#FECDCA] text-xs text-[#B42318]">
              {loadError}
            </div>
          )}

          {/* Preview Frame */}
          <div
            className="w-full bg-[#F1F3EE] border border-[#E0E5DC] overflow-hidden flex items-center justify-center"
            style={{ aspectRatio: `${aspectWidth} / ${aspectHeight}` }}
          >
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Edited preview"
                className="w-full h-full object-cover"
              />
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex flex-col items-center gap-2 text-[#526058] hover:text-[#18221D] p-8 cursor-pointer"
              >
                <Upload className="w-6 h-6" />
                <span className="text-sm font-medium">Select a photo from gallery or computer</span>
                <span className="text-xs">Supports JPG, PNG, and WebP</span>
              </button>
            )}
          </div>

          {/* Controls */}
          {imgEl && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 text-xs">
              <div>
                <div className="flex justify-between mb-1">
                  <label htmlFor="pe-zoom" className="font-medium text-[#18221D]">
                    Zoom
                  </label>
                  <span className="font-mono-nums text-[#526058]">{edits.zoom.toFixed(1)}×</span>
                </div>
                <input
                  id="pe-zoom"
                  type="range"
                  min={1}
                  max={3}
                  step={0.05}
                  value={edits.zoom}
                  onChange={(e) => setEdits((p) => ({ ...p, zoom: Number(e.target.value) }))}
                  className="w-full accent-[#1F4A38]"
                />
              </div>

              <div className="flex items-end gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setEdits((p) => ({ ...p, rotation: (p.rotation + 90) % 360 }))
                  }
                  className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 border border-[#D4DBD0] text-[#18221D] hover:bg-[#F1F3EE] cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  Rotate 90°
                </button>
                <button
                  type="button"
                  onClick={() => setEdits(DEFAULT_EDITS)}
                  className="px-4 h-9 border border-[#D4DBD0] text-[#526058] hover:text-[#18221D] cursor-pointer"
                >
                  Reset
                </button>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <label htmlFor="pe-panx" className="font-medium text-[#18221D]">
                    Horizontal Position
                  </label>
                  <span className="font-mono-nums text-[#526058]">{Math.round(edits.panX * 100)}%</span>
                </div>
                <input
                  id="pe-panx"
                  type="range"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={edits.panX}
                  onChange={(e) => setEdits((p) => ({ ...p, panX: Number(e.target.value) }))}
                  className="w-full accent-[#1F4A38]"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <label htmlFor="pe-pany" className="font-medium text-[#18221D]">
                    Vertical Position
                  </label>
                  <span className="font-mono-nums text-[#526058]">{Math.round(edits.panY * 100)}%</span>
                </div>
                <input
                  id="pe-pany"
                  type="range"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={edits.panY}
                  onChange={(e) => setEdits((p) => ({ ...p, panY: Number(e.target.value) }))}
                  className="w-full accent-[#1F4A38]"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <label htmlFor="pe-bright" className="font-medium text-[#18221D]">
                    Brightness
                  </label>
                  <span className="font-mono-nums text-[#526058]">{edits.brightness}%</span>
                </div>
                <input
                  id="pe-bright"
                  type="range"
                  min={70}
                  max={130}
                  step={2}
                  value={edits.brightness}
                  onChange={(e) => setEdits((p) => ({ ...p, brightness: Number(e.target.value) }))}
                  className="w-full accent-[#1F4A38]"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <label htmlFor="pe-contrast" className="font-medium text-[#18221D]">
                    Contrast
                  </label>
                  <span className="font-mono-nums text-[#526058]">{edits.contrast}%</span>
                </div>
                <input
                  id="pe-contrast"
                  type="range"
                  min={70}
                  max={130}
                  step={2}
                  value={edits.contrast}
                  onChange={(e) => setEdits((p) => ({ ...p, contrast: Number(e.target.value) }))}
                  className="w-full accent-[#1F4A38]"
                />
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-[#E0E5DC] bg-[#F8F9F7] flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium border border-[#D4DBD0] bg-white text-[#18221D] hover:bg-[#F1F3EE] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!previewUrl || applying || saving}
            onClick={handleSave}
            className="px-5 py-2 text-sm font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {applying || saving ? 'Saving Photo...' : 'Use This Photo'}
          </button>
        </div>
      </div>
    </div>
  );
}
