import { Timestamp } from 'firebase/firestore';

export const AUTHORIZED_OWNER_EMAIL = 'labheshchandra@gmail.com';

export const HERO_IMAGE_PATH = '/src/assets/images/hero_ayurvedic_apothecary_1798259327301.jpg';

export const PRODUCT_IMAGE_PRESETS = [
  {
    label: 'Ashwagandha Jar',
    path: '/src/assets/images/product_ashwagandha_jar_1798259326843.jpg',
  },
  {
    label: 'Chyawanprash Rasayana',
    path: '/src/assets/images/product_chyawanprash_rasayana_1798259325888.jpg',
  },
  {
    label: 'Kumkumadi Oil',
    path: '/src/assets/images/product_kumkumadi_oil_1798259327884.jpg',
  },
  {
    label: 'Triphala Churna',
    path: '/src/assets/images/product_triphala_powder_1798259328327.jpg',
  },
  {
    label: 'Bhringraj Hair Oil',
    path: '/src/assets/images/product_bhringraj_oil_1798259329373.jpg',
  },
  {
    label: 'Botanical Label Card',
    path: '',
  },
] as const;

export const CATEGORIES = [
  'Classical Herbs',
  'Rasayana & Immunity',
  'Herbal Oils',
  'Skin & Hair Care',
  'Digestive Care',
  'Teas & Infusions',
] as const;

export type ProductCategory = (typeof CATEGORIES)[number];

export const ORDER_STATUSES = [
  'pending',
  'confirmed',
  'packed',
  'delivered',
  'cancelled',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_MODES = [
  'Cash on Delivery',
  'UPI on Delivery',
  'Store Pickup',
] as const;

export type PaymentMode = (typeof PAYMENT_MODES)[number];

export interface ProductRecord {
  id: string;
  sku: string;
  name: string;
  sanskritName: string;
  category: ProductCategory;
  weight: string;
  price: number;
  salePrice: number;
  stock: number;
  description: string;
  ingredients: string;
  usage: string;
  imageUrl: string;
  isFeatured: boolean;
  isActive: boolean;
  ownerId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ProductInput {
  sku: string;
  name: string;
  sanskritName: string;
  category: ProductCategory;
  weight: string;
  price: number;
  salePrice: number;
  stock: number;
  description: string;
  ingredients: string;
  usage: string;
  imageUrl: string;
  isFeatured: boolean;
  isActive: boolean;
}

export interface CartItem {
  productId: string;
  name: string;
  weight: string;
  imageUrl: string;
  category: ProductCategory;
  unitPrice: number;
  mrp: number;
  quantity: number;
  maxStock: number;
}

export interface OrderLineItem {
  productId: string;
  name: string;
  weight: string;
  unitPrice: number;
  quantity: number;
}

export interface OrderRecord {
  id: string;
  orderRef: string;
  customerName: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  postalCode: string;
  paymentMode: PaymentMode;
  items: OrderLineItem[];
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  status: OrderStatus;
  customerNote: string;
  ownerNote: string;
  customerUid?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CustomerProfile {
  fullName: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
  updatedAt?: Timestamp | null;
}

export interface StoreSettings {
  storeName: string;
  tagline: string;
  bannerText: string;
  bannerActive: boolean;
  freeDeliveryThreshold: number;
  deliveryFee: number;
  contactPhone: string;
  contactEmail: string;
  address: string;
  businessHours: string;
  ownerId?: string;
  updatedAt?: Timestamp | null;
}

export interface AdminMemberRecord {
  id: string;
  label: string;
  role: 'owner' | 'manager';
  active: boolean;
  addedBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  storeName: 'Nya Jiwan',
  tagline: 'Pure Nya Jiwan Ayurvedic products — browse our latest collection and order directly.',
  bannerText: '',
  bannerActive: false,
  freeDeliveryThreshold: 999,
  deliveryFee: 60,
  contactPhone: '+91 7734021369',
  contactEmail: 'labheshchandra@gmail.com',
  address: '',
  businessHours: '',
};

export const INITIAL_DISPLAY_CATALOG: ProductRecord[] = [];

// Blueprint validation constants synchronized verbatim with firebase-blueprint.json
export const VALIDATION_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  skuMax: 40,
  nameMin: 2,
  nameMax: 100,
  sanskritMax: 100,
  weightMax: 40,
  descMax: 1200,
  ingredientsMax: 600,
  usageMax: 500,
  imageUrlMax: 500,
  orderRefMin: 4,
  orderRefMax: 24,
  customerNameMin: 2,
  customerNameMax: 100,
  phoneMin: 7,
  phoneMax: 20,
  emailMax: 120,
  addressMin: 5,
  addressMax: 300,
  cityMin: 2,
  cityMax: 80,
  postalMin: 4,
  postalMax: 16,
  noteMax: 400,
  storeNameMin: 2,
  storeNameMax: 80,
  taglineMax: 180,
  bannerTextMax: 140,
  contactPhoneMax: 30,
  storeAddressMax: 240,
  hoursMax: 120,
  labelMin: 2,
  labelMax: 80,
} as const;

export function getEffectivePrice(product: Pick<ProductRecord, 'price' | 'salePrice'>): number {
  return product.salePrice > 0 && product.salePrice < product.price
    ? product.salePrice
    : product.price;
}

export function getDiscountPercent(product: Pick<ProductRecord, 'price' | 'salePrice'>): number {
  if (product.salePrice <= 0 || product.salePrice >= product.price) return 0;
  return Math.round(((product.price - product.salePrice) / product.price) * 100);
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function sanitizeSlugId(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || `item-${Date.now()}`;
}

export function normalizePhoneDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) {
    return `91${digits}`;
  }
  return digits;
}

export function buildTelUrl(raw: string): string {
  const cleaned = raw.trim().replace(/[^\d+]/g, '');
  if (cleaned.replace(/\D/g, '').length < 7) return '';
  return `tel:${cleaned}`;
}

export function buildWhatsAppUrl(raw: string, message?: string): string {
  const digits = normalizePhoneDigits(raw);
  if (digits.length < 10) return '';
  const base = `https://wa.me/${digits}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}
