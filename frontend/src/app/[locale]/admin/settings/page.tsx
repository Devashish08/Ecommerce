'use client';

import { useState, useEffect, useCallback } from 'react';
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
import type { Shop, ShopSettings, ShopSettingsPatch, ShopSettingsUpdate } from '@/types';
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
  Undo2,
} from 'lucide-react';

function isValidIndianWhatsAppNumber(value: string): boolean {
  const digits = value.replace(/\D/g, '').replace(/^0+/, '');
  return /^[6-9]\d{9}$/.test(digits) || /^91[6-9]\d{9}$/.test(digits);
}

function parseMoneyInput(value: string, invalidMessage: string): number | null {
  if (!value.trim()) return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error(invalidMessage);
  }
  return rupeesToPaise(amount);
}

const REFUND_NOTE_MAX_LENGTH = 1000;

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
  const [refundNote, setRefundNote] = useState('');

  const fetchSettings = useCallback(async () => {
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
        const settings: ShopSettings | undefined = shopData.settings;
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
          setRefundNote(settings.refund_policy_note || '');
          setServiceablePincodes(settings.serviceable_pincodes || []);
          setDeliveryCharge(
            settings.delivery_charge != null ? paiseToRupees(settings.delivery_charge) : ''
          );
          setFreeDeliveryAbove(
            settings.free_delivery_above != null ? paiseToRupees(settings.free_delivery_above) : ''
          );
        }
      } else {
        setError(response.error?.message || t('fetchFailed'));
      }
    } catch {
      setError(t('fetchFailed'));
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const handleAddPincode = () => {
    const normalizedPincode = normalizeIndianPincode6(newPincode);
    if (newPincode.trim() && !serviceablePincodes.includes(normalizedPincode)) {
      if (normalizedPincode) {
        setServiceablePincodes([...serviceablePincodes, normalizedPincode]);
        setNewPincode('');
        setPincodeError(null);
      } else {
        setPincodeError(t('errors.pincodeInvalid'));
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
        setPincodeError(t('errors.pincodeInvalid'));
        throw new Error(t('errors.pincodeInvalid'));
      }
      setPincodeError(null);
      if (whatsappNumber.trim() && !isValidIndianWhatsAppNumber(whatsappNumber)) {
        throw new Error(t('errors.whatsappInvalid'));
      }
      if (pincode.trim() && !isValidPincode(pincode)) {
        throw new Error(t('errors.storePincodeInvalid'));
      }
      if (!deliveryEnabled && !pickupEnabled) {
        throw new Error(t('errors.modeRequired'));
      }

      const normalizedUpiId = normalizeUpiId(upiId);
      if (normalizedUpiId && !UPI_ID_PATTERN.test(normalizedUpiId)) {
        setUpiIdError(t('upi.idInvalid'));
        throw new Error(t('upi.idInvalid'));
      }
      setUpiIdError(null);

      const deliveryChargePaise = parseMoneyInput(deliveryCharge, t('errors.deliveryChargeInvalid'));
      const freeDeliveryAbovePaise = parseMoneyInput(freeDeliveryAbove, t('errors.freeDeliveryInvalid'));

      const pincodesToSave = normalizedPendingPincode && !serviceablePincodes.includes(normalizedPendingPincode)
        ? [...serviceablePincodes, normalizedPendingPincode]
        : serviceablePincodes;

      if (deliveryEnabled && pincodesToSave.length === 0) {
        setPincodeError(t('errors.pincodeNeeded'));
        throw new Error(t('errors.pincodeNeededForDelivery'));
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
        refund_policy_note: refundNote.trim() || null,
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
        setSuccess(t('saved'));
        // Refresh data
        fetchSettings();
      } else {
        setError(response.error?.message || t('saveFailed'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return <PageLoader />;
  }

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold md:text-2xl">{t('title')}</h1>
          <p className="text-muted-foreground">{t('subtitle')}</p>
        </div>
        <Button onClick={handleSave} disabled={isSaving} className="hidden shrink-0 md:inline-flex">
          {isSaving ? (
            <>
              <LoadingSpinner size="sm" className="mr-2" />
              {t('saving')}
            </>
          ) : (
            <>
              <Save className="mr-2 h-4 w-4" aria-hidden="true" />
              {t('save')}
            </>
          )}
        </Button>
      </div>

      {/* Error/Success Messages */}
      {error && (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-destructive-soft px-4 py-2 text-destructive">
          <span className="min-w-0">{error}</span>
          <Button variant="ghost" size="icon" className="shrink-0" aria-label={t('dismiss')} onClick={() => setError(null)}>
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      )}

      {success && (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-success-soft px-4 py-2 text-success">
          <span className="min-w-0">{success}</span>
          <Button variant="ghost" size="icon" className="shrink-0" aria-label={t('dismiss')} onClick={() => setSuccess(null)}>
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      )}

      <div className="grid gap-4 md:gap-6 lg:grid-cols-2">
        {/* Pause new orders */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PauseCircle className="h-5 w-5" aria-hidden="true" />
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
              <Store className="h-5 w-5" aria-hidden="true" />
              {t('basic.title')}
            </CardTitle>
            <CardDescription>{t('basic.description')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">{t('basic.nameLabel')}</Label>
              <Input
                id="name"
                value={name}
                disabled
                placeholder={t('basic.namePlaceholder')}
              />
              <p className="text-xs text-muted-foreground">{t('basic.nameHint')}</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="slug">{t('basic.slugLabel')}</Label>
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
              <Phone className="h-5 w-5" aria-hidden="true" />
              {t('contact.title')}
            </CardTitle>
            <CardDescription>{t('contact.description')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="whatsapp" className="flex items-center gap-2">
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                {t('contact.whatsappLabel')}
              </Label>
              <Input
                id="whatsapp"
                type="tel"
                inputMode="tel"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder={t('contact.whatsappPlaceholder')}
              />
              <p className="text-xs text-muted-foreground">{t('contact.whatsappHint')}</p>
            </div>
          </CardContent>
        </Card>

        {/* Store Location */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MapPin className="h-5 w-5" aria-hidden="true" />
              {t('location.title')}
            </CardTitle>
            <CardDescription>{t('location.description')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="address">{t('location.addressLabel')}</Label>
              <Textarea
                id="address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={t('location.addressPlaceholder')}
                rows={2}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="city">{t('location.cityLabel')}</Label>
                <Input
                  id="city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder={t('location.cityPlaceholder')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pincode">{t('location.pincodeLabel')}</Label>
                <Input
                  id="pincode"
                  inputMode="numeric"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  placeholder={t('location.pincodePlaceholder')}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Public Branding */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ImageIcon className="h-5 w-5" aria-hidden="true" />
              {t('branding.title')}
            </CardTitle>
            <CardDescription>{t('branding.description')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="shortDescription">{t('branding.shortDescriptionLabel')}</Label>
              <Textarea
                id="shortDescription"
                value={shortDescription}
                onChange={(e) => setShortDescription(e.target.value)}
                placeholder={t('branding.shortDescriptionPlaceholder')}
                rows={2}
              />
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>{t('branding.logoLabel')}</Label>
                <ImageUpload
                  value={logoUrl ? [logoUrl] : []}
                  onChange={(urls) => setLogoUrl(urls[0] || '')}
                  max={1}
                />
              </div>

              <div className="space-y-2">
                <Label>{t('branding.bannerLabel')}</Label>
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
              <Truck className="h-5 w-5" aria-hidden="true" />
              {t('delivery.title')}
            </CardTitle>
            <CardDescription>{t('delivery.description')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Label htmlFor="deliveryEnabled" className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
              <span className="space-y-0.5">
                <span className="block">{t('delivery.enableLabel')}</span>
                <span className="block text-xs font-normal text-muted-foreground">{t('delivery.enableHint')}</span>
              </span>
              <Switch
                id="deliveryEnabled"
                aria-label={t('delivery.enableLabel')}
                checked={deliveryEnabled}
                onCheckedChange={setDeliveryEnabled}
              />
            </Label>

            {deliveryEnabled && (
              <>
                <Separator />

                <div className="space-y-2">
                  <Label htmlFor="deliveryCharge" className="flex items-center gap-2">
                    <IndianRupee className="h-4 w-4" aria-hidden="true" />
                    {t('delivery.chargeLabel')}
                  </Label>
                  <Input
                    id="deliveryCharge"
                    type="number"
                    inputMode="decimal"
                    value={deliveryCharge}
                    onChange={(e) => setDeliveryCharge(e.target.value)}
                    placeholder={t('delivery.chargePlaceholder')}
                    min="0"
                    step="0.01"
                  />
                  <p className="text-xs text-muted-foreground">{t('delivery.chargeHint')}</p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="freeDeliveryAbove">{t('delivery.freeAboveLabel')}</Label>
                  <Input
                    id="freeDeliveryAbove"
                    type="number"
                    inputMode="decimal"
                    value={freeDeliveryAbove}
                    onChange={(e) => setFreeDeliveryAbove(e.target.value)}
                    placeholder={t('delivery.freeAbovePlaceholder')}
                    min="0"
                    step="0.01"
                  />
                  <p className="text-xs text-muted-foreground">{t('delivery.freeAboveHint')}</p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="serviceablePincode">{t('delivery.pincodesLabel')}</Label>
                  <div className="flex gap-2">
                    <Input
                      id="serviceablePincode"
                      inputMode="numeric"
                      value={newPincode}
                      onChange={(e) => {
                        setNewPincode(e.target.value);
                        setPincodeError(null);
                      }}
                      placeholder={t('delivery.pincodePlaceholder')}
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
                      size="icon"
                      className="shrink-0"
                      aria-label={t('delivery.addPincode')}
                      onClick={handleAddPincode}
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">{t('delivery.pincodesHint')}</p>
                  {pincodeError && (
                    <p id="serviceable-pincode-error" role="alert" className="text-sm text-destructive">
                      {pincodeError}
                    </p>
                  )}

                  {serviceablePincodes.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {serviceablePincodes.map((pc) => (
                        <Badge key={pc} variant="secondary" className="h-11 gap-1 pl-3 pr-1 text-sm">
                          {pc}
                          <button
                            type="button"
                            onClick={() => handleRemovePincode(pc)}
                            aria-label={t('delivery.removePincode', { pincode: pc })}
                            className="flex size-9 items-center justify-center hover:text-destructive"
                          >
                            <X className="h-3 w-3" aria-hidden="true" />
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
              <Smartphone className="h-5 w-5" aria-hidden="true" />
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

        {/* Refund note */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Undo2 className="h-5 w-5" aria-hidden="true" />
              {t('refund.title')}
            </CardTitle>
            <CardDescription>{t('refund.description')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <Label htmlFor="refundNote">{t('refund.label')}</Label>
            <Textarea
              id="refundNote"
              value={refundNote}
              onChange={(e) => setRefundNote(e.target.value)}
              placeholder={t('refund.placeholder')}
              maxLength={REFUND_NOTE_MAX_LENGTH}
              rows={4}
            />
            <p className="text-xs text-muted-foreground">{refundNote.length}/{REFUND_NOTE_MAX_LENGTH}</p>
          </CardContent>
        </Card>

        {/* Pickup Settings */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-5 w-5" aria-hidden="true" />
              {t('pickup.title')}
            </CardTitle>
            <CardDescription>{t('pickup.description')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Label htmlFor="pickupEnabled" className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
              <span className="space-y-0.5">
                <span className="block">{t('pickup.enableLabel')}</span>
                <span className="block text-xs font-normal text-muted-foreground">{t('pickup.enableHint')}</span>
              </span>
              <Switch
                id="pickupEnabled"
                aria-label={t('pickup.enableLabel')}
                checked={pickupEnabled}
                onCheckedChange={setPickupEnabled}
              />
            </Label>

            {pickupEnabled && (
              <>
                <Separator />

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="storeAddress">{t('pickup.addressLabel')}</Label>
                    <Textarea
                      id="storeAddress"
                      value={storeAddress}
                      onChange={(e) => setStoreAddress(e.target.value)}
                      placeholder={t('pickup.addressPlaceholder')}
                      rows={2}
                    />
                    <p className="text-xs text-muted-foreground">{t('pickup.addressHint')}</p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="pickupHours">{t('pickup.hoursLabel')}</Label>
                    <Textarea
                      id="pickupHours"
                      value={pickupHours}
                      onChange={(e) => setPickupHours(e.target.value)}
                      placeholder={t('pickup.hoursPlaceholder')}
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
          {success && <p role="status" className="text-sm text-success">{success}</p>}
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving ? t('saving') : t('save')}
          </Button>
        </div>
      </div>
    </div>
  );
}
