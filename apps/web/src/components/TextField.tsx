import { useId, type InputHTMLAttributes } from 'react';
import styles from './TextField.module.css';

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'prefix'> {
  label: string;
  /** The answer is needed: a red star (owner, 25/12/2026). */
  star?: boolean;
  /** Small grey line under the field, e.g. "For calls and WhatsApp". */
  help?: string;
  /** Mistake in simple words, e.g. "Enter your 10-digit mobile number." Shown instead of help. */
  error?: string;
  /** Fixed text before the input, e.g. "+91". */
  prefix?: string;
}

export function TextField({ label, star, help, error, prefix, id, className, ...rest }: TextFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const noteId = `${inputId}-note`;
  const prefixId = `${inputId}-prefix`;
  const note = error ?? help;
  const describedBy = [prefix && prefixId, note && noteId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')}>
      <label htmlFor={inputId} className={styles.label}>
        {label}
        {star ? (
          <span className={styles.star} aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      <div className={styles.row}>
        {prefix ? (
          <span id={prefixId} className={styles.prefix}>
            {prefix}
          </span>
        ) : null}
        <input
          id={inputId}
          data-field
          className={styles.input}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          {...rest}
        />
      </div>
      {note ? (
        <p id={noteId} className={error ? styles.error : styles.help} role={error ? 'alert' : undefined}>
          {note}
        </p>
      ) : null}
    </div>
  );
}
