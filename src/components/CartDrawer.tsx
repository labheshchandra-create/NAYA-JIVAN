import { useEffect, useState, type FormEvent } from 'react';
import { Check, MessageCircle, Minus, Plus, Trash2, X } from 'lucide-react';
import { signInWithPopup, type User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  buildWhatsAppUrl,
  formatINR,
  PAYMENT_MODES,
  VALIDATION_LIMITS,
  type CartItem,
  type CustomerProfile,
  type PaymentMode,
  type StoreSettings,
} from '../types/store';
import { ProductArtwork } from './ProductArtwork';

interface OrderReceipt {
  orderRef: string;
  customerName: string;
  phone: string;
  paymentMode: PaymentMode;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  itemCount: number;
}

interface CartDrawerProps {
  open: boolean;
  user: User | null;
  items: CartItem[];
  settings: StoreSettings;
  onClose: () => void;
  onUpdateQty: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearBag: () => void;
}

export function CartDrawer({
  open,
  user,
  items,
  settings,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearBag,
}: CartDrawerProps) {
  const [step, setStep] = useState<'bag' | 'checkout' | 'confirmed'>('bag');
  const [submitting, setSubmitting] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [saveAddress, setSaveAddress] = useState(true);
  const [formError, setFormError] = useState('');
  const [receipt, setReceipt] = useState<OrderReceipt | null>(null);

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash on Delivery');
  const [customerNote, setCustomerNote] = useState('');

  const uid = user?.uid || '';
  useEffect(() => {
    if (!open || !user) return;
    if (user.displayName) setCustomerName((prev) => prev || user.displayName || '');
    if (user.email) setEmail((prev) => prev || user.email || '');

    void getDoc(doc(db, 'customers', user.uid))
      .then((snap) => {
        if (!snap.exists()) return;
        const p = snap.data() as CustomerProfile;
        if (p.fullName) setCustomerName((prev) => prev || p.fullName);
        if (p.phone) setPhone((prev) => prev || p.phone);
        if (p.address) setAddress((prev) => prev || p.address);
        if (p.city) setCity((prev) => prev || p.city);
        if (p.postalCode) setPostalCode((prev) => prev || p.postalCode);
      })
      .catch(() => null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, uid]);

  const handleCheckoutGoogleSignIn = async () => {
    setFormError('');
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg && !msg.includes('popup-closed-by-user')) {
        setFormError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  if (!open) return null;

  const subtotal = Math.round(items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0));
  const mrpTotal = Math.round(items.reduce((sum, item) => sum + item.mrp * item.quantity, 0));
  const savings = Math.max(0, mrpTotal - subtotal);
  const qualifiesFree = subtotal >= settings.freeDeliveryThreshold || paymentMode === 'Store Pickup';
  const deliveryFee = items.length === 0 || qualifiesFree ? 0 : Math.round(settings.deliveryFee);
  const totalAmount = subtotal + deliveryFee;

  const handleClose = () => {
    if (step === 'confirmed') {
      setStep('bag');
      setReceipt(null);
    }
    setFormError('');
    onClose();
  };

  const handlePlaceOrder = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanName = customerName.trim().slice(0, VALIDATION_LIMITS.customerNameMax);
    const cleanPhone = phone.trim().slice(0, VALIDATION_LIMITS.phoneMax);
    const cleanEmail = email.trim().slice(0, VALIDATION_LIMITS.emailMax);
    const cleanAddress = (paymentMode === 'Store Pickup' ? address.trim() || 'In-store dispensary pickup' : address.trim()).slice(0, VALIDATION_LIMITS.addressMax);
    const cleanCity = (paymentMode === 'Store Pickup' ? city.trim() || 'Local Pickup' : city.trim()).slice(0, VALIDATION_LIMITS.cityMax);
    const cleanPostal = (paymentMode === 'Store Pickup' ? postalCode.trim() || '000000' : postalCode.trim()).slice(0, VALIDATION_LIMITS.postalMax);
    const cleanNote = customerNote.trim().slice(0, VALIDATION_LIMITS.noteMax);

    if (cleanName.length < VALIDATION_LIMITS.customerNameMin) {
      setFormError('Please enter your full name.');
      return;
    }
    if (cleanPhone.length < VALIDATION_LIMITS.phoneMin) {
      setFormError('Please enter a valid contact phone number.');
      return;
    }
    if (cleanAddress.length < VALIDATION_LIMITS.addressMin) {
      setFormError('Please enter your delivery address.');
      return;
    }
    if (cleanCity.length < VALIDATION_LIMITS.cityMin) {
      setFormError('Please enter your city.');
      return;
    }
    if (cleanPostal.length < VALIDATION_LIMITS.postalMin) {
      setFormError('Please enter your postal / PIN code.');
      return;
    }
    if (items.length === 0) {
      setFormError('Your bag is empty.');
      return;
    }

    const orderNum = String(Math.floor(1000 + Math.random() * 8999));
    const orderRef = `NJ-${orderNum}`;
    const orderId = `order-${Date.now()}-${orderNum}`;
    const sanitizedItems = items.slice(0, 25).map((item) => ({
      productId: item.productId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128),
      name: item.name.trim().slice(0, 100),
      weight: item.weight.trim().slice(0, 40),
      unitPrice: Math.max(0, Math.round(item.unitPrice)),
      quantity: Math.min(99, Math.max(1, Math.round(item.quantity))),
    }));

    setSubmitting(true);
    try {
      await setDoc(doc(db, 'orders', orderId), {
        orderRef,
        customerName: cleanName,
        phone: cleanPhone,
        email: cleanEmail,
        address: cleanAddress,
        city: cleanCity,
        postalCode: cleanPostal,
        paymentMode,
        items: sanitizedItems,
        subtotal,
        deliveryFee,
        totalAmount,
        status: 'pending',
        customerNote: cleanNote,
        ownerNote: '',
        customerUid: user ? user.uid : '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (user && user.emailVerified && saveAddress && paymentMode !== 'Store Pickup') {
        await setDoc(doc(db, 'customers', user.uid), {
          fullName: cleanName,
          phone: cleanPhone,
          address: cleanAddress,
          city: cleanCity,
          postalCode: cleanPostal,
          updatedAt: serverTimestamp(),
        }).catch(() => null);
      }

      setReceipt({
        orderRef,
        customerName: cleanName,
        phone: cleanPhone,
        paymentMode,
        subtotal,
        deliveryFee,
        totalAmount,
        itemCount: sanitizedItems.reduce((sum, i) => sum + i.quantity, 0),
      });
      onClearBag();
      setStep('confirmed');
      setCustomerName('');
      setPhone('');
      setEmail('');
      setAddress('');
      setCity('');
      setPostalCode('');
      setCustomerNote('');
    } catch (err) {
      setFormError('Could not place your order right now. Please check your details and try again.');
      handleFirestoreError(err, OperationType.CREATE, `orders/${orderId}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping bag"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-md bg-white h-full flex flex-col border-l border-[#E0E5DC]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 h-16 border-b border-[#E0E5DC] flex items-center justify-between shrink-0">
          <h2 className="font-display text-2xl font-semibold text-[#18221D]">
            {step === 'bag' && 'Your Bag'}
            {step === 'checkout' && 'Place Order'}
            {step === 'confirmed' && 'Order Confirmed'}
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close shopping bag"
            className="p-1.5 text-[#526058] hover:text-[#18221D] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step 1: Bag items */}
        {step === 'bag' && (
          <>
            <div className="flex-1 overflow-y-auto px-6 py-5">
              {items.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-16">
                  <p className="font-display text-2xl text-[#18221D]">Your bag is empty</p>
                  <p className="text-sm text-[#526058] mt-2 max-w-[28ch]">
                    Browse our classical herbs, rasayanas, and oils to place an order.
                  </p>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="mt-6 px-5 py-2.5 text-sm font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] transition-colors cursor-pointer"
                  >
                    Browse Collection
                  </button>
                </div>
              ) : (
                <ul className="divide-y divide-[#E0E5DC]">
                  {items.map((item) => (
                    <li key={item.productId} className="py-4 flex gap-4">
                      <div className="w-20 h-20 bg-[#EEF1EB] shrink-0 overflow-hidden">
                        <ProductArtwork
                          imageUrl={item.imageUrl}
                          name={item.name}
                          category={item.category}
                          weight={item.weight}
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-semibold text-[#18221D] leading-snug">
                              {item.name}
                            </h3>
                            <p className="text-xs text-[#526058] mt-0.5 font-mono-nums">
                              {item.weight} · {formatINR(item.unitPrice)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.productId)}
                            aria-label={`Remove ${item.name}`}
                            className="p-1 text-[#526058] hover:text-[#B42318] cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="mt-3 flex items-center justify-between">
                          <div className="inline-flex items-center border border-[#D4DBD0] h-8">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.productId, -1)}
                              aria-label="Decrease quantity"
                              className="px-2.5 h-full hover:bg-[#F1F3EE] cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-8 text-center font-mono-nums text-xs">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              disabled={item.quantity >= item.maxStock}
                              onClick={() => onUpdateQty(item.productId, 1)}
                              aria-label="Increase quantity"
                              className="px-2.5 h-full hover:bg-[#F1F3EE] disabled:opacity-40 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <span className="font-mono-nums text-sm font-medium text-[#18221D]">
                            {formatINR(item.unitPrice * item.quantity)}
                          </span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {items.length > 0 && (
              <div className="border-t border-[#E0E5DC] p-6 space-y-3 bg-[#F8F9F7]">
                <div className="flex justify-between text-sm text-[#526058]">
                  <span>Subtotal</span>
                  <span className="font-mono-nums text-[#18221D]">{formatINR(subtotal)}</span>
                </div>
                {savings > 0 && (
                  <div className="flex justify-between text-sm text-[#9A6B25]">
                    <span>Sale savings</span>
                    <span className="font-mono-nums">−{formatINR(savings)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm text-[#526058]">
                  <span>Delivery</span>
                  <span className="font-mono-nums text-[#18221D]">
                    {deliveryFee === 0 ? 'Free' : formatINR(deliveryFee)}
                  </span>
                </div>
                {!qualifiesFree && (
                  <p className="text-xs text-[#526058]">
                    Add {formatINR(settings.freeDeliveryThreshold - subtotal)} more for free delivery.
                  </p>
                )}
                <div className="flex justify-between text-base font-semibold text-[#18221D] pt-3 border-t border-[#E0E5DC]">
                  <span>Estimated Total</span>
                  <span className="font-mono-nums">{formatINR(totalAmount)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setStep('checkout')}
                  className="w-full h-11 mt-2 text-sm font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] transition-colors cursor-pointer"
                >
                  Proceed to Checkout
                </button>
              </div>
            )}
          </>
        )}

        {/* Step 2: Checkout Form */}
        {step === 'checkout' && (
          <form onSubmit={handlePlaceOrder} className="flex-1 flex flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
              {formError && (
                <div className="p-3 bg-[#FEF3F2] border border-[#FECDCA] text-xs text-[#B42318]">
                  {formError}
                </div>
              )}

              {/* Optional Google Sign-In for Customer Account & Order Tracking */}
              {user ? (
                <div className="p-3 bg-[#EEF4F0] border border-[#C6DACB] text-xs text-[#1F4A38] flex items-center justify-between gap-2">
                  <span className="truncate">
                    Ordering as <span className="font-medium">{user.email}</span>
                  </span>
                  <span className="shrink-0">Saved to My Orders</span>
                </div>
              ) : (
                <div className="p-3 bg-[#F8F9F7] border border-[#E0E5DC] flex items-center justify-between gap-3 text-xs">
                  <span className="text-[#526058]">Sign in to track your order later</span>
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={handleCheckoutGoogleSignIn}
                    className="px-3 py-1.5 font-medium text-[#1F4A38] border border-[#1F4A38] bg-white hover:bg-[#EEF4F0] shrink-0 cursor-pointer"
                  >
                    {signingIn ? 'Signing in...' : 'Google Sign-In'}
                  </button>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#18221D] mb-1.5">
                  Payment Method
                </label>
                <div className="grid grid-cols-1 gap-2">
                  {PAYMENT_MODES.map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setPaymentMode(mode)}
                      className={`px-3.5 py-2.5 text-left text-sm border transition-colors cursor-pointer ${
                        paymentMode === mode
                          ? 'border-[#1F4A38] bg-[#F1F3EE] text-[#18221D] font-medium'
                          : 'border-[#E0E5DC] text-[#526058] hover:border-[#B8C2B4]'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5">
                <div>
                  <label htmlFor="chk-name" className="block text-xs font-medium text-[#18221D] mb-1">
                    Full Name *
                  </label>
                  <input
                    id="chk-name"
                    type="text"
                    required
                    maxLength={VALIDATION_LIMITS.customerNameMax}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Ananya Sharma"
                    className="w-full h-10 px-3 text-sm border border-[#D4DBD0] bg-white focus:outline-none focus:border-[#1F4A38]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="chk-phone" className="block text-xs font-medium text-[#18221D] mb-1">
                      Phone Number *
                    </label>
                    <input
                      id="chk-phone"
                      type="tel"
                      required
                      maxLength={VALIDATION_LIMITS.phoneMax}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98200 00000"
                      className="w-full h-10 px-3 text-sm border border-[#D4DBD0] bg-white focus:outline-none focus:border-[#1F4A38]"
                    />
                  </div>
                  <div>
                    <label htmlFor="chk-email" className="block text-xs font-medium text-[#18221D] mb-1">
                      Email (optional)
                    </label>
                    <input
                      id="chk-email"
                      type="email"
                      maxLength={VALIDATION_LIMITS.emailMax}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full h-10 px-3 text-sm border border-[#D4DBD0] bg-white focus:outline-none focus:border-[#1F4A38]"
                    />
                  </div>
                </div>

                {paymentMode !== 'Store Pickup' && (
                  <>
                    <div>
                      <label htmlFor="chk-address" className="block text-xs font-medium text-[#18221D] mb-1">
                        Delivery Address *
                      </label>
                      <textarea
                        id="chk-address"
                        required
                        rows={2}
                        maxLength={VALIDATION_LIMITS.addressMax}
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="House / flat number, street, landmark"
                        className="w-full px-3 py-2 text-sm border border-[#D4DBD0] bg-white focus:outline-none focus:border-[#1F4A38] resize-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3.5">
                      <div>
                        <label htmlFor="chk-city" className="block text-xs font-medium text-[#18221D] mb-1">
                          City *
                        </label>
                        <input
                          id="chk-city"
                          type="text"
                          required
                          maxLength={VALIDATION_LIMITS.cityMax}
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          placeholder="Jaipur"
                          className="w-full h-10 px-3 text-sm border border-[#D4DBD0] bg-white focus:outline-none focus:border-[#1F4A38]"
                        />
                      </div>
                      <div>
                        <label htmlFor="chk-pin" className="block text-xs font-medium text-[#18221D] mb-1">
                          Postal / PIN Code *
                        </label>
                        <input
                          id="chk-pin"
                          type="text"
                          required
                          maxLength={VALIDATION_LIMITS.postalMax}
                          value={postalCode}
                          onChange={(e) => setPostalCode(e.target.value)}
                          placeholder="302006"
                          className="w-full h-10 px-3 text-sm border border-[#D4DBD0] bg-white focus:outline-none focus:border-[#1F4A38] font-mono-nums"
                        />
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label htmlFor="chk-note" className="block text-xs font-medium text-[#18221D] mb-1">
                    Order Note (optional)
                  </label>
                  <input
                    id="chk-note"
                    type="text"
                    maxLength={VALIDATION_LIMITS.noteMax}
                    value={customerNote}
                    onChange={(e) => setCustomerNote(e.target.value)}
                    placeholder="Preferred delivery window or note"
                    className="w-full h-10 px-3 text-sm border border-[#D4DBD0] bg-white focus:outline-none focus:border-[#1F4A38]"
                  />
                </div>

                {user && paymentMode !== 'Store Pickup' && (
                  <label className="inline-flex items-center gap-2 text-xs text-[#526058] cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={saveAddress}
                      onChange={(e) => setSaveAddress(e.target.checked)}
                      className="accent-[#1F4A38] w-3.5 h-3.5"
                    />
                    Save this address to my account for faster repeat orders
                  </label>
                )}
              </div>
            </div>

            <div className="border-t border-[#E0E5DC] p-6 bg-[#F8F9F7] space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-[#526058]">Total payable ({paymentMode})</span>
                <span className="font-mono-nums font-semibold text-[#18221D]">
                  {formatINR(totalAmount)}
                </span>
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep('bag')}
                  className="px-4 h-11 text-sm font-medium border border-[#D4DBD0] bg-white text-[#18221D] hover:bg-[#F1F3EE] cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 h-11 text-sm font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {submitting ? 'Placing Order...' : `Confirm Order · ${formatINR(totalAmount)}`}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Step 3: Confirmation receipt */}
        {step === 'confirmed' && receipt && (
          <div className="flex-1 p-6 md:p-8 flex flex-col justify-center">
            <div className="w-11 h-11 bg-[#EEF4F0] text-[#1F4A38] flex items-center justify-center mb-5">
              <Check className="w-5 h-5" />
            </div>
            <h3 className="font-display text-3xl font-semibold text-[#18221D]">
              Thank you, {receipt.customerName}
            </h3>
            <p className="text-sm text-[#526058] mt-2 leading-relaxed">
              Order <span className="font-mono-nums font-medium text-[#18221D]">{receipt.orderRef}</span> has been received by our dispensary. We will call <span className="font-mono-nums text-[#18221D]">{receipt.phone}</span> shortly to confirm dispatch.
            </p>

            <div className="mt-6 border-t border-b border-[#E0E5DC] py-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-[#526058]">Reference</span>
                <span className="font-mono-nums text-[#18221D]">{receipt.orderRef}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#526058]">Items</span>
                <span className="font-mono-nums text-[#18221D]">{receipt.itemCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#526058]">Payment</span>
                <span className="text-[#18221D]">{receipt.paymentMode}</span>
              </div>
              <div className="flex justify-between font-semibold pt-2 border-t border-[#F1F3EE]">
                <span>Total Amount</span>
                <span className="font-mono-nums">{formatINR(receipt.totalAmount)}</span>
              </div>
            </div>

            {buildWhatsAppUrl(
              settings.contactPhone,
              `Hello ${settings.storeName}, I placed order ${receipt.orderRef} (${receipt.itemCount} items, ${formatINR(receipt.totalAmount)}, ${receipt.paymentMode}). Name: ${receipt.customerName}, Phone: ${receipt.phone}.`
            ) && (
              <a
                href={buildWhatsAppUrl(
                  settings.contactPhone,
                  `Hello ${settings.storeName}, I placed order ${receipt.orderRef} (${receipt.itemCount} items, ${formatINR(receipt.totalAmount)}, ${receipt.paymentMode}). Name: ${receipt.customerName}, Phone: ${receipt.phone}.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-7 w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-medium text-[#1F4A38] border border-[#1F4A38] hover:bg-[#EEF4F0] transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Send Order on WhatsApp</span>
              </a>
            )}

            <button
              type="button"
              onClick={handleClose}
              className="mt-3 w-full h-11 text-sm font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] transition-colors cursor-pointer"
            >
              Continue Browsing
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
