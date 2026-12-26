import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LogOut, Package, X } from 'lucide-react';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  formatINR,
  VALIDATION_LIMITS,
  type CustomerProfile,
  type OrderRecord,
  type OrderStatus,
} from '../types/store';

interface CustomerAccountDrawerProps {
  open: boolean;
  user: User | null;
  storeName: string;
  onClose: () => void;
  onProfileSaved?: (profile: CustomerProfile) => void;
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  packed: 'Packed',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

const STATUS_STYLES: Record<OrderStatus, string> = {
  pending: 'text-[#9A6B25] bg-[#FDF6E9]',
  confirmed: 'text-[#1F4A38] bg-[#EEF4F0]',
  packed: 'text-[#244E6B] bg-[#EFF5F9]',
  delivered: 'text-[#166534] bg-[#ECFDF3]',
  cancelled: 'text-[#B42318] bg-[#FEF3F2]',
};

export function CustomerAccountDrawer({
  open,
  user,
  storeName,
  onClose,
  onProfileSaved,
}: CustomerAccountDrawerProps) {
  const [tab, setTab] = useState<'orders' | 'address'>('orders');
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState('');

  const loadCustomerData = useCallback(async () => {
    if (!user) return;
    setOrdersLoading(true);
    try {
      const [ordersSnap, profileSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'orders'),
            where('customerUid', '==', user.uid),
            limit(50)
          )
        ),
        getDoc(doc(db, 'customers', user.uid)).catch(() => null),
      ]);

