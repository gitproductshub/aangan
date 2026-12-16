'use client';

import { useState } from 'react';
import { cleanPhoneInput, isIndianMobile, LIMITS } from '@aangan/validation';
import { useMessages } from './PreferencesProvider';
import { TextField, type TextFieldProps } from './TextField';

export interface PhoneFieldProps extends Omit<TextFieldProps, 'value' | 'onChange' | 'label' | 'prefix'> {
  /** The 10 digits only (no +91). */
  value: string;
  onChange: (digits: string) => void;
  label?: string;
  /** A message from the server (shown instead of the format hint). */
  error?: string;
}

/**
 * Indian mobile number (validation rule, V5-28): fixed +91, only digits can be typed, never more than 10 (pasting
 * "+91 98765 43210" keeps the 10 digits), first digit 6-9. The mistake shows under the field once the person leaves it.
 * The same check (packages/validation) runs on the server.
 */
export function PhoneField({ value, onChange, label, error, onBlur, ...rest }: PhoneFieldProps) {
  const t = useMessages().form;
  const [touched, setTouched] = useState(false);
  const wrong = touched && value !== '' && !isIndianMobile(value);
  return (
    <TextField
      label={label ?? t.phone}
      prefix="+91"
      type="tel"
      inputMode="numeric"
      autoComplete="tel-national"
      maxLength={LIMITS.phone}
      placeholder="98765 43210"
      {...rest}
      value={value}
      onChange={(e) => onChange(cleanPhoneInput(e.target.value))}
      onBlur={(e) => {
        setTouched(true);
        onBlur?.(e);
      }}
      error={error ?? (wrong ? t.phoneInvalid : undefined)}
    />
  );
}
