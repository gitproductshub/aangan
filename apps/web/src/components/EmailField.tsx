'use client';

import { useState } from 'react';
import { isEmail, LIMITS } from '@aangan/validation';
import { useMessages } from './PreferencesProvider';
import { TextField, type TextFieldProps } from './TextField';

export interface EmailFieldProps extends Omit<TextFieldProps, 'value' | 'onChange' | 'label' | 'type'> {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  /** A message from the server (shown instead of the format hint). */
  error?: string;
}

/**
 * Any real email (validation rule, V5-28). Max 254 characters, the mistake shows under the field once the person leaves
 * it. Spaces are trimmed and temporary (disposable) domains refused by the server (packages/validation + V5-21).
 */
export function EmailField({ value, onChange, label, error, onBlur, ...rest }: EmailFieldProps) {
  const m = useMessages();
  const [touched, setTouched] = useState(false);
  const wrong = touched && value.trim() !== '' && !isEmail(value);
  return (
    <TextField
      label={label ?? m.design.email}
      type="email"
      autoComplete="email"
      maxLength={LIMITS.email}
      placeholder="ramesh@gmail.com"
      {...rest}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={(e) => {
        setTouched(true);
        onBlur?.(e);
      }}
      error={error ?? (wrong ? m.otp.emailInvalid : undefined)}
    />
  );
}
