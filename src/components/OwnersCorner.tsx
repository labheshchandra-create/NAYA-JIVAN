import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  LayoutDashboard,
  Lock,
  LogOut,
  Package,
  Pencil,
  Plus,
  Search,
  Settings,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  linkWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  deleteUploadedImage,
  HERO_IMAGE_DOC_ID,
  saveUploadedImage,
} from '../lib/imageUpload';
import {
  AUTHORIZED_OWNER_EMAIL,
  CATEGORIES,
  formatINR,
  HERO_IMAGE_PATH,
  ORDER_STATUSES,
  sanitizeSlugId,
  VALIDATION_LIMITS,
  type AdminMemberRecord,
  type OrderRecord,
  type OrderStatus,
  type ProductInput,
  type ProductRecord,
  type StoreSettings,
} from '../types/store';
import { PhotoEditorModal } from './PhotoEditorModal';
import { ProductArtwork } from './ProductArtwork';
import { ProductFormModal } from './ProductFormModal';

type OwnerTab = 'overview' | 'products' | 'orders' | 'settings';
type PasswordMode = 'signin' | 'create';

interface OwnersCornerProps {
  user: User | null;
  authReady: boolean;
  storeSettings: StoreSettings;
  heroImageSrc: string;
  onHeroImageChanged: (nextDataUrl: string) => void;
  onSettingsUpdated: (next: StoreSettings) => void;
  onProductsChanged: () => void;
  onExit: () => void;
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

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is currently turned OFF in Firebase Console. Enable "Email/Password" under Authentication → Sign-in method, then try again.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Password did not match, or no password has been set for this existing email yet. You do NOT need to delete your account — set or update your password below.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'This email already exists in Firebase (for example from Google Sign-In). You do NOT need to delete your account — click "Save this password on existing account" below to link or update your password.';
  }
  if (code === 'auth/provider-already-linked') {
    return 'A password is already linked to this account. Click "Send password link to email" below to reset it.';
  }
  if (code === 'auth/requires-recent-login') {
    return 'Please verify your email once more in the popup to update the password.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters long.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address as your User ID.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a minute and try again.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return '';
  }
  const message = err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  return code ? `${message} (${code})` : message;
}

const FIREBASE_AUTH_PROVIDERS_URL =
  'https://console.firebase.google.com/project/master-proton-7c43l/authentication/providers';
const FIREBASE_AUTH_USERS_URL =
  'https://console.firebase.google.com/project/master-proton-7c43l/authentication/users';

