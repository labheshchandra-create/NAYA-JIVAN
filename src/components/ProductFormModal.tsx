import { useEffect, useState, type FormEvent } from 'react';
import { SlidersHorizontal, Trash2, Upload, X } from 'lucide-react';
import {
  isUploadedImageRef,
  saveUploadedImage,
  useResolvedImageUrl,
} from '../lib/imageUpload';
import {
  CATEGORIES,
  PRODUCT_IMAGE_PRESETS,
  VALIDATION_LIMITS,
  type ProductCategory,
  type ProductInput,
  type ProductRecord,
} from '../types/store';
import { PhotoEditorModal } from './PhotoEditorModal';
import { ProductArtwork } from './ProductArtwork';

interface ProductFormModalProps {
  open: boolean;
  editingProduct: ProductRecord | null;
  ownerId: string;
  saving: boolean;
  onClose: () => void;
  onSave: (data: ProductInput, existingId?: string) => Promise<void>;
}

export function ProductFormModal({
  open,
  editingProduct,
  ownerId,
  saving,
  onClose,
  onSave,
}: ProductFormModalProps) {
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [sanskritName, setSanskritName] = useState('');
  const [category, setCategory] = useState<ProductCategory>('Classical Herbs');
  const [weight, setWeight] = useState('100 g');
  const [price, setPrice] = useState('450');
  const [salePrice, setSalePrice] = useState('0');
  const [stock, setStock] = useState('20');
  const [description, setDescription] = useState('');
  const [ingredients, setIngredients] = useState('');
  const [usage, setUsage] = useState('');
  const [imageUrl, setImageUrl] = useState<string>(PRODUCT_IMAGE_PRESETS[0].path);
  const [pendingUploadDataUrl, setPendingUploadDataUrl] = useState<string>('');
  const [photoEditorOpen, setPhotoEditorOpen] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [isFeatured, setIsFeatured] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState('');

  const { src: resolvedCurrentSrc } = useResolvedImageUrl(imageUrl);
  const activePreviewUrl = pendingUploadDataUrl || resolvedCurrentSrc || '';

  useEffect(() => {
    if (!open) return;
    setError('');
    setPendingUploadDataUrl('');
    setPhotoEditorOpen(false);
    if (editingProduct) {
      setSku(editingProduct.sku);
      setName(editingProduct.name);
      setSanskritName(editingProduct.sanskritName);
      setCategory(editingProduct.category);
      setWeight(editingProduct.weight);
      setPrice(String(editingProduct.price));
      setSalePrice(String(editingProduct.salePrice));
      setStock(String(editingProduct.stock));
      setDescription(editingProduct.description);
      setIngredients(editingProduct.ingredients);
      setUsage(editingProduct.usage);
      setImageUrl(editingProduct.imageUrl);
      setIsFeatured(editingProduct.isFeatured);
      setIsActive(editingProduct.isActive);
    } else {
      setSku(`NJ-${Math.floor(100 + Math.random() * 899)}`);
      setName('');
      setSanskritName('');
      setCategory('Classical Herbs');
      setWeight('100 g');
      setPrice('');
      setSalePrice('0');
      setStock('10');
      setDescription('');
      setIngredients('');
      setUsage('');
      setImageUrl('');
      setIsFeatured(false);
      setIsActive(true);
    }
  }, [open, editingProduct]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanSku = sku.trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, VALIDATION_LIMITS.skuMax);
    const cleanName = name.trim().slice(0, VALIDATION_LIMITS.nameMax);
    const numPrice = Math.round(Number(price));
    const numSalePrice = Math.round(Number(salePrice) || 0);
    const numStock = Math.round(Number(stock));

    if (!cleanSku) {
      setError('SKU is required (letters, numbers, hyphen, or underscore).');
      return;
    }
    if (cleanName.length < VALIDATION_LIMITS.nameMin) {
      setError('Product name must be at least 2 characters.');
      return;
    }
    if (!Number.isFinite(numPrice) || numPrice <= 0 || numPrice > 1000000) {
      setError('MRP price must be between 1 and 1,000,000.');
      return;
    }
    if (!Number.isFinite(numSalePrice) || numSalePrice < 0 || numSalePrice > numPrice) {
      setError('Sale price must be 0 (no discount) or less than/equal to MRP.');
      return;
    }
    if (!Number.isFinite(numStock) || numStock < 0 || numStock > 100000) {
      setError('Stock must be a valid non-negative integer.');
      return;
    }

    let finalImageUrl = imageUrl.trim().slice(0, VALIDATION_LIMITS.imageUrlMax);
    if (pendingUploadDataUrl) {
      setUploadingPhoto(true);
      try {
        const targetId = editingProduct?.id
          ? `prod-${editingProduct.id}`
          : `prod-${cleanSku.toLowerCase()}-${Date.now()}`;
        finalImageUrl = await saveUploadedImage(
          targetId,
          pendingUploadDataUrl,
          cleanName,
          ownerId
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to upload product photo.');
        setUploadingPhoto(false);
        return;
      } finally {
        setUploadingPhoto(false);
      }
    }

    await onSave(
      {
        sku: cleanSku,
        name: cleanName,
        sanskritName: sanskritName.trim().slice(0, VALIDATION_LIMITS.sanskritMax),
        category,
        weight: weight.trim().slice(0, VALIDATION_LIMITS.weightMax) || '100 g',
        price: numPrice,
        salePrice: numSalePrice,
        stock: numStock,
        description: description.trim().slice(0, VALIDATION_LIMITS.descMax),
        ingredients: ingredients.trim().slice(0, VALIDATION_LIMITS.ingredientsMax),
        usage: usage.trim().slice(0, VALIDATION_LIMITS.usageMax),
        imageUrl: finalImageUrl,
        isFeatured,
        isActive,
      },
      editingProduct?.id
    );
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label={editingProduct ? 'Edit product' : 'Add new product'}
        onClick={onClose}
      >
        <form
          onSubmit={handleSubmit}
          onClick={(e) => e.stopPropagation()}
          className="bg-white border border-[#E0E5DC] max-w-2xl w-full my-auto max-h-[92vh] flex flex-col"
        >
          <div className="px-6 h-14 border-b border-[#E0E5DC] flex items-center justify-between shrink-0">
            <h2 className="font-display text-2xl font-semibold text-[#18221D]">
              {editingProduct ? 'Edit Product' : 'Add Naya Jeevan Product'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close form"
              className="p-1.5 text-[#526058] hover:text-[#18221D] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-6 overflow-y-auto space-y-5 text-sm">
            {error && (
              <div className="p-3 bg-[#FEF3F2] border border-[#FECDCA] text-xs text-[#B42318]">
                {error}
              </div>
            )}

            {/* Photo Upload & Live Edit Section */}
            <div className="p-4 bg-[#F8F9F7] border border-[#E0E5DC] flex flex-col sm:flex-row gap-4">
              <div className="w-full sm:w-44 aspect-[4/3] bg-[#EEF1EB] overflow-hidden shrink-0 border border-[#E0E5DC]">
                {pendingUploadDataUrl ? (
                  <img
                    src={pendingUploadDataUrl}
                    alt="Edited product preview"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ProductArtwork
                    imageUrl={imageUrl}
                    name={name || 'Naya Jeevan'}
                    sanskritName={sanskritName}
                    category={category}
                    weight={weight}
                  />
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-3">
                <div>
                  <p className="text-xs font-semibold text-[#18221D]">Product Photo</p>
                  <p className="text-xs text-[#526058] mt-0.5">
                    {pendingUploadDataUrl
                      ? 'New edited photo ready — click Save to apply.'
                      : isUploadedImageRef(imageUrl)
                        ? 'Custom uploaded photo active.'
                        : 'Upload from phone/computer, edit/crop, or choose a preset.'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPhotoEditorOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {activePreviewUrl ? 'Change / Upload Photo' : 'Upload Photo'}
                  </button>
                  {activePreviewUrl && (
                    <button
                      type="button"
                      onClick={() => setPhotoEditorOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#D4DBD0] bg-white text-[#18221D] hover:bg-[#F1F3EE] cursor-pointer whitespace-nowrap"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      Crop / Edit
                    </button>
                  )}
                  {(activePreviewUrl || imageUrl) && (
                    <button
                      type="button"
                      onClick={() => {
                        setPendingUploadDataUrl('');
                        setImageUrl('');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#B42318] border border-[#FECDCA] bg-white hover:bg-[#FEF3F2] cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {PRODUCT_IMAGE_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setPendingUploadDataUrl('');
                        setImageUrl(preset.path);
                      }}
                      className={`px-2.5 py-1 text-[11px] border transition-colors cursor-pointer whitespace-nowrap ${
                        !pendingUploadDataUrl && imageUrl === preset.path
                          ? 'border-[#1F4A38] bg-[#EEF4F0] text-[#1F4A38] font-medium'
                          : 'border-[#D4DBD0] bg-white text-[#526058] hover:text-[#18221D]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="pf-name" className="block text-xs font-medium text-[#18221D] mb-1">
                  Product Name *
                </label>
                <input
                  id="pf-name"
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.nameMax}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Naya Jeevan Ashwagandha Churna"
                  className="w-full h-10 px-3 border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38]"
                />
              </div>
              <div>
                <label htmlFor="pf-sku" className="block text-xs font-medium text-[#18221D] mb-1">
                  SKU Code *
                </label>
                <input
                  id="pf-sku"
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.skuMax}
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  className="w-full h-10 px-3 border border-[#D4DBD0] font-mono-nums focus:outline-none focus:border-[#1F4A38]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="pf-sanskrit" className="block text-xs font-medium text-[#18221D] mb-1">
                  Sanskrit / Botanical Name
                </label>
                <input
                  id="pf-sanskrit"
                  type="text"
                  maxLength={VALIDATION_LIMITS.sanskritMax}
                  value={sanskritName}
                  onChange={(e) => setSanskritName(e.target.value)}
                  placeholder="Withania somnifera"
                  className="w-full h-10 px-3 border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38]"
                />
              </div>
              <div>
                <label htmlFor="pf-category" className="block text-xs font-medium text-[#18221D] mb-1">
                  Category
                </label>
                <select
                  id="pf-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ProductCategory)}
                  className="w-full h-10 px-3 border border-[#D4DBD0] bg-white focus:outline-none focus:border-[#1F4A38]"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="pf-weight" className="block text-xs font-medium text-[#18221D] mb-1">
                  Net Weight / Volume
                </label>
                <input
                  id="pf-weight"
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.weightMax}
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  placeholder="100 g"
                  className="w-full h-10 px-3 border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38]"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div>
                <label htmlFor="pf-price" className="block text-xs font-medium text-[#18221D] mb-1">
                  MRP (₹) *
                </label>
                <input
                  id="pf-price"
                  type="number"
                  required
                  min={1}
                  max={1000000}
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="w-full h-10 px-3 border border-[#D4DBD0] font-mono-nums focus:outline-none focus:border-[#1F4A38]"
                />
              </div>
              <div>
                <label htmlFor="pf-sale" className="block text-xs font-medium text-[#18221D] mb-1">
                  Sale Price (₹, 0 = none)
                </label>
                <input
                  id="pf-sale"
                  type="number"
                  min={0}
                  max={1000000}
                  value={salePrice}
                  onChange={(e) => setSalePrice(e.target.value)}
                  className="w-full h-10 px-3 border border-[#D4DBD0] font-mono-nums focus:outline-none focus:border-[#1F4A38]"
                />
              </div>
              <div>
                <label htmlFor="pf-stock" className="block text-xs font-medium text-[#18221D] mb-1">
                  Stock Units *
                </label>
                <input
                  id="pf-stock"
                  type="number"
                  required
                  min={0}
                  max={100000}
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  className="w-full h-10 px-3 border border-[#D4DBD0] font-mono-nums focus:outline-none focus:border-[#1F4A38]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="pf-desc" className="block text-xs font-medium text-[#18221D] mb-1">
                Description
              </label>
              <textarea
                id="pf-desc"
                rows={3}
                maxLength={VALIDATION_LIMITS.descMax}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Formulation origin, traditional benefits, and texture."
                className="w-full px-3 py-2 border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38] resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pf-ing" className="block text-xs font-medium text-[#18221D] mb-1">
                  Ingredients
                </label>
                <textarea
                  id="pf-ing"
                  rows={2}
                  maxLength={VALIDATION_LIMITS.ingredientsMax}
                  value={ingredients}
                  onChange={(e) => setIngredients(e.target.value)}
                  className="w-full px-3 py-2 border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38] resize-none"
                />
              </div>
              <div>
                <label htmlFor="pf-usage" className="block text-xs font-medium text-[#18221D] mb-1">
                  Traditional Usage
                </label>
                <textarea
                  id="pf-usage"
                  rows={2}
                  maxLength={VALIDATION_LIMITS.usageMax}
                  value={usage}
                  onChange={(e) => setUsage(e.target.value)}
                  className="w-full px-3 py-2 border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38] resize-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="pf-url" className="block text-xs font-medium text-[#18221D] mb-1">
                Or Paste Custom Image URL
              </label>
              <input
                id="pf-url"
                type="text"
                maxLength={VALIDATION_LIMITS.imageUrlMax}
                value={isUploadedImageRef(imageUrl) ? '' : imageUrl}
                onChange={(e) => {
                  setPendingUploadDataUrl('');
                  setImageUrl(e.target.value);
                }}
                placeholder="https://... (optional if uploading from device)"
                className="w-full h-9 px-3 text-xs border border-[#D4DBD0] font-mono-nums focus:outline-none focus:border-[#1F4A38]"
              />
            </div>

            <div className="flex flex-wrap gap-6 pt-1">
              <label className="inline-flex items-center gap-2 text-sm text-[#18221D] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="accent-[#1F4A38] w-4 h-4"
                />
                Visible on storefront
              </label>
              <label className="inline-flex items-center gap-2 text-sm text-[#18221D] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isFeatured}
                  onChange={(e) => setIsFeatured(e.target.checked)}
                  className="accent-[#1F4A38] w-4 h-4"
                />
                Featured item
              </label>
            </div>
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
              type="submit"
              disabled={saving || uploadingPhoto}
              className="px-5 py-2 text-sm font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {uploadingPhoto
                ? 'Uploading Photo...'
                : saving
                  ? 'Saving...'
                  : editingProduct
                    ? 'Save Changes'
                    : 'Create Product'}
            </button>
          </div>
        </form>
      </div>

      <PhotoEditorModal
        open={photoEditorOpen}
        title="Upload & Edit Product Photo"
        initialSrc={activePreviewUrl}
        aspectWidth={800}
        aspectHeight={600}
        onClose={() => setPhotoEditorOpen(false)}
        onApply={(dataUrl) => {
          setPendingUploadDataUrl(dataUrl);
          setPhotoEditorOpen(false);
        }}
      />
    </>
  );
}
