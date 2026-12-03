'use client';

import { useState, useEffect, useRef, use } from 'react';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { toast } from 'sonner';
import { useCartItems, useCartSubtotal, useCartStore, useAuthStore, useShopStore } from '@/store';
import { orderApi, userApi } from '@/lib/api';
import { checkoutErrorCodes, type CheckoutFormErrorCodes, type CheckoutShippingAddress } from '@/lib/checkoutValidation';
import { formatPrice, safeImageUrl } from '@/lib/utils';
import { Card, CardHeader, CardContent, CardFooter, CardTitle, CardDescription } from '@/components/ui/card';
import { SafeImage } from '@/components/common/SafeImage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorDisplay } from '@/components/common/ErrorDisplay';
import { OrdersPausedBanner } from '@/components/shop/OrdersPausedBanner';
import {
  Truck,
  Store,
  CreditCard,
  Banknote,
  Smartphone,
  ShoppingBag,
  AlertCircle,
  LogIn,
  UserPlus,
  Loader2,
  ArrowLeft,
  MapPin
} from 'lucide-react';
import type { Address, ApiError, DeliveryMethod, PaymentMethod, CreateOrderInput } from '@/types';

interface CheckoutPageProps {
  params: Promise<{ shop: string }>;
}

const initialShippingAddress: CheckoutShippingAddress = {
  name: '',
  phone: '',
  address_line1: '',
  address_line2: '',
  city: '',
  state: '',
  pincode: '',
};

// After a network failure or an HTTP 5xx answer the order may or may not exist, so the
// next submit must repeat the same Idempotency-Key. Any other answer is definitive.
function orderOutcomeUnknown(error: ApiError | null | undefined): boolean {
  if (!error) return false;
  return error.code === 'NETWORK_ERROR' || (error.status ?? 0) >= 500;
}

// The way to pay in cash depends on how the order reaches the customer:
// at the shop counter for pickup, at the door for delivery.
const cashMethodFor = (orderType: 'pickup' | 'delivery'): PaymentMethod =>
  orderType === 'pickup' ? 'pay_at_store' : 'cod';