export function OwnersCorner({
  user,
  authReady,
  storeSettings,
  heroImageSrc,
  onHeroImageChanged,
  onSettingsUpdated,
  onProductsChanged,
  onExit,
}: OwnersCornerProps) {
  const [passwordMode, setPasswordMode] = useState<PasswordMode>('signin');
  const [emailInput, setEmailInput] = useState(AUTHORIZED_OWNER_EMAIL);
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authErrorCode, setAuthErrorCode] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [isOwnerAuthorized, setIsOwnerAuthorized] = useState(false);
  const [isPasswordSession, setIsPasswordSession] = useState(false);
  const [checkingRole, setCheckingRole] = useState(true);

  const [tab, setTab] = useState<OwnerTab>('overview');
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [admins, setAdmins] = useState<AdminMemberRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [toast, setToast] = useState('');

  // Product filters & modal
  const [productSearch, setProductSearch] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState<string>('All');
  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductRecord | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProductRecord | null>(null);

  // Hero photo editor
  const [heroEditorOpen, setHeroEditorOpen] = useState(false);
  const [savingHero, setSavingHero] = useState(false);

  // Orders filters & inspector
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [ownerNoteDraft, setOwnerNoteDraft] = useState('');
  const [savingOrder, setSavingOrder] = useState(false);

  // Store settings draft
  const [settingsDraft, setSettingsDraft] = useState<StoreSettings>(storeSettings);
  const [savingSettings, setSavingSettings] = useState(false);

  // New manager UID form (primary owner only)
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminLabel, setNewAdminLabel] = useState('');
  const [savingAdmin, setSavingAdmin] = useState(false);

  const isPrimaryOwner =
    !!user &&
    user.emailVerified &&
    (user.email || '').toLowerCase() === AUTHORIZED_OWNER_EMAIL.toLowerCase();

  useEffect(() => {
    setSettingsDraft(storeSettings);
  }, [storeSettings]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? '' : prev));
    }, 3200);
  }, []);

  const verifyAuthorization = useCallback(async (targetUser: User | null) => {
    if (!targetUser) {
      setIsPasswordSession(false);
      setIsOwnerAuthorized(false);
      setCheckingRole(false);
      return;
    }

    setCheckingRole(true);
    let signedInWithPassword = false;
    try {
      const tokenResult = await targetUser.getIdTokenResult();
      signedInWithPassword = tokenResult.signInProvider === 'password';
    } catch {
      signedInWithPassword = false;
    }

    setIsPasswordSession(signedInWithPassword);

    if (!signedInWithPassword || !targetUser.emailVerified) {
      setIsOwnerAuthorized(false);
      setCheckingRole(false);
      return;
    }

    if ((targetUser.email || '').toLowerCase() === AUTHORIZED_OWNER_EMAIL.toLowerCase()) {
      setIsOwnerAuthorized(true);
      setCheckingRole(false);
      return;
    }

    try {
      const snap = await getDoc(doc(db, 'admins', targetUser.uid));
      setIsOwnerAuthorized(snap.exists() && snap.data().active === true);
    } catch {
      setIsOwnerAuthorized(false);
    } finally {
      setCheckingRole(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    void verifyAuthorization(user);
  }, [authReady, user, verifyAuthorization]);

  const loadOwnerData = useCallback(async () => {
    if (!user || !isOwnerAuthorized) return;
    setDataLoading(true);
    try {
      const [prodSnap, orderSnap] = await Promise.all([
        getDocs(query(collection(db, 'products'), limit(100))),
        getDocs(query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(100))),
      ]);

      const loadedProducts: ProductRecord[] = prodSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ProductRecord, 'id'>) }))
        .sort((a, b) => a.name.localeCompare(b.name));

      const loadedOrders: OrderRecord[] = orderSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<OrderRecord, 'id'>),
      }));

      setProducts(loadedProducts);
      setOrders(loadedOrders);

      if (isPrimaryOwner) {
        try {
          const adminSnap = await getDocs(query(collection(db, 'admins'), limit(50)));
          setAdmins(
            adminSnap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<AdminMemberRecord, 'id'>),
            }))
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, 'admins');
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'products/orders');
    } finally {
      setDataLoading(false);
    }
  }, [user, isOwnerAuthorized, isPrimaryOwner]);

  useEffect(() => {
    if (isOwnerAuthorized) {
      void loadOwnerData();
    }
  }, [isOwnerAuthorized, loadOwnerData]);

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthErrorCode('');
    setAuthNotice('');

    const cleanEmail = emailInput.trim();
    if (!cleanEmail || !passwordInput) {
      setAuthError('Please enter both your User ID (email) and password.');
      return;
    }

    if (passwordMode === 'create') {
      if (passwordInput.length < 6) {
        setAuthError('Password must be at least 6 characters.');
        return;
      }
      if (passwordInput !== confirmPasswordInput) {
        setAuthError('Passwords do not match.');
        return;
      }
    }

    setAuthLoading(true);
    try {
      if (passwordMode === 'signin') {
        await signInWithEmailAndPassword(auth, cleanEmail, passwordInput);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, passwordInput);
        await sendEmailVerification(cred.user).catch(() => null);
        setAuthNotice(
          'Account created! Check your email for the verification link, click it, then press "I\u2019ve Verified \u2014 Refresh Access".'
        );
      }
      setPasswordInput('');
      setConfirmPasswordInput('');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      setAuthErrorCode(code);
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setAuthError('');
    setAuthErrorCode('');
    setAuthNotice('');
    const cleanEmail = emailInput.trim();
    if (!cleanEmail) {
      setAuthError('Enter your email ID first to receive a password reset link.');
      return;
    }
    setAuthLoading(true);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setAuthNotice(`Password link sent to ${cleanEmail}. Check inbox and spam folder.`);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      setAuthErrorCode(code);
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAttachPasswordToExistingAccount = async () => {
    setAuthError('');
    setAuthErrorCode('');
    setAuthNotice('');

    const cleanEmail = emailInput.trim();
    if (!cleanEmail) {
      setAuthError('Enter your owner email address first.');
      return;
    }
    if (passwordInput.length < 6) {
      setAuthError('Enter a password of at least 6 characters first.');
      return;
    }
    if (passwordMode === 'create' && passwordInput !== confirmPasswordInput) {
      setAuthError('Passwords do not match.');
      return;
    }

    setAuthLoading(true);
    let openedNewGoogleSession = false;
    let completedPasswordSignIn = false;
    try {
      let targetUser: User;
      const current = auth.currentUser;
      if (current && (current.email || '').toLowerCase() === cleanEmail.toLowerCase()) {
        const reauth = await reauthenticateWithPopup(current, googleProvider);
        targetUser = reauth.user;
      } else {
        openedNewGoogleSession = true;
        const cred = await signInWithPopup(auth, googleProvider);
        targetUser = cred.user;
      }

      if ((targetUser.email || '').toLowerCase() !== cleanEmail.toLowerCase()) {
        setAuthError(`Please choose the ${cleanEmail} account in the verification popup to save its password.`);
        return;
      }

      const hasPasswordProvider = targetUser.providerData.some((p) => p.providerId === 'password');
      if (hasPasswordProvider) {
        await updatePassword(targetUser, passwordInput);
      } else {
        await linkWithCredential(
          targetUser,
          EmailAuthProvider.credential(cleanEmail, passwordInput)
        );
      }

      await signOut(auth);
      await signInWithEmailAndPassword(auth, cleanEmail, passwordInput);
      completedPasswordSignIn = true;
      setPasswordInput('');
      setConfirmPasswordInput('');
      setAuthNotice('Password saved! Signed in to Owner\u2019s Corner with Email & Password.');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      setAuthErrorCode(code);
      const message = mapFirebaseAuthError(err);
      if (message) {
        setAuthError(message);
      }
    } finally {
      if (!completedPasswordSignIn && openedNewGoogleSession) {
        await signOut(auth).catch(() => null);
      }
      setAuthLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!user) return;
    setAuthError('');
    try {
      await sendEmailVerification(user);
      setAuthNotice('Verification email sent. Check your inbox and spam folder.');
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    }
  };

  const handleRefreshVerification = async () => {
    if (!user) return;
    setCheckingRole(true);
    try {
      await user.reload();
      await verifyAuthorization(auth.currentUser);
    } catch {
      setCheckingRole(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setIsOwnerAuthorized(false);
    setProducts([]);
    setOrders([]);
    setAdmins([]);
    setAuthNotice('');
    setAuthError('');
  };

  const handleSaveProduct = async (input: ProductInput, existingId?: string) => {
    if (!user) return;
    setSavingProduct(true);
    try {
      if (existingId) {
        await updateDoc(doc(db, 'products', existingId), {
          ...input,
          updatedAt: serverTimestamp(),
        });
        showToast(`Updated "${input.name}".`);
      } else {
        const id = `${sanitizeSlugId(input.name)}-${Math.floor(100 + Math.random() * 899)}`;
        await setDoc(doc(db, 'products', id), {
          ...input,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast(`Added "${input.name}" to catalog.`);
      }
      setFormOpen(false);
      setEditingProduct(null);
      await loadOwnerData();
      onProductsChanged();
    } catch (err) {
      handleFirestoreError(
        err,
        existingId ? OperationType.UPDATE : OperationType.CREATE,
        existingId ? `products/${existingId}` : 'products'
      );
    } finally {
      setSavingProduct(false);
    }
  };

  const handleToggleVisibility = async (product: ProductRecord) => {
    try {
      await updateDoc(doc(db, 'products', product.id), {
        isActive: !product.isActive,
        updatedAt: serverTimestamp(),
      });
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? { ...p, isActive: !p.isActive } : p))
      );
      onProductsChanged();
      showToast(product.isActive ? `Hidden "${product.name}".` : `Published "${product.name}".`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
    }
  };

  const handleDeleteProduct = async () => {
    if (!deleteTarget) return;
    try {
      await deleteDoc(doc(db, 'products', deleteTarget.id));
      setProducts((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      setDeleteTarget(null);
      onProductsChanged();
      showToast(`Deleted "${deleteTarget.name}".`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `products/${deleteTarget.id}`);
    }
  };

  const handleSaveHeroPhoto = async (dataUrl: string) => {
    if (!user) return;
    setSavingHero(true);
    try {
      await saveUploadedImage(
        HERO_IMAGE_DOC_ID,
        dataUrl,
        `${storeSettings.storeName} hero banner`,
        user.uid
      );
      onHeroImageChanged(dataUrl);
      setHeroEditorOpen(false);
      showToast('Homepage hero photo updated.');
    } finally {
      setSavingHero(false);
    }
  };

  const handleResetHeroPhoto = async () => {
    try {
      await deleteUploadedImage(HERO_IMAGE_DOC_ID);
      onHeroImageChanged(HERO_IMAGE_PATH);
      showToast('Hero photo reset to default.');
    } catch {
      onHeroImageChanged(HERO_IMAGE_PATH);
    }
  };

  const handleUpdateOrderStatus = async (order: OrderRecord, status: OrderStatus) => {
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status } : o)));
      if (selectedOrder?.id === order.id) {
        setSelectedOrder({ ...order, status });
      }
      showToast(`Order ${order.orderRef} marked ${STATUS_LABELS[status]}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleSaveOrderNote = async () => {
    if (!selectedOrder) return;
    setSavingOrder(true);
    const cleanNote = ownerNoteDraft.trim().slice(0, VALIDATION_LIMITS.noteMax);
    try {
      await updateDoc(doc(db, 'orders', selectedOrder.id), {
        ownerNote: cleanNote,
        updatedAt: serverTimestamp(),
      });
      setOrders((prev) =>
        prev.map((o) => (o.id === selectedOrder.id ? { ...o, ownerNote: cleanNote } : o))
      );
      setSelectedOrder({ ...selectedOrder, ownerNote: cleanNote });
      showToast('Owner note saved.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${selectedOrder.id}`);
    } finally {
      setSavingOrder(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingSettings(true);
    const payload: StoreSettings = {
      storeName: settingsDraft.storeName.trim().slice(0, VALIDATION_LIMITS.storeNameMax) || 'Nya Jiwan',
      tagline: settingsDraft.tagline.trim().slice(0, VALIDATION_LIMITS.taglineMax),
      bannerText: settingsDraft.bannerText.trim().slice(0, VALIDATION_LIMITS.bannerTextMax),
      bannerActive: Boolean(settingsDraft.bannerActive),
      freeDeliveryThreshold: Math.max(0, Math.round(Number(settingsDraft.freeDeliveryThreshold) || 0)),
      deliveryFee: Math.max(0, Math.round(Number(settingsDraft.deliveryFee) || 0)),
      contactPhone: settingsDraft.contactPhone.trim().slice(0, VALIDATION_LIMITS.contactPhoneMax),
      contactEmail: settingsDraft.contactEmail.trim().slice(0, VALIDATION_LIMITS.emailMax),
      address: settingsDraft.address.trim().slice(0, VALIDATION_LIMITS.storeAddressMax),
      businessHours: settingsDraft.businessHours.trim().slice(0, VALIDATION_LIMITS.hoursMax),
      ownerId: user.uid,
    };
    try {
      await setDoc(doc(db, 'storeSettings', 'main'), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      onSettingsUpdated(payload);
      showToast('Store settings saved.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'storeSettings/main');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAddManager = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !isPrimaryOwner) return;
    const uid = newAdminUid.trim();
    const label = newAdminLabel.trim().slice(0, VALIDATION_LIMITS.labelMax);
    if (!VALIDATION_LIMITS.idPattern.test(uid) || label.length < VALIDATION_LIMITS.labelMin) {
      showToast('Enter a valid Firebase UID and label.');
      return;
    }
    setSavingAdmin(true);
    try {
      await setDoc(doc(db, 'admins', uid), {
        label,
        role: 'manager',
        active: true,
        addedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewAdminUid('');
      setNewAdminLabel('');
      showToast(`Granted Owner's Corner access to ${label}.`);
      await loadOwnerData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `admins/${uid}`);
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleRemoveManager = async (member: AdminMemberRecord) => {
    if (!isPrimaryOwner) return;
    try {
      await deleteDoc(doc(db, 'admins', member.id));
      setAdmins((prev) => prev.filter((a) => a.id !== member.id));
      showToast(`Revoked access for ${member.label}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `admins/${member.id}`);
    }
  };

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchCat = productCategoryFilter === 'All' || p.category === productCategoryFilter;
      const q = productSearch.trim().toLowerCase();
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.sanskritName.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [products, productSearch, productCategoryFilter]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const matchStatus = orderStatusFilter === 'all' || o.status === orderStatusFilter;
      const q = orderSearch.trim().toLowerCase();
      const matchSearch =
        !q ||
        o.orderRef.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.phone.toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [orders, orderSearch, orderStatusFilter]);

  const activeCount = products.filter((p) => p.isActive).length;
  const lowStockProducts = products.filter((p) => p.stock <= 10);
  const pendingOrdersCount = orders.filter((o) => o.status === 'pending').length;
  const grossRevenue = orders
    .filter((o) => o.status !== 'cancelled')
    .reduce((sum, o) => sum + o.totalAmount, 0);

  // --- Gate 1: Auth loading ---
  if (!authReady || checkingRole) {
    return (
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-6">
        <p className="text-sm text-[#526058]">Verifying Owner&apos;s Corner access...</p>
      </div>
    );
  }

  // --- Gate 2: Not signed in OR currently signed in via Google (customers only) ---
  if (!user || !isPasswordSession) {
    return (
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-6 bg-[#F8F9F7]">
        <div className="max-w-md w-full bg-white border border-[#E0E5DC] p-7 md:p-9">
          <div className="w-10 h-10 bg-[#F1F3EE] text-[#1F4A38] flex items-center justify-center mb-4">
            <Lock className="w-4 h-4" />
          </div>
          <h1 className="font-display text-3xl font-semibold text-[#18221D]">
            Owner&apos;s Corner
          </h1>
          <p className="text-sm text-[#526058] mt-1.5 leading-relaxed">
            Restricted access for {storeSettings.storeName}. Only verified Email &amp; Password sign-in is allowed here — Google Sign-In accounts cannot open Owner&apos;s Corner.
          </p>

          {user && !isPasswordSession && (
            <div className="mt-4 p-3 bg-[#FDF6E9] border border-[#E9D3A8] text-xs text-[#9A6B25] leading-relaxed flex flex-col gap-2">
              <span>
                Currently signed in via Google as <span className="font-mono-nums">{user.email}</span>. Google accounts cannot access Owner&apos;s Corner.
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="self-start underline font-medium cursor-pointer"
              >
                Sign out Google session
              </button>
            </div>
          )}

          {authError && (
            <div className="mt-4 p-3 bg-[#FEF3F2] border border-[#FECDCA] text-xs text-[#B42318] leading-relaxed space-y-2.5">
              <p>{authError}</p>
              {authErrorCode === 'auth/operation-not-allowed' && (
                <a
                  href={FIREBASE_AUTH_PROVIDERS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block underline font-medium text-[#8B1A12]"
                >
                  Open Firebase Sign-in Method Settings
                </a>
              )}
              {authErrorCode === 'auth/email-already-in-use' && (
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={handleAttachPasswordToExistingAccount}
                    className="w-full h-9 px-3 text-xs font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] disabled:opacity-60 cursor-pointer"
                  >
                    Save this password on existing account
                  </button>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      className="underline font-medium text-[#8B1A12] cursor-pointer"
                    >
                      Send password link to email
                    </button>
                    <a
                      href={FIREBASE_AUTH_USERS_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline font-medium text-[#8B1A12]"
                    >
                      Manage users in Firebase Console
                    </a>
                  </div>
                </div>
              )}
              {(authErrorCode === 'auth/invalid-credential' ||
                authErrorCode === 'auth/wrong-password' ||
                authErrorCode === 'auth/user-not-found') && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={() => {
                      setPasswordMode('create');
                      setAuthError('');
                      setAuthErrorCode('');
                      setConfirmPasswordInput('');
                      setAuthNotice(
                        'Confirm your password below, then click "Save password on existing account (no delete)".'
                      );
                    }}
                    className="underline font-medium text-[#1F4A38] cursor-pointer"
                  >
                    Set / update password on existing account
                  </button>
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    className="underline font-medium text-[#8B1A12] cursor-pointer"
                  >
                    Send password link to email
                  </button>
                </div>
              )}
            </div>
          )}

          {authNotice && (
            <div className="mt-4 p-3 bg-[#EEF4F0] border border-[#C6DACB] text-xs text-[#1F4A38] leading-relaxed">
              {authNotice}
            </div>
          )}

          <form onSubmit={handlePasswordSubmit} className="mt-5 space-y-3.5 text-sm">
            <div className="flex items-center gap-4 text-xs border-b border-[#E0E5DC] pb-2">
              <button
                type="button"
                onClick={() => {
                  setPasswordMode('signin');
                  setAuthError('');
                  setAuthErrorCode('');
                }}
                className={`pb-1 cursor-pointer ${
                  passwordMode === 'signin'
                    ? 'font-semibold text-[#1F4A38] border-b-2 border-[#1F4A38] -mb-[9px]'
                    : 'text-[#526058]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setPasswordMode('create');
                  setAuthError('');
                  setAuthErrorCode('');
                }}
                className={`pb-1 cursor-pointer ${
                  passwordMode === 'create'
                    ? 'font-semibold text-[#1F4A38] border-b-2 border-[#1F4A38] -mb-[9px]'
                    : 'text-[#526058]'
                }`}
              >
                Create Account
              </button>
            </div>

            <div>
              <label htmlFor="owner-email" className="block text-xs font-medium text-[#18221D] mb-1">
                Owner User ID (Email)
              </label>
              <input
                id="owner-email"
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="labheshchandra@gmail.com"
                className="w-full h-10 px-3 border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38]"
              />
            </div>

            <div>
              <label htmlFor="owner-pass" className="block text-xs font-medium text-[#18221D] mb-1">
                Password
              </label>
              <div className="relative">
                <input
                  id="owner-pass"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder={passwordMode === 'create' ? 'Create strong password (min 6 chars)' : 'Enter password'}
                  className="w-full h-10 pl-3 pr-10 border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#526058] hover:text-[#18221D] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {passwordMode === 'create' && (
              <div>
                <label htmlFor="owner-pass-confirm" className="block text-xs font-medium text-[#18221D] mb-1">
                  Confirm Password
                </label>
                <input
                  id="owner-pass-confirm"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmPasswordInput}
                  onChange={(e) => setConfirmPasswordInput(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full h-10 px-3 border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full h-11 text-sm font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {authLoading
                ? 'Please wait...'
                : passwordMode === 'create'
                  ? 'Create Owner Account'
                  : 'Sign In to Owner\u2019s Corner'}
            </button>

            {passwordMode === 'create' && (
              <button
                type="button"
                disabled={authLoading}
                onClick={handleAttachPasswordToExistingAccount}
                className="w-full h-10 text-xs font-medium text-[#1F4A38] border border-[#1F4A38] hover:bg-[#EEF4F0] disabled:opacity-60 transition-colors cursor-pointer"
              >
                Save password on existing account (no delete)
              </button>
            )}

            <button
              type="button"
              onClick={handleForgotPassword}
              disabled={authLoading}
              className="w-full text-center text-xs text-[#526058] hover:text-[#1F4A38] hover:underline disabled:opacity-60 cursor-pointer"
            >
              Set / Reset password via email link
            </button>
          </form>

          <button
            type="button"
            onClick={onExit}
            className="mt-5 pt-4 border-t border-[#E0E5DC] w-full py-1 text-xs font-medium text-[#526058] hover:text-[#18221D] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return to Storefront
          </button>
        </div>
      </div>
    );
  }

  // --- Gate 3: Signed in but email not verified yet ---
  if (!user.emailVerified) {
    return (
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-6 bg-[#F8F9F7]">
        <div className="max-w-md w-full bg-white border border-[#E0E5DC] p-8 space-y-4">
          <div className="w-10 h-10 bg-[#FDF6E9] text-[#9A6B25] flex items-center justify-center">
            <Lock className="w-4 h-4" />
          </div>
          <h1 className="font-display text-3xl font-semibold text-[#18221D]">
            Verify Your Email ID
          </h1>
          <p className="text-sm text-[#526058] leading-relaxed">
            A verification link is required for <span className="font-mono-nums text-[#18221D]">{user.email}</span> before opening Owner&apos;s Corner.
          </p>
          {authNotice && (
            <div className="p-3 bg-[#EEF4F0] border border-[#C6DACB] text-xs text-[#1F4A38]">
              {authNotice}
            </div>
          )}
          {authError && (
            <div className="p-3 bg-[#FEF3F2] border border-[#FECDCA] text-xs text-[#B42318]">
              {authError}
            </div>
          )}
          <div className="flex flex-col gap-2.5 pt-2">
            <button
              type="button"
              onClick={handleRefreshVerification}
              className="w-full h-11 text-sm font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] cursor-pointer"
            >
              I&apos;ve Verified — Refresh Access
            </button>
            <button
              type="button"
              onClick={handleResendVerification}
              className="w-full h-10 text-xs font-medium border border-[#D4DBD0] text-[#18221D] hover:bg-[#F1F3EE] cursor-pointer"
            >
              Resend Verification Email
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full h-9 text-xs text-[#526058] hover:text-[#18221D] cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- Gate 4: Signed in & verified, but NOT authorized ---
  if (!isOwnerAuthorized) {
    return (
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-6 bg-[#F8F9F7]">
        <div className="max-w-md w-full bg-white border border-[#E0E5DC] p-8 md:p-10">
          <div className="w-10 h-10 bg-[#FEF3F2] text-[#B42318] flex items-center justify-center mb-5">
            <Lock className="w-4 h-4" />
          </div>
          <h1 className="font-display text-3xl font-semibold text-[#18221D]">
            Access Restricted
          </h1>
          <p className="text-sm text-[#526058] mt-2 leading-relaxed">
            You are signed in as{' '}
            <span className="font-mono-nums text-[#18221D]">{user.email}</span>, which is not yet approved for Owner&apos;s Corner.
          </p>
          <p className="text-xs text-[#526058] mt-3 leading-relaxed">
            To approve this ID, ask the primary owner (<span className="font-mono-nums text-[#18221D]">{AUTHORIZED_OWNER_EMAIL}</span>) to add your UID inside Store Settings:
          </p>
          <p className="mt-2 p-2.5 bg-[#F8F9F7] border border-[#E0E5DC] font-mono-nums text-xs text-[#18221D] break-all">
            {user.uid}
          </p>

          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full h-11 text-sm font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] transition-colors cursor-pointer"
            >
              Sign Out &amp; Switch Account
            </button>
            <button
              type="button"
              onClick={onExit}
              className="w-full h-10 text-xs font-medium border border-[#D4DBD0] text-[#18221D] hover:bg-[#F1F3EE] cursor-pointer"
            >
              Return to Storefront
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- Authorized Owner's Corner Workspace ---
  const navItems: { id: OwnerTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'products', label: 'Products', icon: Package },
    { id: 'orders', label: 'Orders', icon: ShoppingBag },
    { id: 'settings', label: 'Store Settings', icon: Settings },
  ];

  const isCustomHero = heroImageSrc !== HERO_IMAGE_PATH;

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#F8F9F7] flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="lg:w-64 shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-[#E0E5DC] flex flex-col">
        <div className="p-5 border-b border-[#E0E5DC]">
          <p className="font-display text-xl font-semibold text-[#18221D]">
            Owner&apos;s Corner
          </p>
          <p className="text-xs text-[#526058] mt-1 truncate font-mono-nums">
            {user.email}
          </p>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex items-center gap-2.5 px-3 py-2 text-sm whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                tab === id
                  ? 'bg-[#F1F3EE] text-[#1F4A38] font-medium'
                  : 'text-[#526058] hover:text-[#18221D] hover:bg-[#F8F9F7]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
              {id === 'orders' && pendingOrdersCount > 0 && (
                <span className="ml-auto font-mono-nums text-xs text-[#9A6B25]">
                  {pendingOrdersCount}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="mt-auto p-3 border-t border-[#E0E5DC] hidden lg:flex flex-col gap-1">
          <button
            type="button"
            onClick={onExit}
            className="flex items-center gap-2.5 px-3 py-2 text-sm text-[#526058] hover:text-[#18221D] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>View Storefront</span>
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="flex items-center gap-2.5 px-3 py-2 text-sm text-[#B42318] hover:bg-[#FEF3F2] cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-5 md:p-8 max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#E0E5DC]">
          <div>
            <p className="text-xs text-[#526058]">
              {storeSettings.storeName} / Owner&apos;s Corner /{' '}
              <span className="text-[#18221D]">{navItems.find((n) => n.id === tab)?.label}</span>
            </p>
            <h1 className="font-display text-3xl font-semibold text-[#18221D] mt-1">
              {navItems.find((n) => n.id === tab)?.label}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            {toast && (
              <span className="inline-flex items-center gap-1.5 text-xs text-[#1F4A38] bg-[#EEF4F0] px-3 py-1.5">
                <Check className="w-3.5 h-3.5" />
                {toast}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingProduct(null);
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Product
            </button>
          </div>
        </div>

        {dataLoading ? (
          <div className="py-16 text-sm text-[#526058]">Loading dispensary records...</div>
        ) : (
          <>
            {/* OVERVIEW TAB */}
            {tab === 'overview' && (
              <div className="mt-6 space-y-8">
                <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#E0E5DC] bg-white divide-y lg:divide-y-0 lg:divide-x divide-[#E0E5DC]">
                  <div className="p-5">
                    <p className="text-xs text-[#526058]">Active Listings</p>
                    <p className="font-mono-nums text-2xl font-medium text-[#18221D] mt-1">
                      {activeCount}
                    </p>
                  </div>
                  <div className="p-5">
                    <p className="text-xs text-[#526058]">Low Stock (10 or fewer)</p>
                    <p className="font-mono-nums text-2xl font-medium text-[#18221D] mt-1">
                      {lowStockProducts.length}
                    </p>
                  </div>
                  <div className="p-5">
                    <p className="text-xs text-[#526058]">Pending Orders</p>
                    <p className="font-mono-nums text-2xl font-medium text-[#9A6B25] mt-1">
                      {pendingOrdersCount}
                    </p>
                  </div>
                  <div className="p-5">
                    <p className="text-xs text-[#526058]">Recorded Sales</p>
                    <p className="font-mono-nums text-2xl font-medium text-[#18221D] mt-1">
                      {formatINR(grossRevenue)}
                    </p>
                  </div>
                </div>

                {products.length === 0 && (
                  <div className="bg-white border border-[#E0E5DC] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-2xl font-semibold text-[#18221D]">
                        No products added yet
                      </h2>
                      <p className="text-sm text-[#526058] mt-1">
                        Click &ldquo;Add Product&rdquo; to upload your own {storeSettings.storeName} product photo, price, and details.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingProduct(null);
                        setFormOpen(true);
                      }}
                      className="px-5 py-2.5 text-sm font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Add First Product
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white border border-[#E0E5DC]">
                    <div className="px-5 py-4 border-b border-[#E0E5DC] flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-[#18221D]">Recent Orders</h2>
                      <button
                        type="button"
                        onClick={() => setTab('orders')}
                        className="text-xs text-[#1F4A38] hover:underline cursor-pointer"
                      >
                        View all
                      </button>
                    </div>
                    {orders.length === 0 ? (
                      <p className="p-5 text-sm text-[#526058]">
                        No customer orders received yet. Orders placed from the storefront bag appear here.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#E0E5DC]">
                        {orders.slice(0, 5).map((order) => (
                          <div key={order.id} className="px-5 py-3.5 flex items-center justify-between gap-3 text-sm">
                            <div className="min-w-0">
                              <p className="font-medium text-[#18221D] truncate">
                                <span className="font-mono-nums mr-2">{order.orderRef}</span>
                                {order.customerName}
                              </p>
                              <p className="text-xs text-[#526058]">
                                {STATUS_LABELS[order.status]} · {order.paymentMode}
                              </p>
                            </div>
                            <span className="font-mono-nums font-medium text-[#18221D] shrink-0">
                              {formatINR(order.totalAmount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-white border border-[#E0E5DC]">
                    <div className="px-5 py-4 border-b border-[#E0E5DC] flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-[#18221D]">Low Stock Watchlist</h2>
                      <button
                        type="button"
                        onClick={() => setTab('products')}
                        className="text-xs text-[#1F4A38] hover:underline cursor-pointer"
                      >
                        Manage inventory
                      </button>
                    </div>
                    {lowStockProducts.length === 0 ? (
                      <p className="p-5 text-sm text-[#526058]">
                        {products.length === 0
                          ? 'Add products to track stock thresholds.'
                          : 'All current products have healthy stock above 10 units.'}
                      </p>
                    ) : (
                      <div className="divide-y divide-[#E0E5DC]">
                        {lowStockProducts.slice(0, 5).map((p) => (
                          <div key={p.id} className="px-5 py-3.5 flex items-center justify-between gap-3 text-sm">
                            <div className="min-w-0">
                              <p className="font-medium text-[#18221D] truncate">{p.name}</p>
                              <p className="text-xs text-[#526058] font-mono-nums">{p.sku} · {p.weight}</p>
                            </div>
                            <span className="font-mono-nums text-xs font-medium text-[#B42318]">
                              {p.stock} left
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* PRODUCTS TAB */}
            {tab === 'products' && (
              <div className="mt-6 space-y-5">
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[#526058] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Search by product name, Sanskrit name, or SKU..."
                      className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38]"
                    />
                  </div>
                  <select
                    value={productCategoryFilter}
                    onChange={(e) => setProductCategoryFilter(e.target.value)}
                    className="h-10 px-3 text-sm bg-white border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38]"
                  >
                    <option value="All">All Categories</option>
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                {products.length === 0 ? (
                  <div className="bg-white border border-[#E0E5DC] p-10 text-center space-y-4">
                    <p className="font-display text-2xl text-[#18221D]">No products added yet</p>
                    <p className="text-sm text-[#526058]">
                      Add your own {storeSettings.storeName} product with photo, pricing, and stock.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingProduct(null);
                        setFormOpen(true);
                      }}
                      className="px-5 py-2 text-sm font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] cursor-pointer"
                    >
                      Add First Product
                    </button>
                  </div>
                ) : (
                  <div className="bg-white border border-[#E0E5DC] overflow-x-auto">
                    <table className="w-full text-sm text-left min-w-[740px]">
                      <thead>
                        <tr className="border-b border-[#E0E5DC] text-xs font-medium text-[#526058] bg-[#F8F9F7]">
                          <th className="py-3 px-4">Product</th>
                          <th className="py-3 px-4">Category</th>
                          <th className="py-3 px-4 text-right">MRP</th>
                          <th className="py-3 px-4 text-right">Sale Price</th>
                          <th className="py-3 px-4 text-right">Stock</th>
                          <th className="py-3 px-4">Display</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E0E5DC]">
                        {filteredProducts.map((product) => (
                          <tr key={product.id} className="hover:bg-[#F8F9F7]/70">
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingProduct(product);
                                    setFormOpen(true);
                                  }}
                                  title="Edit product photo and details"
                                  className="w-11 h-11 bg-[#EEF1EB] shrink-0 overflow-hidden border border-[#E0E5DC] cursor-pointer"
                                >
                                  <ProductArtwork
                                    imageUrl={product.imageUrl}
                                    name={product.name}
                                    category={product.category}
                                    weight={product.weight}
                                  />
                                </button>
                                <div className="min-w-0">
                                  <p className="font-medium text-[#18221D] truncate">
                                    {product.name}
                                  </p>
                                  <p className="text-xs text-[#526058] font-mono-nums">
                                    {product.sku} · {product.weight}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-[#526058]">{product.category}</td>
                            <td className="py-3 px-4 text-right font-mono-nums text-[#526058]">
                              {formatINR(product.price)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-nums font-medium text-[#18221D]">
                              {product.salePrice > 0 && product.salePrice < product.price
                                ? formatINR(product.salePrice)
                                : '—'}
                            </td>
                            <td
                              className={`py-3 px-4 text-right font-mono-nums ${
                                product.stock <= 10 ? 'text-[#B42318] font-medium' : 'text-[#18221D]'
                              }`}
                            >
                              {product.stock}
                            </td>
                            <td className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() => handleToggleVisibility(product)}
                                className="inline-flex items-center gap-1.5 text-xs text-[#18221D] hover:text-[#1F4A38] cursor-pointer"
                              >
                                {product.isActive ? (
                                  <>
                                    <Eye className="w-3.5 h-3.5 text-[#1F4A38]" />
                                    Visible
                                  </>
                                ) : (
                                  <>
                                    <EyeOff className="w-3.5 h-3.5 text-[#526058]" />
                                    Hidden
                                  </>
                                )}
                              </button>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingProduct(product);
                                    setFormOpen(true);
                                  }}
                                  aria-label={`Edit ${product.name}`}
                                  className="p-1.5 text-[#526058] hover:text-[#1F4A38] cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(product)}
                                  aria-label={`Delete ${product.name}`}
                                  className="p-1.5 text-[#526058] hover:text-[#B42318] cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ORDERS TAB */}
            {tab === 'orders' && (
              <div className="mt-6 space-y-5">
                <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
                  <div className="flex flex-wrap gap-1 p-1 bg-[#EEF1EB] w-fit">
                    {(['all', ...ORDER_STATUSES] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setOrderStatusFilter(status)}
                        className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          orderStatusFilter === status
                            ? 'bg-white text-[#18221D]'
                            : 'text-[#526058] hover:text-[#18221D]'
                        }`}
                      >
                        {status === 'all' ? 'All' : STATUS_LABELS[status]}
                      </button>
                    ))}
                  </div>
                  <div className="relative w-full md:w-72">
                    <Search className="w-4 h-4 text-[#526058] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Search ref, name, or phone..."
                      className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38]"
                    />
                  </div>
                </div>

                {filteredOrders.length === 0 ? (
                  <div className="bg-white border border-[#E0E5DC] p-10 text-center">
                    <p className="font-display text-2xl text-[#18221D]">No orders match</p>
                    <p className="text-sm text-[#526058] mt-1">
                      Orders placed via the online bag are stored privately here for owner review.
                    </p>
                  </div>
                ) : (
                  <div className="bg-white border border-[#E0E5DC] overflow-x-auto">
                    <table className="w-full text-sm text-left min-w-[780px]">
                      <thead>
                        <tr className="border-b border-[#E0E5DC] text-xs font-medium text-[#526058] bg-[#F8F9F7]">
                          <th className="py-3 px-4">Order Ref</th>
                          <th className="py-3 px-4">Customer</th>
                          <th className="py-3 px-4">Items</th>
                          <th className="py-3 px-4">Payment</th>
                          <th className="py-3 px-4 text-right">Total</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E0E5DC]">
                        {filteredOrders.map((order) => (
                          <tr key={order.id} className="hover:bg-[#F8F9F7]/70">
                            <td className="py-3 px-4 font-mono-nums font-medium text-[#18221D]">
                              {order.orderRef}
                            </td>
                            <td className="py-3 px-4">
                              <p className="font-medium text-[#18221D]">{order.customerName}</p>
                              <p className="text-xs text-[#526058] font-mono-nums">{order.phone}</p>
                            </td>
                            <td className="py-3 px-4 text-[#526058] font-mono-nums">
                              {order.items.reduce((sum, i) => sum + i.quantity, 0)}
                            </td>
                            <td className="py-3 px-4 text-[#526058]">{order.paymentMode}</td>
                            <td className="py-3 px-4 text-right font-mono-nums font-medium text-[#18221D]">
                              {formatINR(order.totalAmount)}
                            </td>
                            <td className="py-3 px-4">
                              <select
                                value={order.status}
                                onChange={(e) =>
                                  handleUpdateOrderStatus(order, e.target.value as OrderStatus)
                                }
                                className={`px-2 py-1 text-xs font-medium border-0 cursor-pointer focus:outline-none ${STATUS_STYLES[order.status]}`}
                              >
                                {ORDER_STATUSES.map((st) => (
                                  <option key={st} value={st} className="bg-white text-[#18221D]">
                                    {STATUS_LABELS[st]}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedOrder(order);
                                  setOwnerNoteDraft(order.ownerNote || '');
                                }}
                                className="text-xs font-medium text-[#1F4A38] hover:underline cursor-pointer"
                              >
                                Inspect
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* SETTINGS TAB */}
            {tab === 'settings' && (
              <div className="mt-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 space-y-6">
                  {/* Homepage Hero Banner Photo */}
                  <div className="bg-white border border-[#E0E5DC] p-6 space-y-4">
                    <div className="flex items-center justify-between gap-3 pb-2 border-b border-[#E0E5DC]">
                      <h2 className="font-display text-2xl font-semibold text-[#18221D]">
                        Homepage Hero Photo
                      </h2>
                      <span className="text-xs text-[#526058]">
                        {isCustomHero ? 'Custom upload' : 'Default photo'}
                      </span>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-4 items-start">
                      <div className="w-full sm:w-56 aspect-[16/10] bg-[#EEF1EB] overflow-hidden border border-[#E0E5DC] shrink-0">
                        <img
                          src={heroImageSrc}
                          alt="Homepage hero banner"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="space-y-3">
                        <p className="text-xs text-[#526058] leading-relaxed">
                          Upload your own shop, herb display, or product collection banner photo. You can crop, rotate, and tune brightness before publishing.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setHeroEditorOpen(true)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            Upload / Change Photo
                          </button>
                          <button
                            type="button"
                            onClick={() => setHeroEditorOpen(true)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#D4DBD0] text-[#18221D] hover:bg-[#F1F3EE] cursor-pointer"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            Edit / Crop
                          </button>
                          {isCustomHero && (
                            <button
                              type="button"
                              onClick={handleResetHeroPhoto}
                              className="px-3.5 py-2 text-xs font-medium text-[#B42318] border border-[#FECDCA] hover:bg-[#FEF3F2] cursor-pointer"
                            >
                              Reset Default
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Storefront Form */}
                  <form
                    onSubmit={handleSaveSettings}
                    className="bg-white border border-[#E0E5DC] p-6 space-y-4 text-sm"
                  >
                    <h2 className="font-display text-2xl font-semibold text-[#18221D] pb-2 border-b border-[#E0E5DC]">
                      Storefront Display &amp; Policies
                    </h2>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="st-name" className="block text-xs font-medium text-[#18221D] mb-1">
                          Store Name
                        </label>
                        <input
                          id="st-name"
                          type="text"
                          required
                          maxLength={VALIDATION_LIMITS.storeNameMax}
                          value={settingsDraft.storeName}
                          onChange={(e) =>
                            setSettingsDraft((s) => ({ ...s, storeName: e.target.value }))
                          }
                          className="w-full h-10 px-3 border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38]"
                        />
                      </div>
                      <div>
                        <label htmlFor="st-phone" className="block text-xs font-medium text-[#18221D] mb-1">
                          Contact &amp; WhatsApp Number
                        </label>
                        <input
                          id="st-phone"
                          type="tel"
                          maxLength={VALIDATION_LIMITS.contactPhoneMax}
                          value={settingsDraft.contactPhone}
                          onChange={(e) =>
                            setSettingsDraft((s) => ({ ...s, contactPhone: e.target.value }))
                          }
                          placeholder="+91 98XXXXXXXX"
                          className="w-full h-10 px-3 border border-[#D4DBD0] font-mono-nums focus:outline-none focus:border-[#1F4A38]"
                        />
                        <p className="text-[11px] text-[#526058] mt-1">
                          Powers Call &amp; WhatsApp buttons on the website.
                        </p>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="st-tagline" className="block text-xs font-medium text-[#18221D] mb-1">
                        Hero &amp; Footer Tagline
                      </label>
                      <textarea
                        id="st-tagline"
                        rows={2}
                        maxLength={VALIDATION_LIMITS.taglineMax}
                        value={settingsDraft.tagline}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, tagline: e.target.value }))
                        }
                        className="w-full px-3 py-2 border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38] resize-none"
                      />
                    </div>

                    <div className="pt-2 border-t border-[#E0E5DC] space-y-3">
                      <label className="inline-flex items-center gap-2 text-sm text-[#18221D] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settingsDraft.bannerActive}
                          onChange={(e) =>
                            setSettingsDraft((s) => ({ ...s, bannerActive: e.target.checked }))
                          }
                          className="accent-[#1F4A38] w-4 h-4"
                        />
                        Show top sale announcement strip
                      </label>
                      <input
                        type="text"
                        maxLength={VALIDATION_LIMITS.bannerTextMax}
                        value={settingsDraft.bannerText}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, bannerText: e.target.value }))
                        }
                        placeholder="Nya Jiwan seasonal sale live — free delivery above ₹999"
                        className="w-full h-10 px-3 border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="st-free" className="block text-xs font-medium text-[#18221D] mb-1">
                          Free Delivery Threshold (₹)
                        </label>
                        <input
                          id="st-free"
                          type="number"
                          min={0}
                          max={100000}
                          value={settingsDraft.freeDeliveryThreshold}
                          onChange={(e) =>
                            setSettingsDraft((s) => ({
                              ...s,
                              freeDeliveryThreshold: Number(e.target.value),
                            }))
                          }
                          className="w-full h-10 px-3 border border-[#D4DBD0] font-mono-nums focus:outline-none focus:border-[#1F4A38]"
                        />
                      </div>
                      <div>
                        <label htmlFor="st-fee" className="block text-xs font-medium text-[#18221D] mb-1">
                          Standard Delivery Fee (₹)
                        </label>
                        <input
                          id="st-fee"
                          type="number"
                          min={0}
                          max={5000}
                          value={settingsDraft.deliveryFee}
                          onChange={(e) =>
                            setSettingsDraft((s) => ({
                              ...s,
                              deliveryFee: Number(e.target.value),
                            }))
                          }
                          className="w-full h-10 px-3 border border-[#D4DBD0] font-mono-nums focus:outline-none focus:border-[#1F4A38]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="st-email" className="block text-xs font-medium text-[#18221D] mb-1">
                          Public Contact Email
                        </label>
                        <input
                          id="st-email"
                          type="email"
                          maxLength={VALIDATION_LIMITS.emailMax}
                          value={settingsDraft.contactEmail}
                          onChange={(e) =>
                            setSettingsDraft((s) => ({ ...s, contactEmail: e.target.value }))
                          }
                          className="w-full h-10 px-3 border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38]"
                        />
                      </div>
                      <div>
                        <label htmlFor="st-hours" className="block text-xs font-medium text-[#18221D] mb-1">
                          Business Hours
                        </label>
                        <input
                          id="st-hours"
                          type="text"
                          maxLength={VALIDATION_LIMITS.hoursMax}
                          value={settingsDraft.businessHours}
                          onChange={(e) =>
                            setSettingsDraft((s) => ({ ...s, businessHours: e.target.value }))
                          }
                          className="w-full h-10 px-3 border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38]"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="st-addr" className="block text-xs font-medium text-[#18221D] mb-1">
                        Dispensary Address
                      </label>
                      <input
                        id="st-addr"
                        type="text"
                        maxLength={VALIDATION_LIMITS.storeAddressMax}
                        value={settingsDraft.address}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, address: e.target.value }))
                        }
                        className="w-full h-10 px-3 border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38]"
                      />
                    </div>

                    <div className="pt-2">
                      <button
                        type="submit"
                        disabled={savingSettings}
                        className="px-6 h-10 text-sm font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        {savingSettings ? 'Saving...' : 'Save Settings'}
                      </button>
                    </div>
                  </form>
                </div>

                {/* Authorized Access panel */}
                <div className="bg-white border border-[#E0E5DC] p-6 space-y-5 h-fit">
                  <div className="pb-2 border-b border-[#E0E5DC]">
                    <h2 className="font-display text-2xl font-semibold text-[#18221D]">
                      Authorized Access
                    </h2>
                    <p className="text-xs text-[#526058] mt-1">
                      Accounts permitted inside Owner&apos;s Corner only.
                    </p>
                  </div>

                  <div className="p-3.5 bg-[#F8F9F7] border border-[#E0E5DC] text-xs space-y-1">
                    <p className="font-semibold text-[#18221D]">Primary Owner ID</p>
                    <p className="font-mono-nums text-[#1F4A38] break-all">
                      {AUTHORIZED_OWNER_EMAIL}
                    </p>
                    <p className="text-[#526058] pt-1">
                      UID: <span className="font-mono-nums break-all">{user.uid}</span>
                    </p>
                  </div>

                  {isPrimaryOwner && (
                    <>
                      {admins.length > 0 && (
                        <ul className="divide-y divide-[#E0E5DC] text-xs">
                          {admins.map((member) => (
                            <li key={member.id} className="py-2.5 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-medium text-[#18221D] truncate">{member.label}</p>
                                <p className="font-mono-nums text-[#526058] truncate">{member.id}</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveManager(member)}
                                className="text-[#B42318] hover:underline shrink-0 cursor-pointer"
                              >
                                Revoke
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}

                      <form onSubmit={handleAddManager} className="space-y-3 pt-2 border-t border-[#E0E5DC]">
                        <p className="text-xs font-medium text-[#18221D]">Approve Another Owner / Staff UID</p>
                        <input
                          type="text"
                          value={newAdminLabel}
                          onChange={(e) => setNewAdminLabel(e.target.value)}
                          placeholder="Staff label (e.g. Store Co-Owner)"
                          className="w-full h-9 px-3 text-xs border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38]"
                        />
                        <input
                          type="text"
                          value={newAdminUid}
                          onChange={(e) => setNewAdminUid(e.target.value)}
                          placeholder="Firebase Auth UID"
                          className="w-full h-9 px-3 text-xs font-mono-nums border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38]"
                        />
                        <button
                          type="submit"
                          disabled={savingAdmin}
                          className="w-full h-9 text-xs font-medium border border-[#1F4A38] text-[#1F4A38] hover:bg-[#F1F3EE] cursor-pointer"
                        >
                          {savingAdmin ? 'Adding...' : 'Grant Access'}
                        </button>
                      </form>
                    </>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Product Add/Edit Modal */}
      <ProductFormModal
        open={formOpen}
        editingProduct={editingProduct}
        ownerId={user.uid}
        saving={savingProduct}
        onClose={() => {
          setFormOpen(false);
          setEditingProduct(null);
        }}
        onSave={handleSaveProduct}
      />

      {/* Hero Photo Editor Modal */}
      <PhotoEditorModal
        open={heroEditorOpen}
        title="Upload & Edit Homepage Hero Photo"
        initialSrc={heroImageSrc}
        aspectWidth={1280}
        aspectHeight={800}
        saving={savingHero}
        onClose={() => setHeroEditorOpen(false)}
        onApply={handleSaveHeroPhoto}
      />

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="bg-white border border-[#E0E5DC] max-w-sm w-full p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-2xl font-semibold text-[#18221D]">
              Delete product?
            </h3>
            <p className="text-sm text-[#526058]">
              Remove <span className="font-medium text-[#18221D]">{deleteTarget.name}</span> permanently from the storefront catalog.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs font-medium border border-[#D4DBD0] text-[#18221D] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteProduct}
                className="px-4 py-2 text-xs font-medium text-white bg-[#B42318] hover:bg-[#912018] cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order Inspector Drawer */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/45"
          onClick={() => setSelectedOrder(null)}
        >
          <div
            className="w-full max-w-md bg-white h-full border-l border-[#E0E5DC] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 h-16 border-b border-[#E0E5DC] flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold text-[#18221D]">
                Order {selectedOrder.orderRef}
              </h2>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                aria-label="Close order details"
                className="p-1.5 text-[#526058] hover:text-[#18221D] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-sm">
              <div className="space-y-1">
                <p className="text-xs font-medium text-[#526058]">Customer Details</p>
                <p className="font-medium text-[#18221D]">{selectedOrder.customerName}</p>
                <p className="font-mono-nums text-[#526058]">{selectedOrder.phone}</p>
                {selectedOrder.email && (
                  <p className="text-[#526058]">{selectedOrder.email}</p>
                )}
                <p className="text-[#526058] pt-1">
                  {selectedOrder.address}, {selectedOrder.city} — {selectedOrder.postalCode}
                </p>
              </div>

              <div className="border-t border-[#E0E5DC] pt-4">
                <p className="text-xs font-medium text-[#526058] mb-2">Ordered Items</p>
                <ul className="divide-y divide-[#F1F3EE]">
                  {selectedOrder.items.map((item, idx) => (
                    <li key={`${item.productId}-${idx}`} className="py-2 flex justify-between gap-3">
                      <div>
                        <p className="text-[#18221D] font-medium">{item.name}</p>
                        <p className="text-xs text-[#526058] font-mono-nums">
                          {item.weight} × {item.quantity}
                        </p>
                      </div>
                      <span className="font-mono-nums text-[#18221D]">
                        {formatINR(item.unitPrice * item.quantity)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="border-t border-[#E0E5DC] mt-3 pt-3 space-y-1">
                  <div className="flex justify-between text-xs text-[#526058]">
                    <span>Subtotal</span>
                    <span className="font-mono-nums">{formatINR(selectedOrder.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-xs text-[#526058]">
                    <span>Delivery</span>
                    <span className="font-mono-nums">
                      {selectedOrder.deliveryFee === 0 ? 'Free' : formatINR(selectedOrder.deliveryFee)}
                    </span>
                  </div>
                  <div className="flex justify-between font-semibold text-[#18221D] pt-1">
                    <span>Total ({selectedOrder.paymentMode})</span>
                    <span className="font-mono-nums">{formatINR(selectedOrder.totalAmount)}</span>
                  </div>
                </div>
              </div>

              {selectedOrder.customerNote && (
                <div className="border-t border-[#E0E5DC] pt-4">
                  <p className="text-xs font-medium text-[#526058] mb-1">Customer Note</p>
                  <p className="text-[#18221D]">{selectedOrder.customerNote}</p>
                </div>
              )}

              <div className="border-t border-[#E0E5DC] pt-4 space-y-2">
                <label className="block text-xs font-medium text-[#526058]">
                  Order Status
                </label>
                <select
                  value={selectedOrder.status}
                  onChange={(e) =>
                    handleUpdateOrderStatus(selectedOrder, e.target.value as OrderStatus)
                  }
                  className="w-full h-10 px-3 border border-[#D4DBD0] bg-white focus:outline-none focus:border-[#1F4A38]"
                >
                  {ORDER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label htmlFor="owner-note" className="block text-xs font-medium text-[#526058]">
                  Private Owner Note
                </label>
                <textarea
                  id="owner-note"
                  rows={3}
                  maxLength={VALIDATION_LIMITS.noteMax}
                  value={ownerNoteDraft}
                  onChange={(e) => setOwnerNoteDraft(e.target.value)}
                  placeholder="Dispatch courier, batch number, or callback notes..."
                  className="w-full px-3 py-2 border border-[#D4DBD0] focus:outline-none focus:border-[#1F4A38] resize-none"
                />
                <button
                  type="button"
                  disabled={savingOrder}
                  onClick={handleSaveOrderNote}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1F4A38] hover:bg-[#17382A] cursor-pointer"
                >
                  {savingOrder ? 'Saving...' : 'Save Note'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
