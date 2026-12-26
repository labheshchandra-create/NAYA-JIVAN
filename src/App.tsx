import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Lock, MessageCircle, Phone, Search } from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { auth, db } from './lib/firebase';
import { fetchUploadedImage, HERO_IMAGE_DOC_ID } from './lib/imageUpload';
import {
  buildTelUrl,
  buildWhatsAppUrl,
  CATEGORIES,
  DEFAULT_STORE_SETTINGS,
  formatINR,
  getDiscountPercent,
  getEffectivePrice,
  HERO_IMAGE_PATH,
  type CartItem,
  type ProductRecord,
  type StoreSettings,
} from './types/store';
import { StoreHeader } from './components/StoreHeader';
import { ProductArtwork } from './components/ProductArtwork';
import { ProductDetailModal } from './components/ProductDetailModal';
import { CartDrawer } from './components/CartDrawer';
import { CustomerAccountDrawer } from './components/CustomerAccountDrawer';
import { OwnersCorner } from './components/OwnersCorner';

type SortOption = 'featured' | 'price-asc' | 'price-desc' | 'on-sale';

const BAG_STORAGE_KEY = 'naya_jeevan_bag_v1';

export default function App() {
  const [activeView, setActiveView] = useState<'store' | 'owner'>('store');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [storeSettings, setStoreSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [catalog, setCatalog] = useState<ProductRecord[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [sortBy, setSortBy] = useState<SortOption>('featured');

  // Interactive panels
  const [selectedProduct, setSelectedProduct] = useState<ProductRecord | null>(null);
  const [bagOpen, setBagOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [addedNotice, setAddedNotice] = useState('');
  const [heroImageSrc, setHeroImageSrc] = useState<string>(HERO_IMAGE_PATH);
  const [heroImgError, setHeroImgError] = useState(false);

  const [bag, setBag] = useState<CartItem[]>(() => {
    try {
      const saved = window.localStorage.getItem(BAG_STORAGE_KEY);
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(BAG_STORAGE_KEY, JSON.stringify(bag));
    } catch {
      // ignore storage quota issues
    }
  }, [bag]);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const loadPublicStorefront = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const [settingsSnap, productsSnap, customHeroData] = await Promise.all([
        getDoc(doc(db, 'storeSettings', 'main')).catch(() => null),
        getDocs(
          query(collection(db, 'products'), where('isActive', '==', true), limit(60))
        ).catch(() => null),
        fetchUploadedImage(HERO_IMAGE_DOC_ID).catch(() => ''),
      ]);

      if (customHeroData) {
        setHeroImageSrc(customHeroData);
        setHeroImgError(false);
      }

      if (settingsSnap && settingsSnap.exists()) {
        const data = settingsSnap.data() as StoreSettings;
        const normalizedName =
          !data.storeName?.trim() || data.storeName.trim() === 'Naya Jeevan'
            ? DEFAULT_STORE_SETTINGS.storeName
            : data.storeName;
        const normalizedTagline = data.tagline
          ? data.tagline.replace(/Naya Jeevan/g, 'Nya Jiwan')
          : DEFAULT_STORE_SETTINGS.tagline;
        setStoreSettings({
          ...DEFAULT_STORE_SETTINGS,
          ...data,
          storeName: normalizedName,
          tagline: normalizedTagline,
          contactPhone: data.contactPhone?.trim() || DEFAULT_STORE_SETTINGS.contactPhone,
        });
      }

      if (productsSnap && productsSnap.docs.length > 0) {
        const liveItems: ProductRecord[] = productsSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ProductRecord, 'id'>),
        }));
        setCatalog(liveItems);
      } else {
        setCatalog([]);
      }
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPublicStorefront();
  }, [loadPublicStorefront]);

  const handleAddToBag = (product: ProductRecord, qty = 1) => {
    if (product.stock <= 0) return;
    const effectivePrice = getEffectivePrice(product);
    setBag((prev) => {
      const existing = prev.find((item) => item.productId === product.id);
      if (existing) {
        return prev.map((item) =>
          item.productId === product.id
            ? {
                ...item,
                quantity: Math.min(product.stock, item.quantity + qty),
                unitPrice: effectivePrice,
                mrp: product.price,
                maxStock: product.stock,
              }
            : item
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          weight: product.weight,
          imageUrl: product.imageUrl,
          category: product.category,
          unitPrice: effectivePrice,
          mrp: product.price,
          quantity: Math.min(product.stock, qty),
          maxStock: product.stock,
        },
      ];
    });
    setAddedNotice(`${product.name} added to bag`);
    window.setTimeout(() => setAddedNotice(''), 2400);
  };

  const handleUpdateQty = (productId: string, delta: number) => {
    setBag((prev) =>
      prev
        .map((item) =>
          item.productId === productId
            ? { ...item, quantity: Math.min(item.maxStock, item.quantity + delta) }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveItem = (productId: string) => {
    setBag((prev) => prev.filter((item) => item.productId !== productId));
  };

  const handleClearBag = () => setBag([]);

  const handleNavigateStore = (sectionId?: string) => {
    setActiveView('store');
    if (sectionId) {
      window.setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 40);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const bagCount = bag.reduce((sum, item) => sum + item.quantity, 0);

  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = catalog.filter((product) => {
      const catMatch = selectedCategory === 'All' || product.category === selectedCategory;
      const saleMatch = sortBy !== 'on-sale' || getDiscountPercent(product) > 0;
      const searchMatch =
        !q ||
        product.name.toLowerCase().includes(q) ||
        product.sanskritName.toLowerCase().includes(q) ||
        product.category.toLowerCase().includes(q) ||
        product.ingredients.toLowerCase().includes(q);
      return catMatch && saleMatch && searchMatch;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'price-asc') return getEffectivePrice(a) - getEffectivePrice(b);
      if (sortBy === 'price-desc') return getEffectivePrice(b) - getEffectivePrice(a);
      if (sortBy === 'on-sale') return getDiscountPercent(b) - getDiscountPercent(a);
      return Number(b.isFeatured) - Number(a.isFeatured);
    });
  }, [catalog, searchQuery, selectedCategory, sortBy]);

  const availableCategories = useMemo(() => {
    const present = new Set(catalog.map((p) => p.category));
    return ['All', ...CATEGORIES.filter((c) => present.has(c))];
  }, [catalog]);

  const contactTelUrl = buildTelUrl(storeSettings.contactPhone);
  const contactWhatsAppUrl = buildWhatsAppUrl(
    storeSettings.contactPhone,
    `Hello ${storeSettings.storeName}, I would like to enquire about your Ayurvedic products.`
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9F7] text-[#18221D]">
      <StoreHeader
        storeName={storeSettings.storeName}
        bannerText={storeSettings.bannerText}
        bannerActive={storeSettings.bannerActive}
        bagCount={bagCount}
        activeView={activeView}
        customerSignedIn={Boolean(user)}
        onOpenBag={() => setBagOpen(true)}
        onOpenAccount={() => setAccountOpen(true)}
        onNavigateOwner={() => {
          setActiveView('owner');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onNavigateStore={handleNavigateStore}
      />

      {addedNotice && (
        <div
          className={`fixed right-5 z-40 bg-[#1F4A38] text-white px-4 py-2.5 text-xs font-medium flex items-center gap-2 shadow-sm ${
            activeView === 'store' && contactWhatsAppUrl ? 'bottom-20' : 'bottom-5'
          }`}
        >
          <Check className="w-3.5 h-3.5" />
          <span>{addedNotice}</span>
          <button
            type="button"
            onClick={() => setBagOpen(true)}
            className="underline ml-2 cursor-pointer"
          >
            View Bag
          </button>
        </div>
      )}

      {activeView === 'store' && contactWhatsAppUrl && (
        <a
          href={contactWhatsAppUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Chat with ${storeSettings.storeName} on WhatsApp`}
          className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 px-4 h-11 bg-[#1F4A38] text-white text-xs font-medium border border-[#17382A] hover:bg-[#17382A] transition-colors shadow-sm"
        >
          <MessageCircle className="w-4 h-4 shrink-0" />
          <span>WhatsApp</span>
        </a>
      )}

      {activeView === 'owner' ? (
        <OwnersCorner
          user={user}
          authReady={authReady}
          storeSettings={storeSettings}
          heroImageSrc={heroImageSrc}
          onHeroImageChanged={(nextSrc) => {
            setHeroImageSrc(nextSrc);
            setHeroImgError(false);
          }}
          onSettingsUpdated={(next) => setStoreSettings(next)}
          onProductsChanged={loadPublicStorefront}
          onExit={() => handleNavigateStore()}
        />
      ) : (
        <main className="flex-1">
          {/* 1. HERO SECTION — balanced 2-column split */}
          <section className="max-w-7xl mx-auto px-5 md:px-8 pt-10 pb-14 md:pt-14 md:pb-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
              <div className="lg:col-span-5 flex flex-col justify-center py-2">
                <p className="text-xs text-[#526058] tracking-wide mb-4">
                  {storeSettings.storeName} · Ayurvedic Online Display &amp; Sale
                </p>
                <h1
                  className="font-display font-semibold text-[#18221D] leading-[1.06] tracking-tight"
                  style={{
                    fontSize: 'clamp(2.5rem, 4.4vw, 3.85rem)',
                    textWrap: 'balance',
                  }}
                >
                  Classical remedies crafted in small seasonal batches
                </h1>
                <p className="text-[15px] md:text-base text-[#526058] leading-relaxed mt-5 max-w-[44ch]">
                  {storeSettings.tagline}
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-5">
                  <button
                    type="button"
                    onClick={() => handleNavigateStore('collection')}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Browse Collection</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveView('owner')}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[#526058] hover:text-[#18221D] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Owner&apos;s Corner</span>
                  </button>
                </div>
              </div>

              <div className="lg:col-span-7">
                <div className="aspect-[16/10] lg:aspect-auto lg:h-full lg:min-h-[430px] bg-[#E8ECE5] overflow-hidden">
                  {!heroImgError ? (
                    <img
                      src={heroImageSrc}
                      alt={`${storeSettings.storeName} Ayurvedic apothecary collection`}
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-[#EEF1EB] text-[#526058] font-display text-2xl">
                      {storeSettings.storeName}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* 2. FEATURED COLLECTION / ONLINE DISPLAY & SALE */}
          <section
            id="collection"
            className="border-t border-[#E0E5DC] bg-white py-16 md:py-20"
          >
            <div className="max-w-7xl mx-auto px-5 md:px-8">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-8 border-b border-[#E0E5DC]">
                <div>
                  <p className="text-xs text-[#526058] mb-2">
                    Online Sale Catalog · {catalog.length}{' '}
                    {catalog.length === 1 ? 'Product' : 'Products'}
                  </p>
                  <h2 className="font-display text-3xl md:text-4xl font-semibold text-[#18221D]">
                    {storeSettings.storeName} Collection
                  </h2>
                </div>
              </div>

              {/* Toolbar: categories + search + sort */}
              {catalog.length > 0 && (
                <div
                  id="categories"
                  className="py-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by category">
                    {availableCategories.map((category) => (
                      <button
                        key={category}
                        type="button"
                        onClick={() => setSelectedCategory(category)}
                        className={`px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          selectedCategory === category
                            ? 'bg-[#1F4A38] text-white'
                            : 'bg-[#F1F3EE] text-[#526058] hover:text-[#18221D]'
                        }`}
                      >
                        {category}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="relative sm:w-64">
                      <Search className="w-4 h-4 text-[#526058] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search herbs or oils..."
                        className="w-full h-9 pl-9 pr-3 text-sm bg-[#F8F9F7] border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38]"
                      />
                    </div>
                    <select
                      aria-label="Sort products"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortOption)}
                      className="h-9 px-3 text-xs font-medium bg-[#F8F9F7] border border-[#D4DBD0] text-[#18221D] focus:outline-none focus:border-[#1F4A38]"
                    >
                      <option value="featured">Featured First</option>
                      <option value="on-sale">On Sale Only</option>
                      <option value="price-asc">Price: Low to High</option>
                      <option value="price-desc">Price: High to Low</option>
                    </select>
                  </div>
                </div>
              )}

              {catalogLoading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 pt-4">
                  {[1, 2, 3].map((idx) => (
                    <div key={idx} className="space-y-3 animate-pulse">
                      <div className="aspect-[4/3] bg-[#EEF1EB]" />
                      <div className="h-4 w-1/3 bg-[#EEF1EB]" />
                      <div className="h-6 w-2/3 bg-[#EEF1EB]" />
                    </div>
                  ))}
                </div>
              ) : catalog.length === 0 ? (
                <div
                  id="categories"
                  className="mt-8 py-16 px-6 text-center border border-[#E0E5DC] bg-[#F8F9F7]"
                >
                  <p className="font-display text-3xl text-[#18221D]">No products added yet</p>
                  <p className="text-sm text-[#526058] mt-2 max-w-md mx-auto leading-relaxed">
                    Add your own {storeSettings.storeName} products and photos from Owner&apos;s Corner to display them here for customers.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveView('owner');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Open Owner&apos;s Corner
                  </button>
                </div>
              ) : visibleProducts.length === 0 ? (
                <div className="py-16 text-center border border-[#E0E5DC] bg-[#F8F9F7]">
                  <p className="font-display text-2xl text-[#18221D]">No matching formulations</p>
                  <p className="text-sm text-[#526058] mt-1">
                    Try clearing your search or choosing another category.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('All');
                      setSortBy('featured');
                    }}
                    className="mt-5 px-5 py-2 text-xs font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] cursor-pointer"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12 pt-2">
                  {visibleProducts.map((product) => {
                    const effectivePrice = getEffectivePrice(product);
                    const discountPct = getDiscountPercent(product);
                    const outOfStock = product.stock <= 0;

                    return (
                      <article
                        key={product.id}
                        className="group flex flex-col"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedProduct(product)}
                          className="aspect-[4/3] w-full bg-[#F1F3EE] overflow-hidden relative text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A38]"
                        >
                          <ProductArtwork
                            imageUrl={product.imageUrl}
                            name={product.name}
                            sanskritName={product.sanskritName}
                            category={product.category}
                            weight={product.weight}
                            className="transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        </button>

                        <div className="pt-4 flex flex-col flex-1">
                          <div className="flex items-center justify-between gap-2 text-xs text-[#526058]">
                            <span>
                              {product.category} ·{' '}
                              <span className="font-mono-nums">{product.weight}</span>
                            </span>
                            {outOfStock ? (
                              <span className="text-[#B42318] font-medium">Out of stock</span>
                            ) : discountPct > 0 ? (
                              <span className="text-[#9A6B25] font-medium">
                                {discountPct}% off
                              </span>
                            ) : null}
                          </div>

                          <button
                            type="button"
                            onClick={() => setSelectedProduct(product)}
                            className="text-left mt-1.5 cursor-pointer"
                          >
                            <h3 className="text-base font-semibold text-[#18221D] group-hover:text-[#1F4A38] transition-colors">
                              {product.name}
                            </h3>
                          </button>

                          <div className="mt-auto pt-4 flex items-center justify-between gap-3 border-t border-[#F1F3EE]">
                            <div className="flex items-baseline gap-2">
                              <span className="font-mono-nums text-[15px] font-medium text-[#18221D]">
                                {formatINR(effectivePrice)}
                              </span>
                              {discountPct > 0 && (
                                <span className="font-mono-nums text-xs text-[#526058] line-through">
                                  {formatINR(product.price)}
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              disabled={outOfStock}
                              onClick={() => handleAddToBag(product, 1)}
                              className="px-3.5 py-1.5 text-xs font-medium border border-[#1F4A38] text-[#1F4A38] hover:bg-[#1F4A38] hover:text-white disabled:border-[#D4DBD0] disabled:text-[#8A948D] disabled:hover:bg-transparent transition-colors cursor-pointer whitespace-nowrap"
                            >
                              {outOfStock ? 'Unavailable' : 'Add to Bag'}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* 3. HERITAGE & DISPENSARY STANDARDS */}
          <section
            id="heritage"
            className="border-t border-[#E0E5DC] bg-[#F8F9F7] py-16 md:py-20"
          >
            <div className="max-w-7xl mx-auto px-5 md:px-8">
              <div className="max-w-2xl">
                <p className="text-xs text-[#526058] mb-2">Dispensary Standards</p>
                <h2 className="font-display text-3xl md:text-4xl font-semibold text-[#18221D]">
                  Prepared for everyday balance, never mass-market warehousing
                </h2>
              </div>

              <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-8 pt-8 border-t border-[#E0E5DC]">
                <div className="space-y-2">
                  <p className="font-mono-nums text-xs text-[#526058]">01</p>
                  <h3 className="font-display text-2xl font-semibold text-[#18221D]">
                    Single-Origin Herbs
                  </h3>
                  <p className="text-sm text-[#526058] leading-relaxed">
                    Whole roots, fruits, and barks sourced directly during peak seasonal harvests and shade-dried to protect potency.
                  </p>
                </div>
                <div className="space-y-2">
                  <p className="font-mono-nums text-xs text-[#526058]">02</p>
                  <h3 className="font-display text-2xl font-semibold text-[#18221D]">
                    Classical Texts
                  </h3>
                  <p className="text-sm text-[#526058] leading-relaxed">
                    Ratios and decoction methods follow traditional Charaka Samhita and Ashtanga Hridaya preparations in small jars.
                  </p>
                </div>
                <div className="space-y-2">
                  <p className="font-mono-nums text-xs text-[#526058]">03</p>
                  <h3 className="font-display text-2xl font-semibold text-[#18221D]">
                    Direct Fulfillment
                  </h3>
                  <p className="text-sm text-[#526058] leading-relaxed">
                    Pay easily via Cash or UPI on delivery, or reserve for in-store pickup. Free delivery above{' '}
                    <span className="font-mono-nums text-[#18221D]">
                      {formatINR(storeSettings.freeDeliveryThreshold)}
                    </span>.
                  </p>
                </div>
              </div>
            </div>
          </section>
        </main>
      )}

      {/* 4. FOOTER */}
      <footer className="border-t border-[#E0E5DC] bg-white">
        <div className="max-w-7xl mx-auto px-5 md:px-8 py-12 grid grid-cols-1 md:grid-cols-3 gap-8 text-sm">
          <div>
            <p className="font-display text-2xl font-semibold text-[#18221D]">
              {storeSettings.storeName}
            </p>
            {storeSettings.address && (
              <p className="text-[#526058] mt-2 leading-relaxed max-w-[36ch]">
                {storeSettings.address}
              </p>
            )}
          </div>
          <div className="space-y-2 text-[#526058]">
            <p className="font-medium text-[#18221D] mb-2">Dispensary Hours &amp; Contact</p>
            {storeSettings.businessHours && <p>{storeSettings.businessHours}</p>}
            {storeSettings.contactPhone && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-0.5">
                {contactTelUrl ? (
                  <a
                    href={contactTelUrl}
                    className="inline-flex items-center gap-1.5 font-mono-nums text-[#18221D] hover:text-[#1F4A38] hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5 text-[#1F4A38]" />
                    <span>{storeSettings.contactPhone}</span>
                  </a>
                ) : (
                  <span className="font-mono-nums">{storeSettings.contactPhone}</span>
                )}
                {contactWhatsAppUrl && (
                  <a
                    href={contactWhatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1F4A38] border border-[#1F4A38] hover:bg-[#1F4A38] hover:text-white transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </a>
                )}
              </div>
            )}
            {storeSettings.contactEmail && <p>{storeSettings.contactEmail}</p>}
          </div>
          <div className="md:text-right flex flex-col md:items-end justify-between gap-4">
            <div className="flex flex-wrap gap-5 text-[#526058]">
              <button
                type="button"
                onClick={() => handleNavigateStore('collection')}
                className="hover:text-[#18221D] cursor-pointer"
              >
                Collection
              </button>
              <button
                type="button"
                onClick={() => handleNavigateStore('heritage')}
                className="hover:text-[#18221D] cursor-pointer"
              >
                Heritage
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveView('owner');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="text-[#1F4A38] font-medium hover:underline cursor-pointer"
              >
                Owner&apos;s Corner
              </button>
            </div>
            <p className="text-xs text-[#526058]">
              © {new Date().getFullYear()} {storeSettings.storeName}. All rights reserved.
            </p>
          </div>
        </div>
      </footer>

      <ProductDetailModal
        product={selectedProduct}
        storeName={storeSettings.storeName}
        contactPhone={storeSettings.contactPhone}
        onClose={() => setSelectedProduct(null)}
        onAddToBag={handleAddToBag}
      />

      <CartDrawer
        open={bagOpen}
        user={user}
        items={bag}
        settings={storeSettings}
        onClose={() => setBagOpen(false)}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveItem}
        onClearBag={handleClearBag}
      />

      <CustomerAccountDrawer
        open={accountOpen}
        user={user}
        storeName={storeSettings.storeName}
        onClose={() => setAccountOpen(false)}
      />
    </div>
  );
}
