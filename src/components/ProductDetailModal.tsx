import { useEffect, useState } from 'react';
import { MessageCircle, Minus, Plus, X } from 'lucide-react';
import {
  buildWhatsAppUrl,
  formatINR,
  getDiscountPercent,
  getEffectivePrice,
  type ProductRecord,
} from '../types/store';
import { ProductArtwork } from './ProductArtwork';

interface ProductDetailModalProps {
  product: ProductRecord | null;
  storeName: string;
  contactPhone: string;
  onClose: () => void;
  onAddToBag: (product: ProductRecord, quantity: number) => void;
}

export function ProductDetailModal({
  product,
  storeName,
  contactPhone,
  onClose,
  onAddToBag,
}: ProductDetailModalProps) {
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    setQuantity(1);
  }, [product?.id]);

  useEffect(() => {
    if (!product) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [product, onClose]);

  if (!product) return null;

  const effectivePrice = getEffectivePrice(product);
  const discountPct = getDiscountPercent(product);
  const outOfStock = product.stock <= 0;
  const whatsappUrl = buildWhatsAppUrl(
    contactPhone,
    `Hello ${storeName}, I would like to enquire about ${product.name} (${product.weight}, ${formatINR(effectivePrice)}).`
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 md:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-title"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#E0E5DC] max-w-4xl w-full grid grid-cols-1 md:grid-cols-2 overflow-hidden my-auto max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Image column */}
        <div className="aspect-[4/3] md:aspect-auto md:min-h-[460px] bg-[#EEF1EB] relative">
          <ProductArtwork
            imageUrl={product.imageUrl}
            name={product.name}
            sanskritName={product.sanskritName}
            category={product.category}
            weight={product.weight}
          />
        </div>

        {/* Contiguous purchase module */}
        <div className="p-6 md:p-8 flex flex-col overflow-y-auto">
          <div className="flex items-start justify-between gap-4">
            <div className="text-xs text-[#526058] flex items-center gap-2">
              <span>{product.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-nums">{product.weight}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close product details"
              className="p-1.5 text-[#526058] hover:text-[#18221D] cursor-pointer -mr-1.5 -mt-1.5"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <h2 id="pdp-title" className="font-display text-3xl md:text-4xl font-semibold text-[#18221D] mt-3 leading-tight">
            {product.name}
          </h2>
          {product.sanskritName && (
            <p className="font-display italic text-lg text-[#526058] mt-1">
              {product.sanskritName}
            </p>
          )}

          <div className="mt-5 pb-5 border-b border-[#E0E5DC] flex items-baseline gap-3">
            <span className="font-mono-nums text-2xl font-medium text-[#18221D]">
              {formatINR(effectivePrice)}
            </span>
            {discountPct > 0 && (
              <>
                <span className="font-mono-nums text-sm text-[#526058] line-through">
                  {formatINR(product.price)}
                </span>
                <span className="text-xs font-medium text-[#9A6B25]">
                  Save {discountPct}%
                </span>
              </>
            )}
            <span className="ml-auto text-xs text-[#526058] tabular-nums">
              {outOfStock ? 'Out of stock' : `${product.stock} available`}
            </span>
          </div>

          <p className="text-sm text-[#39453E] leading-relaxed mt-5">
            {product.description}
          </p>

          <div className="mt-6 flex items-center gap-3">
            <div className="flex items-center border border-[#D4DBD0] h-11">
              <button
                type="button"
                disabled={quantity <= 1 || outOfStock}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="px-3 h-full text-[#18221D] hover:bg-[#F1F3EE] disabled:opacity-40 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-10 text-center font-mono-nums text-sm">{quantity}</span>
              <button
                type="button"
                disabled={outOfStock || quantity >= product.stock}
                onClick={() => setQuantity((q) => Math.min(product.stock, q + 1))}
                aria-label="Increase quantity"
                className="px-3 h-full text-[#18221D] hover:bg-[#F1F3EE] disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            <button
              type="button"
              disabled={outOfStock}
              onClick={() => {
                onAddToBag(product, quantity);
                onClose();
              }}
              className="flex-1 h-11 px-6 text-sm font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] disabled:bg-[#9BA59E] transition-colors cursor-pointer whitespace-nowrap"
            >
              {outOfStock ? 'Currently Unavailable' : `Add to Bag · ${formatINR(effectivePrice * quantity)}`}
            </button>
          </div>

          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 w-full h-10 inline-flex items-center justify-center gap-2 text-xs font-medium text-[#1F4A38] border border-[#1F4A38] hover:bg-[#EEF4F0] transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Order / Ask on WhatsApp</span>
            </a>
          )}

          <div className="mt-7 pt-5 border-t border-[#E0E5DC] space-y-4 text-sm">
            {product.ingredients && (
              <div>
                <h3 className="text-xs font-semibold text-[#18221D] mb-1">Key Ingredients</h3>
                <p className="text-[#526058] leading-relaxed">{product.ingredients}</p>
              </div>
            )}
            {product.usage && (
              <div>
                <h3 className="text-xs font-semibold text-[#18221D] mb-1">Traditional Usage</h3>
                <p className="text-[#526058] leading-relaxed">{product.usage}</p>
              </div>
            )}
            <div className="text-xs text-[#526058] pt-1">
              SKU <span className="font-mono-nums text-[#18221D]">{product.sku}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