      const loadedOrders: OrderRecord[] = ordersSnap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<OrderRecord, 'id'>),
        }))
        .sort((a, b) => {
          const tA = a.createdAt?.toMillis?.() ?? 0;
          const tB = b.createdAt?.toMillis?.() ?? 0;
          return tB - tA;
        });

      setOrders(loadedOrders);

      if (profileSnap && profileSnap.exists()) {
        const p = profileSnap.data() as CustomerProfile;
        setFullName(p.fullName || user.displayName || '');
        setPhone(p.phone || '');
        setAddress(p.address || '');
        setCity(p.city || '');
        setPostalCode(p.postalCode || '');
      } else {
        setFullName(user.displayName || '');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'orders');
    } finally {
      setOrdersLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (open && user) {
      setProfileNotice('');
      setAuthError('');
      void loadCustomerData();
    }
  }, [open, user, loadCustomerData]);

  if (!open) return null;

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in could not be completed.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingProfile(true);
    setProfileNotice('');
    const payload: CustomerProfile = {
      fullName: fullName.trim().slice(0, VALIDATION_LIMITS.customerNameMax),
      phone: phone.trim().slice(0, VALIDATION_LIMITS.phoneMax),
      address: address.trim().slice(0, VALIDATION_LIMITS.addressMax),
      city: city.trim().slice(0, VALIDATION_LIMITS.cityMax),
      postalCode: postalCode.trim().slice(0, VALIDATION_LIMITS.postalMax),
    };
    try {
      await setDoc(doc(db, 'customers', user.uid), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      setProfileNotice('Delivery address saved for faster checkout.');
      onProfileSaved?.(payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `customers/${user.uid}`);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setOrders([]);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label="Customer account and orders"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white h-full border-l border-[#E0E5DC] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 h-16 border-b border-[#E0E5DC] flex items-center justify-between shrink-0">
          <h2 className="font-display text-2xl font-semibold text-[#18221D]">
            {user ? 'My Account & Orders' : 'Customer Sign In'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account drawer"
            className="p-1.5 text-[#526058] hover:text-[#18221D] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!user ? (
          <div className="flex-1 p-6 md:p-8 flex flex-col justify-center">
            <h3 className="font-display text-3xl font-semibold text-[#18221D]">
              Order easily with Google
            </h3>
            <p className="text-sm text-[#526058] mt-2 leading-relaxed">
              Sign in with your Google account to save your delivery details for {storeName} orders and track your order status anytime.
            </p>

            {authError && (
              <div className="mt-4 p-3 bg-[#FEF3F2] border border-[#FECDCA] text-xs text-[#B42318]">
                {authError}
              </div>
            )}

            <button
              type="button"
              disabled={signingIn}
              onClick={handleGoogleSignIn}
              className="mt-6 w-full h-11 text-sm font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {signingIn ? 'Signing in...' : 'Continue with Google'}
            </button>

            <p className="text-xs text-[#526058] mt-4 leading-relaxed">
              You can also place an order as a guest directly from your shopping bag without signing in.
            </p>
          </div>
        ) : (
          <>
            <div className="px-6 py-4 bg-[#F8F9F7] border-b border-[#E0E5DC] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#18221D] truncate">
                  {user.displayName || 'Customer Account'}
                </p>
                <p className="text-xs text-[#526058] font-mono-nums truncate">
                  {user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#526058] hover:text-[#B42318] shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>

            <div className="grid grid-cols-2 border-b border-[#E0E5DC] text-xs font-medium">
              <button
                type="button"
                onClick={() => setTab('orders')}
                className={`py-3 cursor-pointer ${
                  tab === 'orders'
                    ? 'text-[#1F4A38] border-b-2 border-[#1F4A38]'
                    : 'text-[#526058] hover:text-[#18221D]'
                }`}
              >
                My Orders ({orders.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('address')}
                className={`py-3 cursor-pointer ${
                  tab === 'address'
                    ? 'text-[#1F4A38] border-b-2 border-[#1F4A38]'
                    : 'text-[#526058] hover:text-[#18221D]'
                }`}
              >
                Saved Address
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {tab === 'orders' ? (
                ordersLoading ? (
                  <p className="text-sm text-[#526058]">Loading your orders...</p>
                ) : orders.length === 0 ? (
                  <div className="py-12 text-center space-y-2">
                    <Package className="w-6 h-6 text-[#526058] mx-auto stroke-[1.5]" />
                    <p className="font-display text-2xl text-[#18221D]">No orders yet</p>
                    <p className="text-sm text-[#526058]">
                      Orders you place while signed in with Google will appear here with live fulfillment updates.
                    </p>
                  </div>
                ) : (
                  <ul className="space-y-4">
                    {orders.map((order) => (
                      <li key={order.id} className="border border-[#E0E5DC] p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-mono-nums text-sm font-medium text-[#18221D]">
                              {order.orderRef}
                            </p>
                            <p className="text-xs text-[#526058] mt-0.5">
                              {order.paymentMode}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-1 text-[11px] font-medium ${STATUS_STYLES[order.status]}`}
                          >
                            {STATUS_LABELS[order.status]}
                          </span>
                        </div>

                        <ul className="border-t border-[#F1F3EE] pt-2.5 space-y-1 text-xs">
                          {order.items.map((item, idx) => (
                            <li key={`${item.productId}-${idx}`} className="flex justify-between gap-2">
                              <span className="text-[#18221D] truncate">
                                {item.name} × {item.quantity}
                              </span>
                              <span className="font-mono-nums text-[#526058] shrink-0">
                                {formatINR(item.unitPrice * item.quantity)}
                              </span>
                            </li>
                          ))}
                        </ul>

                        <div className="border-t border-[#E0E5DC] pt-2.5 flex justify-between text-sm font-semibold text-[#18221D]">
                          <span>Total</span>
                          <span className="font-mono-nums">{formatINR(order.totalAmount)}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )
              ) : (
                <form onSubmit={handleSaveProfile} className="space-y-4 text-sm">
                  {profileNotice && (
                    <div className="p-3 bg-[#EEF4F0] border border-[#C6DACB] text-xs text-[#1F4A38]">
                      {profileNotice}
                    </div>
                  )}
                  <div>
                    <label htmlFor="cust-name" className="block text-xs font-medium text-[#18221D] mb-1">
                      Full Name
                    </label>
                    <input
                      id="cust-name"
                      type="text"
                      maxLength={VALIDATION_LIMITS.customerNameMax}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full h-10 px-3 border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38]"
                    />
                  </div>
                  <div>
                    <label htmlFor="cust-phone" className="block text-xs font-medium text-[#18221D] mb-1">
                      Phone Number
                    </label>
                    <input
                      id="cust-phone"
                      type="tel"
                      maxLength={VALIDATION_LIMITS.phoneMax}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98200 00000"
                      className="w-full h-10 px-3 border border-[#D4DBD0] font-mono-nums focus:outline-none focus:border-[#1F4A38]"
                    />
                  </div>
                  <div>
                    <label htmlFor="cust-addr" className="block text-xs font-medium text-[#18221D] mb-1">
                      Delivery Address
                    </label>
                    <textarea
                      id="cust-addr"
                      rows={2}
                      maxLength={VALIDATION_LIMITS.addressMax}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="House / flat number, street, landmark"
                      className="w-full px-3 py-2 border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38] resize-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="cust-city" className="block text-xs font-medium text-[#18221D] mb-1">
                        City
                      </label>
                      <input
                        id="cust-city"
                        type="text"
                        maxLength={VALIDATION_LIMITS.cityMax}
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full h-10 px-3 border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38]"
                      />
                    </div>
                    <div>
                      <label htmlFor="cust-pin" className="block text-xs font-medium text-[#18221D] mb-1">
                        PIN Code
                      </label>
                      <input
                        id="cust-pin"
                        type="text"
                        maxLength={VALIDATION_LIMITS.postalMax}
                        value={postalCode}
                        onChange={(e) => setPostalCode(e.target.value)}
                        className="w-full h-10 px-3 border border-[#D4DBD0] font-mono-nums focus:outline-none focus:border-[#1F4A38]"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="w-full h-10 text-sm font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] disabled:opacity-60 cursor-pointer"
                  >
                    {savingProfile ? 'Saving...' : 'Save Delivery Details'}
                  </button>
                </form>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