export default function CheckoutPage({ params }: CheckoutPageProps) {
  const { shop: shopSlug } = use(params);
  const router = useRouter();
  const t = useTranslations('Checkout');
  const tPayment = useTranslations('Payment');
  // Effects that run once per sign-in read the current translator without depending on it.
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  // Store hooks
  const cartItems = useCartItems();
  const cartSubtotal = useCartSubtotal();
  const { initCart, resetCart, isLoading: cartLoading, isSyncing, error: cartError, notice } = useCartStore();
  const { user, isAuthenticated, isLoading: authLoading } = useAuthStore();
  const { currentShop } = useShopStore();
  // A customer who is not signed in orders as a guest: name and phone are enough.
  const continueAsGuest = !isAuthenticated;

  // Form state
  const [orderType, setOrderType] = useState<DeliveryMethod>('delivery');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(() => cashMethodFor(orderType));
  const [shippingAddress, setShippingAddress] = useState<CheckoutShippingAddress>(initialShippingAddress);
  const [orderNotes, setOrderNotes] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [savedAddresses, setSavedAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);

  // UI state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formErrors, setFormErrors] = useState<CheckoutFormErrorCodes>({});
  const [isLoadingAddresses, setIsLoadingAddresses] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [itemErrors, setItemErrors] = useState<Record<string, string>>({});
  const submitting = useRef(false);
  const pendingOrder = useRef<{ key: string; owner: string | undefined; body: string } | null>(null);
  const contactOwner = useRef<string | null | undefined>(undefined);

  // Shop settings
  const pickupEnabled = currentShop?.settings?.pickup_enabled === true;
  const deliveryEnabled = currentShop?.settings?.delivery_enabled === true;
  const checkoutUnavailable = !pickupEnabled && !deliveryEnabled;
  const upiAvailable = Boolean(currentShop?.settings?.upi_id);
  const ordersPaused = currentShop?.settings?.orders_paused === true;

  // Set default order type based on shop settings
  useEffect(() => {
    if (checkoutUnavailable) {
      return;
    }
    if (orderType === 'delivery' && !deliveryEnabled && pickupEnabled) {
      setOrderType('pickup');
    } else if (orderType === 'pickup' && !pickupEnabled && deliveryEnabled) {
      setOrderType('delivery');
    }
  }, [checkoutUnavailable, deliveryEnabled, orderType, pickupEnabled]);

  // Keep the payment method to what the order type and the shop offer. UPI is open to
  // pickup and delivery, so it stays when the order type changes.
  useEffect(() => {
    setPaymentMethod(current => (current === 'upi' && upiAvailable ? 'upi' : cashMethodFor(orderType)));
  }, [orderType, upiAvailable]);

  useEffect(() => {
    let cancelled = false;
    setSavedAddresses([]);
    setSelectedAddressId('');
    setShippingAddress({ ...initialShippingAddress });
    if (!isAuthenticated || !user?.id) {
      setIsLoadingAddresses(false);
      return () => { cancelled = true; };
    }

    const loadAddresses = async () => {
      setIsLoadingAddresses(true);
      try {
        const response = await userApi.getAddresses();
        if (cancelled) return;
        if (response.success && response.data) {
          setSavedAddresses(response.data);
        } else {
          toast.error(response.error?.message || tRef.current('addressesLoadFailed'));
        }
      } catch {
        if (!cancelled) toast.error(tRef.current('addressesLoadFailed'));
      } finally {
        if (!cancelled) setIsLoadingAddresses(false);
      }
    };

    loadAddresses();
    return () => { cancelled = true; };
  }, [isAuthenticated, user?.id]);

  useEffect(() => {
    const userID = isAuthenticated ? user?.id : null;
    if (contactOwner.current === userID) return;
    contactOwner.current = userID;
    setContactName(user?.name || '');
    setContactPhone(user?.phone || '');
  }, [isAuthenticated, user?.id, user?.name, user?.phone]);

  // Calculate delivery fee
  const calculateDeliveryFee = (subtotal = cartSubtotal, settings = currentShop?.settings): number => {
    if (orderType === 'pickup') return 0;

    if (!settings) return 0;

    const deliveryCharge = settings.delivery_charge || 0;
    const freeDeliveryAbove = settings.free_delivery_above;

    // Free delivery if above threshold
    if (freeDeliveryAbove && subtotal >= freeDeliveryAbove) {
      return 0;
    }

    return deliveryCharge;
  };

  const deliveryFee = calculateDeliveryFee();
  const orderTotal = cartSubtotal + deliveryFee;

  // Update shipping address field
  const updateAddress = (field: keyof CheckoutShippingAddress, value: string) => {
    setSelectedAddressId('');
    setShippingAddress(prev => ({ ...prev, [field]: value }));
    // Clear error when user types
    if (formErrors[field as keyof CheckoutFormErrorCodes]) {
      setFormErrors(prev => ({ ...prev, [field]: undefined }));
    }
  };

  const applySavedAddress = (address: Address) => {
    setSelectedAddressId(address.id);
    setShippingAddress({
      name: address.name,
      phone: address.phone,
      address_line1: address.address_line1,
      address_line2: address.address_line2 || '',
      city: address.city,
      state: address.state || '',
      pincode: address.pincode,
    });
    setContactName(current => current || address.name);
    setContactPhone(current => current || address.phone);
    setFormErrors(prev => ({
      ...prev,
      name: undefined,
      phone: undefined,
      address_line1: undefined,
      address_line2: undefined,
      city: undefined,
      state: undefined,
      pincode: undefined,
    }));
  };

  // Validate form
  const validateForm = (): boolean => {
    if (checkoutUnavailable) {
      setFormErrors({});
      toast.error(t('unavailableToast'));
      return false;
    }

    const errors = checkoutErrorCodes({
      isAuthenticated,
      continueAsGuest,
      orderType,
      guestName,
      guestPhone,
      contactName,
      contactPhone,
      shippingAddress,
      serviceablePincodes: currentShop?.settings?.serviceable_pincodes || [],
    });
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Handle form submission
  const handlePlaceOrder = async () => {
    if (submitting.current || cartLoading || isSyncing || cartError) return;
    if (!validateForm()) {
      toast.error(t('fieldsInvalid'));
      return;
    }

    if (cartItems.length === 0) {
      toast.error(t('emptyTitle'));
      return;
    }

    if (!termsAccepted) {
      toast.error(t('termsRequired'));
      return;
    }

    submitting.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    setItemErrors({});
    const owner = useAuthStore.getState().firebaseUser?.uid;
    const reviewedItems = cartItems.map(item => ({ product_id: item.product.id,
      quantity: item.quantity, unit_price: item.product.price })).sort((a, b) => a.product_id.localeCompare(b.product_id));

    const orderData: CreateOrderInput = {
      delivery_method: orderType,
      payment_method: paymentMethod,
      notes: orderNotes || undefined,
      expected_cart: { items: reviewedItems, total: orderTotal },
    };

    // Add shipping address for delivery orders
    if (orderType === 'delivery') {
      orderData.shipping_address = {
        name: shippingAddress.name,
        phone: shippingAddress.phone,
        address_line1: shippingAddress.address_line1,
        address_line2: shippingAddress.address_line2 || undefined,
        city: shippingAddress.city,
        state: shippingAddress.state || undefined,
        pincode: shippingAddress.pincode,
      };
    }

    if (isAuthenticated) {
      orderData.contact_name = contactName;
      orderData.contact_phone = contactPhone;
    }

    // Add guest info if not authenticated
    if (!isAuthenticated && continueAsGuest) {
      orderData.guest_name = guestName;
      orderData.guest_phone = guestPhone;
    }

    // An order whose answer was lost is sent again unchanged and without the cart
    // refresh: when the server did place it, the cart there is already empty and
    // only the same key and body bring the stored order back.
    const body = JSON.stringify(orderData);
    const pending = pendingOrder.current;
    const isRetry = pending !== null && pending.owner === owner && pending.body === body;

    try {
      if (!isRetry) {
        if (!await initCart(shopSlug)) return;
        if (owner !== useAuthStore.getState().firebaseUser?.uid || useCartStore.getState().shopSlug !== shopSlug) return;
        const freshShop = await useShopStore.getState().fetchShop(shopSlug);
        if (!freshShop) { setSubmitError(t('shopRefreshFailed')); return; }
        if (owner !== useAuthStore.getState().firebaseUser?.uid || useCartStore.getState().shopSlug !== shopSlug) return;
        const freshCart = useCartStore.getState();
        const freshItems = freshCart.items.map(item => ({ product_id: item.product.id,
          quantity: item.quantity, unit_price: item.product.price })).sort((a, b) => a.product_id.localeCompare(b.product_id));
        const freshTotal = freshCart.subtotal + calculateDeliveryFee(freshCart.subtotal, freshShop.settings);
        if (JSON.stringify(reviewedItems) !== JSON.stringify(freshItems) || freshTotal !== orderTotal) {
          setSubmitError(t('cartChanged'));
          setTermsAccepted(false);
          return;
        }
      }

      const idempotencyKey = isRetry ? pending.key : crypto.randomUUID();
      const response = await orderApi.createOrder(shopSlug, orderData, idempotencyKey);
      const ownerChanged = owner !== useAuthStore.getState().firebaseUser?.uid;
      // A key belongs to one customer: keep it only while the outcome is unknown and nobody else signed in.
      pendingOrder.current = !ownerChanged && !response.success && orderOutcomeUnknown(response.error)
        ? { key: idempotencyKey, owner, body }
        : null;
      if (ownerChanged) return;

      if (response.success && response.data) {
        // The order transaction already consumed the cart. Never DELETE a later cart.
        resetCart();
        toast.success(t('placed'));
        router.push(`/${shopSlug}/orders/${response.data.id}`);
      } else {
        const message = response.error?.message || t('placeFailed');
        setSubmitError(message);
        toast.error(message);
        const details = response.error?.details as { items?: { product_id: string; reason: string; available_stock?: number }[] } | undefined;
        const errors: Record<string, string> = {};
        for (const item of details?.items || []) {
          errors[item.product_id] = item.reason === 'insufficient_stock'
            ? t('itemInsufficientStock', { count: item.available_stock ?? 0 })
            : t('itemUnavailable');
        }
        setItemErrors(errors);
        if (response.error?.code === 'SHOP_ORDERS_PAUSED') {
          // The notice reads the pause from the shop in the store.
          await useShopStore.getState().fetchShop(shopSlug);
        }
        if (['CART_CHANGED', 'CART_INVALID', 'INSUFFICIENT_STOCK'].includes(response.error?.code || '')) {
          setTermsAccepted(false);
          await initCart(shopSlug);
          await useShopStore.getState().fetchShop(shopSlug);
        }
      }
    } catch (error) {
      console.error('Order placement error:', error);
      toast.error(t('somethingWrong'));
      setSubmitError(t('somethingWrong'));
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  };

  // Loading state
  if (authLoading || cartLoading || !currentShop) {
    return <PageLoader />;
  }

  if (cartError) {
    return <ErrorDisplay title={t('cartRefreshFailedTitle')} message={cartError} onRetry={() => { void initCart(shopSlug); }} />;
  }

  // Empty cart state
  if (cartItems.length === 0) {
    return (
      <div className="container mx-auto px-4 py-8">
        {notice && <p role="status" className="mb-4">{notice}</p>}
        <EmptyState
          icon={<ShoppingBag className="h-12 w-12" />}
          title={t('emptyTitle')}
          description={t('emptyDescription')}
          action={{
            label: t('continueShopping'),
            onClick: () => router.push(`/${shopSlug}`),
          }}
        />
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-4 md:py-8">
      <Button
        variant="ghost"
        size="sm"
        className="-ml-2 mb-2 md:mb-4"
        onClick={() => router.back()}
      >
        <ArrowLeft className="h-4 w-4 mr-2" />
        {t('backToCart')}
      </Button>

      <h1 className="mb-4 text-xl font-bold md:mb-8 md:text-3xl">{t('title')}</h1>
      {notice && <p role="status" className="mb-4 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">{notice}</p>}
      <div className="mb-4 empty:hidden"><OrdersPausedBanner variant="notice" /></div>

      <div className="grid gap-4 lg:grid-cols-3 lg:gap-8">
        {/* Main Form */}
        <div className="space-y-4 lg:col-span-2 lg:space-y-6">
          {!isAuthenticated && (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-brand-soft px-4 py-3 text-sm">
              <LogIn className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>{t('haveAccount')}</span>
              <Link href={`/auth/login?redirect=/${shopSlug}/checkout`} className="font-semibold text-primary underline">
                {t('signIn')}
              </Link>
              <span className="text-muted-foreground">{t('signInHint')}</span>
            </p>
          )}
          {isAuthenticated && (
            <Card>
              <CardHeader>
                <CardTitle>{t('contactDetails')}</CardTitle>
                <CardDescription>
                  {t('contactDetailsHint')}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="contactName">{t('contactName')}</Label>
                  <Input
                    id="contactName"
                    value={contactName}
                    onChange={(event) => {
                      setContactName(event.target.value);
                      setFormErrors(current => ({ ...current, contactName: undefined }));
                    }}
                    className={formErrors.contactName ? 'border-destructive' : ''}
                  />
                  {formErrors.contactName && (
                    <p className="text-sm text-destructive">{t(`errors.${formErrors.contactName}`)}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="contactPhone">{t('contactPhone')}</Label>
                  <Input
                    id="contactPhone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    placeholder={t('phonePlaceholder')}
                    value={contactPhone}
                    onChange={(event) => {
                      setContactPhone(event.target.value);
                      setFormErrors(current => ({ ...current, contactPhone: undefined }));
                    }}
                    className={formErrors.contactPhone ? 'border-destructive' : ''}
                  />
                  {formErrors.contactPhone && (
                    <p className="text-sm text-destructive">{t(`errors.${formErrors.contactPhone}`)}</p>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Guest Info (if not authenticated) */}
          {!isAuthenticated && continueAsGuest && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <UserPlus className="h-5 w-5" />
                  {t('yourDetails')}
                </CardTitle>
                <CardDescription>
                  {t('yourDetailsHint')}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="guestName">{t('fullName')}</Label>
                    <Input
                      id="guestName"
                      autoComplete="name"
                      placeholder={t('guestNamePlaceholder')}
                      value={guestName}
                      onChange={(e) => {
                        setGuestName(e.target.value);
                        if (formErrors.guestName) {
                          setFormErrors(prev => ({ ...prev, guestName: undefined }));
                        }
                      }}
                      className={formErrors.guestName ? 'border-destructive' : ''}
                    />
                    {formErrors.guestName && (
                      <p className="text-sm text-destructive">{t(`errors.${formErrors.guestName}`)}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="guestPhone">{t('phoneNumber')}</Label>
                    <Input
                      id="guestPhone"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      placeholder={t('phonePlaceholder')}
                      value={guestPhone}
                      onChange={(e) => {
                        setGuestPhone(e.target.value);
                        if (formErrors.guestPhone) {
                          setFormErrors(prev => ({ ...prev, guestPhone: undefined }));
                        }
                      }}
                      className={formErrors.guestPhone ? 'border-destructive' : ''}
                    />
                    {formErrors.guestPhone && (
                      <p className="text-sm text-destructive">{t(`errors.${formErrors.guestPhone}`)}</p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Order Type Selection */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Truck className="h-5 w-5" />
                {t('orderType')}
              </CardTitle>
              <CardDescription>
                {t('orderTypeHint')}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <RadioGroup
                value={orderType}
                onValueChange={(value) => setOrderType(value as DeliveryMethod)}
                className="grid sm:grid-cols-2 gap-4"
              >
                {deliveryEnabled && (
                  <Label
                    htmlFor="delivery"
                    className={`flex items-center gap-4 p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                      orderType === 'delivery'
                        ? 'border-primary bg-primary/5'
                        : 'border-muted hover:border-muted-foreground/50'
                    }`}
                  >
                    <RadioGroupItem value="delivery" id="delivery" />
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <Truck className="h-5 w-5" />
                        <span className="font-medium">{t('delivery')}</span>
                      </div>
                      <p className="text-sm text-muted-foreground mt-1">
                        {deliveryFee === 0
                          ? t('freeDelivery')
                          : t('deliveryFee', { amount: formatPrice(deliveryFee) })}
                      </p>
                    </div>
                  </Label>
                )}

                {pickupEnabled && (
                  <Label
                    htmlFor="pickup"
                    className={`flex items-center gap-4 p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                      orderType === 'pickup'
                        ? 'border-primary bg-primary/5'
                        : 'border-muted hover:border-muted-foreground/50'
                    }`}
                  >
                    <RadioGroupItem value="pickup" id="pickup" />
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <Store className="h-5 w-5" />
                        <span className="font-medium">{t('storePickup')}</span>
                      </div>
                      <p className="text-sm text-muted-foreground mt-1">
                        {currentShop?.settings?.pickup_hours || t('pickupFromStore')}
                      </p>
                    </div>
                  </Label>
                )}
              </RadioGroup>

              {checkoutUnavailable && (
                <Alert variant="destructive" className="mt-4">
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle>{t('unavailableTitle')}</AlertTitle>
                  <AlertDescription>
                    {t('unavailableMessage')}
                  </AlertDescription>
                </Alert>
              )}

              {/* Store address for pickup */}
              {orderType === 'pickup' && currentShop?.address && (
                <Alert className="mt-4">
                  <MapPin className="h-4 w-4" />
                  <AlertTitle>{t('pickupLocation')}</AlertTitle>
                  <AlertDescription>
                    {currentShop.address}, {currentShop.city} - {currentShop.pincode}
                  </AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>

          {/* Shipping Address (for delivery) */}
          {orderType === 'delivery' && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MapPin className="h-5 w-5" />
                  {t('shippingAddress')}
                </CardTitle>
                <CardDescription>
                  {t('shippingAddressHint')}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {isAuthenticated && (
                  <div className="space-y-3 rounded-lg border p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="font-medium">{t('savedAddresses')}</p>
                        <p className="text-sm text-muted-foreground">
                          {t('savedAddressesHint')}
                        </p>
                      </div>
                      {isLoadingAddresses && (
                        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                      )}
                    </div>
                    {!isLoadingAddresses && savedAddresses.length === 0 && (
                      <p className="text-sm text-muted-foreground">{t('noSavedAddresses')}</p>
                    )}
                    {savedAddresses.length > 0 && (
                      <RadioGroup
                        value={selectedAddressId}
                        onValueChange={(addressId) => {
                          const address = savedAddresses.find(item => item.id === addressId);
                          if (address) applySavedAddress(address);
                        }}
                        className="grid gap-3"
                      >
                        {savedAddresses.map(address => (
                          <Label
                            key={address.id}
                            htmlFor={`saved-address-${address.id}`}
                            className="flex cursor-pointer items-start gap-3 rounded-md border p-3 hover:bg-muted/50"
                          >
                            <RadioGroupItem
                              id={`saved-address-${address.id}`}
                              value={address.id}
                              className="mt-1"
                            />
                            <span className="space-y-1 text-sm">
                              <span className="flex items-center gap-2 font-medium">
                                {address.name}
                                {address.is_default && (
                                  <span className="rounded bg-primary/10 px-2 py-0.5 text-xs text-primary">{t('default')}</span>
                                )}
                              </span>
                              <span className="block text-muted-foreground">
                                {address.address_line1}
                                {address.address_line2 ? `, ${address.address_line2}` : ''}
                              </span>
                              <span className="block text-muted-foreground">
                                {address.city}, {address.state || '-'} - {address.pincode}
                              </span>
                              <span className="block text-muted-foreground">{address.phone}</span>
                            </span>
                          </Label>
                        ))}
                      </RadioGroup>
                    )}
                  </div>
                )}

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="name">{t('fullName')}</Label>
                    <Input
                      id="name"
                      placeholder={t('namePlaceholder')}
                      value={shippingAddress.name}
                      onChange={(e) => updateAddress('name', e.target.value)}
                      className={formErrors.name ? 'border-destructive' : ''}
                    />
                    {formErrors.name && (
                      <p className="text-sm text-destructive">{t(`errors.${formErrors.name}`)}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="phone">{t('phoneNumber')}</Label>
                    <Input
                      id="phone"
                      type="tel"
                      placeholder={t('phonePlaceholder')}
                      value={shippingAddress.phone}
                      onChange={(e) => updateAddress('phone', e.target.value)}
                      className={formErrors.phone ? 'border-destructive' : ''}
                    />
                    {formErrors.phone && (
                      <p className="text-sm text-destructive">{t(`errors.${formErrors.phone}`)}</p>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="address_line1">{t('addressLine1')}</Label>
                  <Input
                    id="address_line1"
                    placeholder={t('addressLine1Placeholder')}
                    value={shippingAddress.address_line1}
                    onChange={(e) => updateAddress('address_line1', e.target.value)}
                    className={formErrors.address_line1 ? 'border-destructive' : ''}
                  />
                  {formErrors.address_line1 && (
                    <p className="text-sm text-destructive">{t(`errors.${formErrors.address_line1}`)}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="address_line2">{t('addressLine2')}</Label>
                  <Input
                    id="address_line2"
                    placeholder={t('addressLine2Placeholder')}
                    value={shippingAddress.address_line2}
                    onChange={(e) => updateAddress('address_line2', e.target.value)}
                  />
                </div>

                <div className="grid sm:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="city">{t('city')}</Label>
                    <Input
                      id="city"
                      placeholder={t('cityPlaceholder')}
                      value={shippingAddress.city}
                      onChange={(e) => updateAddress('city', e.target.value)}
                      className={formErrors.city ? 'border-destructive' : ''}
                    />
                    {formErrors.city && (
                      <p className="text-sm text-destructive">{t(`errors.${formErrors.city}`)}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="state">{t('state')}</Label>
                    <Input
                      id="state"
                      placeholder={t('statePlaceholder')}
                      value={shippingAddress.state}
                      onChange={(e) => updateAddress('state', e.target.value)}
                      className={formErrors.state ? 'border-destructive' : ''}
                    />
                    {formErrors.state && (
                      <p className="text-sm text-destructive">{t(`errors.${formErrors.state}`)}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="pincode">{t('pincode')}</Label>
                    <Input
                      id="pincode"
                      placeholder={t('pincodePlaceholder')}
                      value={shippingAddress.pincode}
                      onChange={(e) => updateAddress('pincode', e.target.value)}
                      className={formErrors.pincode ? 'border-destructive' : ''}
                    />
                    {formErrors.pincode && (
                      <p className="text-sm text-destructive">{t(`errors.${formErrors.pincode}`)}</p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Payment Method */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="h-5 w-5" />
                {t('paymentMethod')}
              </CardTitle>
              <CardDescription>
                {t('paymentMethodHint')}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <RadioGroup
                value={paymentMethod}
                onValueChange={(value) => setPaymentMethod(value as PaymentMethod)}
                className="grid sm:grid-cols-2 gap-4"
              >
                {orderType === 'delivery' && (
                <Label
                  htmlFor="cod"
                  className={`flex items-center gap-4 p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                    paymentMethod === 'cod'
                      ? 'border-primary bg-primary/5'
                      : 'border-muted hover:border-muted-foreground/50'
                  }`}
                >
                  <RadioGroupItem value="cod" id="cod" />
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <Banknote className="h-5 w-5" />
                      <span className="font-medium">{tPayment('method.cod')}</span>
                    </div>
                    <p className="text-sm text-muted-foreground mt-1">
                      {tPayment('description.cod')}
                    </p>
                  </div>
                </Label>
                )}

                {orderType === 'pickup' && (
                  <Label
                    htmlFor="pay_at_store"
                    className={`flex items-center gap-4 p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                      paymentMethod === 'pay_at_store'
                        ? 'border-primary bg-primary/5'
                        : 'border-muted hover:border-muted-foreground/50'
                    }`}
                  >
                    <RadioGroupItem value="pay_at_store" id="pay_at_store" />
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <Store className="h-5 w-5" />
                        <span className="font-medium">{tPayment('method.pay_at_store')}</span>
                      </div>
                      <p className="text-sm text-muted-foreground mt-1">
                        {tPayment('description.pay_at_store')}
                      </p>
                    </div>
                  </Label>
                )}

                {upiAvailable && (
                  <Label
                    htmlFor="upi"
                    className={`flex items-center gap-4 p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                      paymentMethod === 'upi'
                        ? 'border-primary bg-primary/5'
                        : 'border-muted hover:border-muted-foreground/50'
                    }`}
                  >
                    <RadioGroupItem value="upi" id="upi" />
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <Smartphone className="h-5 w-5" />
                        <span className="font-medium">{tPayment('method.upi')}</span>
                      </div>
                      <p className="text-sm text-muted-foreground mt-1">
                        {tPayment('description.upi')}
                      </p>
                    </div>
                  </Label>
                )}
              </RadioGroup>
            </CardContent>
          </Card>

          {/* Order Notes */}
          <Card>
            <CardHeader>
              <CardTitle>{t('notes')}</CardTitle>
              <CardDescription>
                {t('notesHint')}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Textarea
                placeholder={t('notesPlaceholder')}
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                rows={3}
              />
            </CardContent>
          </Card>
        </div>

        {/* Order Summary Sidebar */}
        <div className="lg:col-span-1">
          <Card className="lg:sticky lg:top-36">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShoppingBag className="h-5 w-5" />
                {t('orderSummary')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Cart Items */}
              <div className="space-y-3 max-h-64 overflow-y-auto">
                {cartItems.map((item) => (
                  <div key={item.product.id} data-cart-item={item.product.id} className="flex gap-3">
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-md bg-muted">
                      <SafeImage src={safeImageUrl(item.product.images?.[0], '')} alt={item.product.name} width={96} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm truncate">{item.product.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {t('quantity', { count: item.quantity })}
                      </p>
                      <p className="text-sm font-medium">
                        {formatPrice(item.line_total)}
                      </p>
                      {itemErrors[item.product.id] && <p role="alert" className="text-sm text-destructive">{itemErrors[item.product.id]}</p>}
                    </div>
                  </div>
                ))}
              </div>

              <Separator />

              {/* Totals */}
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{t('subtotal')}</span>
                  <span>{formatPrice(cartSubtotal)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{t('deliveryFeeLabel')}</span>
                  <span>{deliveryFee === 0 ? t('free') : formatPrice(deliveryFee)}</span>
                </div>
                <Separator />
                <div className="flex justify-between font-semibold text-lg">
                  <span>{t('total')}</span>
                  <span>{formatPrice(orderTotal)}</span>
                </div>
              </div>

              {/* Free delivery message */}
              {orderType === 'delivery' &&
                currentShop?.settings?.free_delivery_above &&
                cartSubtotal < currentShop.settings.free_delivery_above && (
                  <Alert variant="warning">
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>
                      {t('addForFreeDelivery', { amount: formatPrice(currentShop.settings.free_delivery_above - cartSubtotal) })}
                    </AlertDescription>
                  </Alert>
                )}
            </CardContent>
            <CardFooter className="flex-col gap-3">
              {submitError && <p role="alert" className="text-sm text-destructive">{submitError} <Link href={`/${shopSlug}/cart`} className="underline">{t('reviewCart')}</Link></p>}
              <div className="flex items-start gap-3 rounded-md border p-3">
                <Checkbox
                  id="termsAccepted"
                  checked={termsAccepted}
                  onCheckedChange={(checked) => setTermsAccepted(checked === true)}
                  className="mt-0.5"
                />
                <Label htmlFor="termsAccepted" className="block text-sm font-normal leading-relaxed">
                  {t.rich('termsAgreement', {
                    terms: (chunks) => (
                      <Link href={`/${shopSlug}/policies/terms`} className="font-medium underline">
                        {chunks}
                      </Link>
                    ),
                    privacy: (chunks) => (
                      <Link href={`/${shopSlug}/policies/privacy`} className="font-medium underline">
                        {chunks}
                      </Link>
                    ),
                  })}
                </Label>
              </div>
              {/* On a phone the order button and the total stay fixed at the bottom edge. */}
              <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 px-4 pt-3 pb-safe backdrop-blur md:static md:z-auto md:w-full md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
              <Button
                className="h-12 w-full"
                size="lg"
                onClick={handlePlaceOrder}
                disabled={isSubmitting || isSyncing || cartLoading || checkoutUnavailable || ordersPaused || !termsAccepted}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-5 w-5 mr-2 animate-spin" />
                    {t('placing')}
                  </>
                ) : (
                  <>
                    {t('placeOrder', { total: formatPrice(orderTotal) })}
                  </>
                )}
              </Button>
              </div>
            </CardFooter>
          </Card>
        </div>
      </div>
      {/* Keeps the end of the page clear of the fixed order button. */}
      <div className="h-20 md:hidden" aria-hidden="true" />
    </div>
  );
}
