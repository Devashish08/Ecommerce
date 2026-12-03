'use client';

import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { PageLoader, LoadingSpinner } from '@/components/common/LoadingSpinner';
import { ImageUpload } from '@/components/admin/ImageUpload';
import { adminApi } from '@/lib/api';
import { normalizeUpiId, UPI_ID_PATTERN } from '@/lib/upi';
import { isValidPincode, normalizeIndianPincode6, paiseToRupees, rupeesToPaise } from '@/lib/utils';
import type { Shop, ShopSettingsPatch, ShopSettingsUpdate } from '@/types';
import {
  Store,
  Phone,
  MapPin,
  Truck,
  Clock,
  IndianRupee,
  Save,
  X,
  Plus,
  MessageCircle,
  ImageIcon,
  PauseCircle,
  Smartphone,
} from 'lucide-react';

function isValidIndianWhatsAppNumber(value: string): boolean {
  const digits = value.replace(/\D/g, '').replace(/^0+/, '');
  return /^[6-9]\d{9}$/.test(digits) || /^91[6-9]\d{9}$/.test(digits);
}

function parseMoneyInput(value: string, fieldName: string): number | null {
  if (!value.trim()) return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error(`${fieldName} must be a non-negative amount`);
  }
  return rupeesToPaise(amount);
}

