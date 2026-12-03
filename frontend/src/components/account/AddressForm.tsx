'use client';

import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { isValidIndianPhone, isValidPincode } from '@/lib/utils';
import type { Address, AddressInput } from '@/types';

interface AddressFormProps {
  initialData?: Address;
  onSubmit: (data: AddressInput) => Promise<void>;
  onCancel: () => void;
}

interface FormErrors {
  name?: string;
  phone?: string;
  address_line1?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

export function AddressForm({ initialData, onSubmit, onCancel }: AddressFormProps) {
  const t = useTranslations('AddressForm');
  const [formData, setFormData] = useState<AddressInput>({
    name: '',
    phone: '',
    address_line1: '',
    address_line2: undefined,
    city: '',
    state: '',
    pincode: '',
    is_default: false,
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (initialData) {
      setFormData({
        name: initialData.name,
        phone: initialData.phone,
        address_line1: initialData.address_line1,
        address_line2: initialData.address_line2,
        city: initialData.city,
        state: initialData.state,
        pincode: initialData.pincode,
        is_default: initialData.is_default,
      });
    }
  }, [initialData]);

  const validateForm = (): boolean => {
    const newErrors: FormErrors = {};

    // Name validation
    if (!formData.name.trim()) {
      newErrors.name = t('error.nameRequired');
    }

    // Phone validation
    if (!formData.phone.trim()) {
      newErrors.phone = t('error.phoneRequired');
    } else if (!isValidIndianPhone(formData.phone)) {
      newErrors.phone = t('error.phoneInvalid');
    }

    // Address line 1 validation
    if (!formData.address_line1.trim()) {
      newErrors.address_line1 = t('error.addressRequired');
    }

    // City validation
    if (!formData.city.trim()) {
      newErrors.city = t('error.cityRequired');
    }

    // State validation
    if (!formData.state?.trim()) {
      newErrors.state = t('error.stateRequired');
    }

    // Pincode validation
    if (!formData.pincode.trim()) {
      newErrors.pincode = t('error.pincodeRequired');
    } else if (!isValidPincode(formData.pincode)) {
      newErrors.pincode = t('error.pincodeInvalid');
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit(formData);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleInputChange = (field: keyof AddressInput, value: string | boolean | undefined) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    // Clear error when user starts typing
    if (errors[field as keyof FormErrors]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Name */}
      <div className="space-y-2">
        <Label htmlFor="name">{t('nameLabel')}</Label>
        <Input
          id="name"
          placeholder={t('namePlaceholder')}
          value={formData.name}
          onChange={(e) => handleInputChange('name', e.target.value)}
          aria-invalid={!!errors.name}
        />
        {errors.name && (
          <p className="text-sm text-destructive">{errors.name}</p>
        )}
      </div>

      {/* Phone */}
      <div className="space-y-2">
        <Label htmlFor="phone">{t('phoneLabel')}</Label>
        <Input
          id="phone"
          type="tel"
          placeholder={t('phonePlaceholder')}
          value={formData.phone}
          onChange={(e) => handleInputChange('phone', e.target.value)}
          aria-invalid={!!errors.phone}
        />
        {errors.phone && (
          <p className="text-sm text-destructive">{errors.phone}</p>
        )}
      </div>

      {/* Address Line 1 */}
      <div className="space-y-2">
        <Label htmlFor="address_line1">{t('line1Label')}</Label>
        <Input
          id="address_line1"
          placeholder={t('line1Placeholder')}
          value={formData.address_line1}
          onChange={(e) => handleInputChange('address_line1', e.target.value)}
          aria-invalid={!!errors.address_line1}
        />
        {errors.address_line1 && (
          <p className="text-sm text-destructive">{errors.address_line1}</p>
        )}
      </div>

      {/* Address Line 2 */}
      <div className="space-y-2">
        <Label htmlFor="address_line2">{t('line2Label')}</Label>
        <Input
          id="address_line2"
          placeholder={t('line2Placeholder')}
          value={formData.address_line2 || ''}
          onChange={(e) => handleInputChange('address_line2', e.target.value || undefined)}
        />
      </div>

      {/* City and State in a row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* City */}
        <div className="space-y-2">
          <Label htmlFor="city">{t('cityLabel')}</Label>
          <Input
            id="city"
            placeholder={t('cityPlaceholder')}
            value={formData.city}
            onChange={(e) => handleInputChange('city', e.target.value)}
            aria-invalid={!!errors.city}
          />
          {errors.city && (
            <p className="text-sm text-destructive">{errors.city}</p>
          )}
        </div>

        {/* State */}
        <div className="space-y-2">
          <Label htmlFor="state">{t('stateLabel')}</Label>
          <Input
            id="state"
            placeholder={t('statePlaceholder')}
            value={formData.state}
            onChange={(e) => handleInputChange('state', e.target.value)}
            aria-invalid={!!errors.state}
          />
          {errors.state && (
            <p className="text-sm text-destructive">{errors.state}</p>
          )}
        </div>
      </div>

      {/* Pincode */}
      <div className="space-y-2">
        <Label htmlFor="pincode">{t('pincodeLabel')}</Label>
        <Input
          id="pincode"
          placeholder={t('pincodePlaceholder')}
          value={formData.pincode}
          onChange={(e) => handleInputChange('pincode', e.target.value)}
          aria-invalid={!!errors.pincode}
        />
        {errors.pincode && (
          <p className="text-sm text-destructive">{errors.pincode}</p>
        )}
      </div>

      {/* Set as Default */}
      <div className="flex items-center space-x-2">
        <Checkbox
          id="is_default"
          checked={formData.is_default}
          onCheckedChange={(checked) =>
            handleInputChange('is_default', checked === true)
          }
        />
        <Label htmlFor="is_default" className="cursor-pointer font-normal">
          {t('setDefault')}
        </Label>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-col-reverse sm:flex-row gap-3 pt-4">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isSubmitting}
          className="w-full sm:w-auto"
        >
          {t('cancel')}
        </Button>
        <Button
          type="submit"
          disabled={isSubmitting}
          className="w-full sm:w-auto"
        >
          {isSubmitting
            ? t('saving')
            : initialData
            ? t('update')
            : t('add')}
        </Button>
      </div>
    </form>
  );
}
