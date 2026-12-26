import { useEffect, useState } from 'react';
import { Leaf } from 'lucide-react';
import { useResolvedImageUrl } from '../lib/imageUpload';
import type { ProductCategory } from '../types/store';

interface ProductArtworkProps {
  imageUrl?: string;
  name: string;
  sanskritName?: string;
  category: ProductCategory | string;
  weight?: string;
  className?: string;
}

export function ProductArtwork({
  imageUrl,
  name,
  sanskritName,
  category,
  weight,
  className = '',
}: ProductArtworkProps) {
  const { src, loading } = useResolvedImageUrl(imageUrl);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (loading) {
    return (
      <div className={`w-full h-full bg-[#EEF1EB] animate-pulse ${className}`} />
    );
  }

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  return (
    <div
      className={`w-full h-full flex flex-col items-center justify-center bg-[#EEF1EB] text-[#18221D] p-6 text-center select-none ${className}`}
    >
      <div className="w-full h-full border border-[#D4DBD0] flex flex-col items-center justify-between py-6 px-5 bg-[#F8F9F7]/70">
        <span className="text-[11px] tracking-[0.12em] text-[#526058] uppercase">
          {category}
        </span>
        <div className="flex flex-col items-center gap-2.5 my-auto">
          <Leaf className="w-5 h-5 text-[#1F4A38] stroke-[1.5]" aria-hidden="true" />
          <p className="font-display text-2xl font-semibold leading-tight text-[#18221D] max-w-[20ch]">
            {name}
          </p>
          {sanskritName ? (
            <p className="font-display italic text-sm text-[#526058]">
              {sanskritName}
            </p>
          ) : null}
        </div>
        <span className="font-mono-nums text-xs text-[#526058]">
          {weight || 'Naya Jeevan'}
        </span>
      </div>
    </div>
  );
}
