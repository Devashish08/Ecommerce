'use client';

import { useState, useRef, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { ConfirmationResult, RecaptchaVerifier } from 'firebase/auth';
import { setupRecaptcha, sendOTP } from '@/lib/firebase';
import { normalizeIndianMobile10 } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Phone, Loader2, ArrowRight, RefreshCw } from 'lucide-react';

interface PhoneOTPAuthProps {
  onSuccess: () => void;
  onError?: (error: string) => void;
}

export function PhoneOTPAuth({ onSuccess, onError }: PhoneOTPAuthProps) {
  const t = useTranslations('Auth.phone');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [resendTimer, setResendTimer] = useState(0);

  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);
  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Initialize reCAPTCHA on mount
  useEffect(() => {
    return () => {
      // Cleanup reCAPTCHA on unmount
      if (recaptchaVerifierRef.current) {
        recaptchaVerifierRef.current.clear();
      }
    };
  }, []);

  // Countdown timer for resend OTP
  useEffect(() => {
    if (resendTimer > 0) {
      const timer = setTimeout(() => setResendTimer(resendTimer - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [resendTimer]);

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhoneNumber(e.target.value);
    setError(null);
  };

  const handleSendOTP = async () => {
    const normalizedPhone = normalizeIndianMobile10(phoneNumber);
    if (!normalizedPhone) {
      setError(t('error.invalidPhone'));
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      // Setup reCAPTCHA if not already done
      if (!recaptchaVerifierRef.current) {
        recaptchaVerifierRef.current = setupRecaptcha('recaptcha-container');
      }

      const fullPhoneNumber = `+91${normalizedPhone}`;
      const result = await sendOTP(fullPhoneNumber, recaptchaVerifierRef.current);
      setConfirmationResult(result);
      setPhoneNumber(normalizedPhone);
      setStep('otp');
      setResendTimer(30);
      // Focus first OTP input
      setTimeout(() => otpInputRefs.current[0]?.focus(), 100);
    } catch (err) {
      console.error('Error sending OTP:', err);
      const errorMessage = err instanceof Error ? err.message : t('error.sendFailed');
      setError(errorMessage);
      onError?.(errorMessage);
      // Firebase resets the challenge after each send; reuse its rendered verifier.
    } finally {
      setIsLoading(false);
    }
  };

  const handleOtpChange = (index: number, value: string) => {
    // Only allow single digit
    const digit = value.replace(/\D/g, '').slice(0, 1);

    const newOtp = [...otp];
    newOtp[index] = digit;
    setOtp(newOtp);
    setError(null);

    // Auto-focus next input
    if (digit && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }

    // Auto-submit when all digits are entered
    if (digit && index === 5 && newOtp.every(d => d)) {
      handleVerifyOTP(newOtp.join(''));
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pastedData = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pastedData.length === 6) {
      const newOtp = pastedData.split('');
      setOtp(newOtp);
      otpInputRefs.current[5]?.focus();
      handleVerifyOTP(pastedData);
    }
  };

  const handleVerifyOTP = async (otpCode?: string) => {
    const code = otpCode || otp.join('');
    if (code.length !== 6) {
      setError(t('error.incompleteOtp'));
      return;
    }

    if (!confirmationResult) {
      setError(t('error.sessionExpired'));
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      await confirmationResult.confirm(code);
      onSuccess();
    } catch (err) {
      console.error('Error verifying OTP:', err);
      const errorMessage = err instanceof Error ? err.message : t('error.invalidOtp');
      setError(errorMessage);
      onError?.(errorMessage);
      // Clear OTP inputs on error
      setOtp(['', '', '', '', '', '']);
      otpInputRefs.current[0]?.focus();
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendOTP = async () => {
    if (resendTimer > 0) return;

    setOtp(['', '', '', '', '', '']);
    await handleSendOTP();
  };

  const handleChangeNumber = () => {
    setStep('phone');
    setOtp(['', '', '', '', '', '']);
    setConfirmationResult(null);
    setError(null);
  };

  return (
    <div className="space-y-4">
      {/* Hidden reCAPTCHA container */}
      <div id="recaptcha-container" />

      {step === 'phone' ? (
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="phone">{t('phoneNumber')}</Label>
            <div className="flex gap-2">
              <div className="flex items-center justify-center px-3 bg-muted rounded-md border text-sm font-medium">
                +91
              </div>
              <Input
                id="phone"
                type="tel"
                placeholder={t('phonePlaceholder')}
                value={phoneNumber}
                onChange={handlePhoneChange}
                disabled={isLoading}
                className="flex-1"
                autoComplete="tel-national"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {t('otpHint')}
            </p>
          </div>

          {error && (
            <p className="text-sm text-destructive">{error}</p>
          )}

          <Button
            onClick={handleSendOTP}
            disabled={isLoading || !normalizeIndianMobile10(phoneNumber)}
            className="w-full"
          >
            {isLoading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                {t('sending')}
              </>
            ) : (
              <>
                <Phone className="size-4" />
                {t('sendOtp')}
                <ArrowRight className="size-4" />
              </>
            )}
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>{t('enterOtp')}</Label>
              <button
                type="button"
                onClick={handleChangeNumber}
                disabled={isLoading}
                className="text-sm text-primary hover:underline"
              >
                {t('changeNumber')}
              </button>
            </div>
            <p className="text-sm text-muted-foreground">
              {t('otpSentTo', { phone: phoneNumber })}
            </p>

            <div className="flex gap-2 justify-center">
              {otp.map((digit, index) => (
                <Input
                  key={index}
                  ref={(el) => { otpInputRefs.current[index] = el; }}
                  type="text"
                  inputMode="numeric"
                  aria-label={t('otpDigit', { number: index + 1 })}
                  value={digit}
                  onChange={(e) => handleOtpChange(index, e.target.value)}
                  onKeyDown={(e) => handleOtpKeyDown(index, e)}
                  onPaste={index === 0 ? handleOtpPaste : undefined}
                  disabled={isLoading}
                  className="w-12 h-12 text-center text-lg font-semibold"
                  maxLength={1}
                />
              ))}
            </div>
          </div>

          {error && (
            <p className="text-sm text-destructive text-center">{error}</p>
          )}

          <Button
            onClick={() => handleVerifyOTP()}
            disabled={isLoading || otp.some(d => !d)}
            className="w-full"
          >
            {isLoading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                {t('verifying')}
              </>
            ) : (
              t('verifyOtp')
            )}
          </Button>

          <div className="text-center">
            <button
              type="button"
              onClick={handleResendOTP}
              disabled={resendTimer > 0 || isLoading}
              className="text-sm text-primary hover:underline disabled:text-muted-foreground disabled:no-underline inline-flex items-center gap-1"
            >
              <RefreshCw className="size-3" />
              {resendTimer > 0 ? t('resendIn', { seconds: resendTimer }) : t('resend')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