export default function SettingsPage() {
  const t = useTranslations('AdminSettings');
  const [shop, setShop] = useState<Shop | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Form state - basic info
  const [name, setName] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');

  // Delivery settings
  const [deliveryEnabled, setDeliveryEnabled] = useState(false);
  const [deliveryCharge, setDeliveryCharge] = useState('');
  const [freeDeliveryAbove, setFreeDeliveryAbove] = useState('');
  const [serviceablePincodes, setServiceablePincodes] = useState<string[]>([]);
  const [newPincode, setNewPincode] = useState('');
  const [pincodeError, setPincodeError] = useState<string | null>(null);

  // Pickup settings
  const [pickupEnabled, setPickupEnabled] = useState(false);
  const [storeAddress, setStoreAddress] = useState('');
  const [pickupHours, setPickupHours] = useState('');

  // Shop controls
  const [ordersPaused, setOrdersPaused] = useState(false);
  const [ordersPausedMessage, setOrdersPausedMessage] = useState('');
  const [upiId, setUpiId] = useState('');
  const [upiPayeeName, setUpiPayeeName] = useState('');
  const [upiIdError, setUpiIdError] = useState<string | null>(null);

  const fetchSettings = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await adminApi.getSettings();
      if (response.success && response.data) {
        const shopData = response.data;
        setShop(shopData);

        // Basic info
        setName(shopData.name || '');
        setWhatsappNumber(shopData.whatsapp_number || '');
        setAddress(shopData.address || '');
        setCity(shopData.city || '');
        setPincode(shopData.pincode || '');

        // Settings
        const settings = shopData.settings;
        if (settings) {
          setDeliveryEnabled(settings.delivery_enabled ?? false);
          setPickupEnabled(settings.pickup_enabled ?? false);
          setPickupHours(settings.pickup_hours || '');
          setStoreAddress(settings.store_address || '');
          setShortDescription(settings.short_description || '');
          setLogoUrl(settings.logo_url || '');
          setBannerUrl(settings.banner_url || '');
          setOrdersPaused(settings.orders_paused ?? false);
          setOrdersPausedMessage(settings.orders_paused_message || '');
          setUpiId(settings.upi_id || '');
          setUpiPayeeName(settings.upi_payee_name || '');
          setServiceablePincodes(settings.serviceable_pincodes || []);
          setDeliveryCharge(
            settings.delivery_charge != null ? paiseToRupees(settings.delivery_charge) : ''
          );
          setFreeDeliveryAbove(
            settings.free_delivery_above != null ? paiseToRupees(settings.free_delivery_above) : ''
          );
        }
      } else {
        setError(response.error?.message || 'Failed to fetch settings');
      }
    } catch {
      setError('Failed to fetch settings');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, []);

  const handleAddPincode = () => {
    const normalizedPincode = normalizeIndianPincode6(newPincode);
    if (newPincode.trim() && !serviceablePincodes.includes(normalizedPincode)) {
      if (normalizedPincode) {
        setServiceablePincodes([...serviceablePincodes, normalizedPincode]);
        setNewPincode('');
        setPincodeError(null);
      } else {
        setPincodeError('Please enter a valid 6-digit pincode');
      }
    }
  };

  const handleRemovePincode = (pincodeToRemove: string) => {
    setServiceablePincodes(serviceablePincodes.filter(p => p !== pincodeToRemove));
  };

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const normalizedPendingPincode = normalizeIndianPincode6(newPincode);
      if (newPincode.trim() && !normalizedPendingPincode) {
        setPincodeError('Please enter a valid 6-digit pincode');
        throw new Error('Please enter a valid 6-digit pincode');
      }
      setPincodeError(null);
      if (whatsappNumber.trim() && !isValidIndianWhatsAppNumber(whatsappNumber)) {
        throw new Error('WhatsApp number must be a valid Indian mobile number');
      }
      if (pincode.trim() && !isValidPincode(pincode)) {
        throw new Error('Store pincode must be a valid 6-digit pincode');
      }
      if (!deliveryEnabled && !pickupEnabled) {
        throw new Error('Enable delivery or pickup before saving settings');
      }

      const normalizedUpiId = normalizeUpiId(upiId);
      if (normalizedUpiId && !UPI_ID_PATTERN.test(normalizedUpiId)) {
        setUpiIdError(t('upi.idInvalid'));
        throw new Error(t('upi.idInvalid'));
      }
      setUpiIdError(null);

      const deliveryChargePaise = parseMoneyInput(deliveryCharge, 'Delivery charge');
      const freeDeliveryAbovePaise = parseMoneyInput(freeDeliveryAbove, 'Free delivery threshold');

      const pincodesToSave = normalizedPendingPincode && !serviceablePincodes.includes(normalizedPendingPincode)
        ? [...serviceablePincodes, normalizedPendingPincode]
        : serviceablePincodes;

      if (deliveryEnabled && pincodesToSave.length === 0) {
        setPincodeError('Add at least one serviceable pincode');
        throw new Error('Add at least one serviceable pincode before enabling delivery');
      }

      // The server changes only the keys it receives, so an emptied field is
      // sent as null to remove its stored value.
      const settings: ShopSettingsPatch = {
        delivery_enabled: deliveryEnabled,
        pickup_enabled: pickupEnabled,
        pickup_hours: pickupHours || null,
        store_address: storeAddress || null,
        serviceable_pincodes: pincodesToSave.length > 0 ? pincodesToSave : null,
        delivery_charge: deliveryChargePaise ?? null,
        free_delivery_above: freeDeliveryAbovePaise ?? null,
        short_description: shortDescription || null,
        logo_url: logoUrl || null,
        banner_url: bannerUrl || null,
        orders_paused: ordersPaused,
        orders_paused_message: ordersPausedMessage.trim() || null,
        upi_id: normalizedUpiId || null,
        upi_payee_name: upiPayeeName.trim() || null,
      };

      const updateData: ShopSettingsUpdate = {
        whatsapp_number: whatsappNumber || undefined,
        address: address || undefined,
        city: city || undefined,
        pincode: pincode || undefined,
        settings,
      };

      const response = await adminApi.updateSettings(updateData);
      if (response.success) {
        if (normalizedPendingPincode) setNewPincode('');
        setSuccess('Settings saved successfully');
        // Refresh data
        fetchSettings();
      } else {
        setError(response.error?.message || 'Failed to save settings');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return <PageLoader />;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Shop Settings</h1>
          <p className="text-muted-foreground">
            Manage your shop configuration and preferences
          </p>
        </div>
        <Button onClick={handleSave} disabled={isSaving}>
          {isSaving ? (
            <>
              <LoadingSpinner size="sm" className="mr-2" />
              Saving...
            </>
          ) : (
            <>
              <Save className="mr-2 h-4 w-4" />
              Save Changes
            </>
          )}
        </Button>
      </div>

      {/* Error/Success Messages */}
      {error && (
        <div className="bg-destructive/10 text-destructive px-4 py-3 rounded-lg flex items-center justify-between">
          <span>{error}</span>
          <Button variant="ghost" size="icon" onClick={() => setError(null)}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      {success && (
        <div className="bg-green-100 text-green-800 dark:bg-green-900/20 dark:text-green-400 px-4 py-3 rounded-lg flex items-center justify-between">
          <span>{success}</span>
          <Button variant="ghost" size="icon" onClick={() => setSuccess(null)}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Pause new orders */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PauseCircle className="h-5 w-5" />
              {t('orders.title')}
            </CardTitle>
            <CardDescription>{t('orders.description')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Label htmlFor="ordersPaused" className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
              <span className="space-y-0.5">
                <span className="block">{t('orders.pauseLabel')}</span>
                <span className="block text-xs font-normal text-muted-foreground">{t('orders.pauseHint')}</span>
              </span>
              <Switch id="ordersPaused" aria-label={t('orders.pauseLabel')} checked={ordersPaused} onCheckedChange={setOrdersPaused} />
            </Label>
            <div className="space-y-2">
              <Label htmlFor="ordersPausedMessage">{t('orders.messageLabel')}</Label>
              <Textarea
                id="ordersPausedMessage"
                value={ordersPausedMessage}
                onChange={(e) => setOrdersPausedMessage(e.target.value)}
                placeholder={t('orders.messagePlaceholder')}
                maxLength={200}
                rows={2}
              />
              <p className="text-xs text-muted-foreground">{ordersPausedMessage.length}/200</p>
            </div>
          </CardContent>
        </Card>

        {/* Basic Information */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Store className="h-5 w-5" />
              Basic Information
            </CardTitle>
            <CardDescription>
              Your shop&apos;s basic details
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Shop Name</Label>
              <Input
                id="name"
                value={name}
                disabled
                placeholder="Shop name"
              />
              <p className="text-xs text-muted-foreground">
                Shop name cannot be changed. Contact support if needed.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="slug">Shop URL</Label>
              <Input
                id="slug"
                value={shop?.slug || ''}
                disabled
              />
            </div>
          </CardContent>
        </Card>

        {/* Contact Information */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Phone className="h-5 w-5" />
              Contact Information
            </CardTitle>
            <CardDescription>
              How customers can reach you
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="whatsapp" className="flex items-center gap-2">
                <MessageCircle className="h-4 w-4" />
                WhatsApp Number
              </Label>
              <Input
                id="whatsapp"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="+91 98765 43210"
              />
              <p className="text-xs text-muted-foreground">
                Include country code (e.g., +91 for India)
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Store Location */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MapPin className="h-5 w-5" />
              Store Location
            </CardTitle>
            <CardDescription>
              Your physical store address
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="address">Address</Label>
              <Textarea
                id="address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Street address"
                rows={2}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="city">City</Label>
                <Input
                  id="city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="City"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pincode">Pincode</Label>
                <Input
                  id="pincode"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  placeholder="Pincode"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Public Branding */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ImageIcon className="h-5 w-5" />
              Public Branding
            </CardTitle>
            <CardDescription>
              Storefront text and images shown to customers
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="shortDescription">Short Description</Label>
              <Textarea
                id="shortDescription"
                value={shortDescription}
                onChange={(e) => setShortDescription(e.target.value)}
                placeholder="Short customer-facing description for the shop homepage"
                rows={2}
              />
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>Logo</Label>
                <ImageUpload
                  value={logoUrl ? [logoUrl] : []}
                  onChange={(urls) => setLogoUrl(urls[0] || '')}
                  max={1}
                />
              </div>

              <div className="space-y-2">
                <Label>Banner Image</Label>
                <ImageUpload
                  value={bannerUrl ? [bannerUrl] : []}
                  onChange={(urls) => setBannerUrl(urls[0] || '')}
                  max={1}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Delivery Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Truck className="h-5 w-5" />
              Delivery Settings
            </CardTitle>
            <CardDescription>
              Configure delivery options and charges
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label>Enable Delivery</Label>
                <p className="text-xs text-muted-foreground">
                  Allow customers to order for delivery
                </p>
              </div>
              <Switch
                checked={deliveryEnabled}
                onCheckedChange={setDeliveryEnabled}
              />
            </div>

            {deliveryEnabled && (
              <>
                <Separator />

                <div className="space-y-2">
                  <Label htmlFor="deliveryCharge" className="flex items-center gap-2">
                    <IndianRupee className="h-4 w-4" />
                    Delivery Charge
                  </Label>
                  <Input
                    id="deliveryCharge"
                    type="number"
                    value={deliveryCharge}
                    onChange={(e) => setDeliveryCharge(e.target.value)}
                    placeholder="0.00"
                    min="0"
                    step="0.01"
                  />
                  <p className="text-xs text-muted-foreground">
                    Set to 0 for free delivery
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="freeDeliveryAbove">Free Delivery Above</Label>
                  <Input
                    id="freeDeliveryAbove"
                    type="number"
                    value={freeDeliveryAbove}
                    onChange={(e) => setFreeDeliveryAbove(e.target.value)}
                    placeholder="Optional"
                    min="0"
                    step="0.01"
                  />
                  <p className="text-xs text-muted-foreground">
                    Orders above this amount get free delivery
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>Serviceable Pincodes</Label>
                  <div className="flex gap-2">
                    <Input
                      value={newPincode}
                      onChange={(e) => {
                        setNewPincode(e.target.value);
                        setPincodeError(null);
                      }}
                      placeholder="Enter 6-digit pincode"
                      maxLength={6}
                      aria-invalid={Boolean(pincodeError)}
                      aria-describedby={pincodeError ? 'serviceable-pincode-error' : undefined}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddPincode();
                        }
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleAddPincode}
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Add every pincode where this shop offers delivery
                  </p>
                  {pincodeError && (
                    <p id="serviceable-pincode-error" role="alert" className="text-sm text-destructive">
                      {pincodeError}
                    </p>
                  )}

                  {serviceablePincodes.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {serviceablePincodes.map((pc) => (
                        <Badge key={pc} variant="secondary" className="gap-1">
                          {pc}
                          <button
                            type="button"
                            onClick={() => handleRemovePincode(pc)}
                            className="ml-1 hover:text-destructive"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* UPI payment */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Smartphone className="h-5 w-5" />
              {t('upi.title')}
            </CardTitle>
            <CardDescription>{t('upi.description')}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="upiId">{t('upi.idLabel')}</Label>
              <Input
                id="upiId"
                value={upiId}
                onChange={(e) => {
                  setUpiId(e.target.value);
                  setUpiIdError(null);
                }}
                placeholder={t('upi.idPlaceholder')}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={Boolean(upiIdError)}
                aria-describedby={upiIdError ? 'upi-id-error' : undefined}
              />
              {upiIdError && (
                <p id="upi-id-error" role="alert" className="text-sm text-destructive">
                  {upiIdError}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="upiPayeeName">{t('upi.payeeLabel')}</Label>
              <Input
                id="upiPayeeName"
                value={upiPayeeName}
                onChange={(e) => setUpiPayeeName(e.target.value)}
                maxLength={80}
              />
              <p className="text-xs text-muted-foreground">{t('upi.payeeHint')}</p>
            </div>
          </CardContent>
        </Card>

        {/* Pickup Settings */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-5 w-5" />
              Store Pickup
            </CardTitle>
            <CardDescription>
              Allow customers to pick up orders from your store
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label>Enable Pickup</Label>
                <p className="text-xs text-muted-foreground">
                  Allow customers to pick up from store
                </p>
              </div>
              <Switch
                checked={pickupEnabled}
                onCheckedChange={setPickupEnabled}
              />
            </div>

            {pickupEnabled && (
              <>
                <Separator />

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="storeAddress">Pickup Address</Label>
                    <Textarea
                      id="storeAddress"
                      value={storeAddress}
                      onChange={(e) => setStoreAddress(e.target.value)}
                      placeholder="Address shown to customers for pickup"
                      rows={2}
                    />
                    <p className="text-xs text-muted-foreground">
                      Leave empty to use store location above
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="pickupHours">Pickup Hours</Label>
                    <Textarea
                      id="pickupHours"
                      value={pickupHours}
                      onChange={(e) => setPickupHours(e.target.value)}
                      placeholder="e.g., Mon-Sat: 10 AM - 8 PM"
                      rows={2}
                    />
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
      <div className="sticky bottom-0 flex justify-end border-t bg-background/95 py-4 backdrop-blur md:hidden">
        <div className="flex flex-col items-end gap-2">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {success && <p role="status" className="text-sm text-green-700 dark:text-green-400">{success}</p>}
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </div>
    </div>
  );
}
