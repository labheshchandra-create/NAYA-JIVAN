import { useState } from 'react';
import { Menu, ShoppingBag, X } from 'lucide-react';

interface StoreHeaderProps {
  storeName: string;
  bannerText: string;
  bannerActive: boolean;
  bagCount: number;
  activeView: 'store' | 'owner';
  customerSignedIn: boolean;
  onOpenBag: () => void;
  onOpenAccount: () => void;
  onNavigateOwner: () => void;
  onNavigateStore: (sectionId?: string) => void;
}

export function StoreHeader({
  storeName,
  bannerText,
  bannerActive,
  bagCount,
  activeView,
  customerSignedIn,
  onOpenBag,
  onOpenAccount,
  onNavigateOwner,
  onNavigateStore,
}: StoreHeaderProps) {
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const showBanner = activeView === 'store' && bannerActive && bannerText.trim().length > 0 && !bannerDismissed;

  const handleLink = (sectionId?: string) => {
    setMobileMenuOpen(false);
    onNavigateStore(sectionId);
  };

  return (
    <div className="sticky top-0 z-40">
      {showBanner && (
        <div className="bg-[#1F4A38] text-white h-9 px-4 flex items-center justify-center relative text-xs tracking-wide">
          <p className="truncate max-w-[85vw]">{bannerText}</p>
          <button
            type="button"
            onClick={() => setBannerDismissed(true)}
            aria-label="Dismiss announcement"
            className="absolute right-3 p-1 text-white/80 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <header className="bg-[#F8F9F7]/95 backdrop-blur-sm border-b border-[#E0E5DC]">
        <div className="max-w-7xl mx-auto px-5 md:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text wordmark */}
          <button
            type="button"
            onClick={() => handleLink()}
            className="font-display text-2xl font-semibold tracking-tight text-[#18221D] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A38]"
          >
            {storeName}
          </button>

          {/* Zone 2: 4 clean single-line text nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#526058]"
          >
            <button
              type="button"
              onClick={() => handleLink('collection')}
              className="hover:text-[#18221D] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Collection
            </button>
            <button
              type="button"
              onClick={() => handleLink('categories')}
              className="hover:text-[#18221D] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Categories
            </button>
            <button
              type="button"
              onClick={onOpenAccount}
              className="hover:text-[#18221D] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {customerSignedIn ? 'My Orders' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigateOwner();
              }}
              className={`hover:text-[#18221D] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'owner' ? 'text-[#1F4A38] font-semibold underline underline-offset-4' : ''
              }`}
            >
              Owner&apos;s Corner
            </button>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenBag}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A38] focus-visible:ring-offset-2"
            >
              <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="tabular-nums">Bag ({bagCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 text-[#18221D] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[#E0E5DC] bg-white px-5 py-4 flex flex-col gap-3 text-sm font-medium text-[#18221D]">
            <button
              type="button"
              onClick={() => handleLink('collection')}
              className="text-left py-2 border-b border-[#F1F3EE] cursor-pointer"
            >
              Collection
            </button>
            <button
              type="button"
              onClick={() => handleLink('categories')}
              className="text-left py-2 border-b border-[#F1F3EE] cursor-pointer"
            >
              Categories
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenAccount();
              }}
              className="text-left py-2 border-b border-[#F1F3EE] cursor-pointer"
            >
              {customerSignedIn ? 'My Orders' : 'Sign In with Google'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigateOwner();
              }}
              className="text-left py-2 text-[#1F4A38] font-semibold cursor-pointer"
            >
              Owner&apos;s Corner
            </button>
          </div>
        )}
      </header>
    </div>
  );
}
