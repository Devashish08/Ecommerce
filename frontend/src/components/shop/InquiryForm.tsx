'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, Send } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { inquiryApi } from '@/lib/api';
import { normalizeIndianMobile10 } from '@/lib/utils';

// The same limits as the API, so that the form refuses what the server would refuse.
const MAX_NAME = 120;
const MAX_MESSAGE = 1000;

type FieldError = 'nameRequired' | 'phoneInvalid' | 'messageRequired';

interface InquiryFormProps {
  shopSlug: string;
  // Fills the form for a signed-in customer; a guest types both.
  defaultName?: string;
  defaultPhone?: string;
}

// A message to the shop for a customer who does not use WhatsApp. The shop
// reads it in its admin area and calls back.
export function InquiryForm({ shopSlug, defaultName = '', defaultPhone = '' }: InquiryFormProps) {
  const t = useTranslations('Contact.form');
  const id = useId();
  const [name, setName] = useState(defaultName);
  const [phone, setPhone] = useState(defaultPhone);
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Partial<Record<'name' | 'phone' | 'message', FieldError>>>({});
  // An empty string is a failure without a server message.
  const [sendError, setSendError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sent, setSent] = useState(false);
  const sending = useRef(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending.current) return;

    const phone10 = normalizeIndianMobile10(phone);
    const found: typeof errors = {};
    if (!name.trim()) found.name = 'nameRequired';
    if (!phone10) found.phone = 'phoneInvalid';
    if (!message.trim()) found.message = 'messageRequired';
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    sending.current = true;
    setIsSending(true);
    setSendError(null);
    try {
      const response = await inquiryApi.submitInquiry(shopSlug, { name: name.trim(), phone: phone10, message: message.trim() });
      if (response.success) {
        setSent(true);
        setMessage('');
      } else {
        setSendError(response.error?.message || '');
      }
    } catch {
      setSendError('');
    } finally {
      sending.current = false;
      setIsSending(false);
    }
  };

  if (sent) {
    return (
      <div role="status" className="flex flex-col items-start gap-3 rounded-lg border border-success/25 bg-success-soft p-4">
        <p className="flex items-center gap-2 font-medium text-success">
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          {t('sent')}
        </p>
        <p className="text-sm">{t('sentHint')}</p>
        <Button type="button" variant="outline" className="h-11" onClick={() => setSent(false)}>
          {t('another')}
        </Button>
      </div>
    );
  }

  const errorId = (field: string) => `${id}-${field}-error`;
  // A field that the customer changes is not marked wrong any more; the next send checks it again.
  const clearError = (field: keyof typeof errors) =>
    setErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-name`}>{t('name')}</Label>
          <Input
            id={`${id}-name`}
            value={name}
            maxLength={MAX_NAME}
            autoComplete="name"
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? errorId('name') : undefined}
            onChange={(event) => { setName(event.target.value); clearError('name'); }}
            className="h-11"
          />
          {errors.name && <p id={errorId('name')} className="text-sm text-destructive">{t(`error.${errors.name}`)}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-phone`}>{t('phone')}</Label>
          <Input
            id={`${id}-phone`}
            type="tel"
            inputMode="numeric"
            value={phone}
            maxLength={14}
            autoComplete="tel-national"
            placeholder={t('phonePlaceholder')}
            aria-invalid={Boolean(errors.phone)}
            aria-describedby={errors.phone ? errorId('phone') : undefined}
            onChange={(event) => { setPhone(event.target.value); clearError('phone'); }}
            className="h-11"
          />
          {errors.phone && <p id={errorId('phone')} className="text-sm text-destructive">{t(`error.${errors.phone}`)}</p>}
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-message`}>{t('message')}</Label>
        <Textarea
          id={`${id}-message`}
          value={message}
          rows={4}
          maxLength={MAX_MESSAGE}
          placeholder={t('messagePlaceholder')}
          aria-invalid={Boolean(errors.message)}
          aria-describedby={errors.message ? errorId('message') : undefined}
          onChange={(event) => { setMessage(event.target.value); clearError('message'); }}
        />
        <div className="flex items-start justify-between gap-3">
          {errors.message
            ? <p id={errorId('message')} className="text-sm text-destructive">{t(`error.${errors.message}`)}</p>
            : <span />}
          <p className="shrink-0 text-xs text-muted-foreground">{message.length}/{MAX_MESSAGE}</p>
        </div>
      </div>
      {sendError !== null && <p role="alert" className="text-sm text-destructive">{sendError || t('failed')}</p>}
      <p className="text-xs text-muted-foreground">{t('privacy')}</p>
      <Button type="submit" className="h-11 w-full sm:w-auto" disabled={isSending}>
        <Send className="mr-2 h-4 w-4" aria-hidden="true" />
        {isSending ? t('sending') : t('send')}
      </Button>
    </form>
  );
}
