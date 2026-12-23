import { type TextareaHTMLAttributes, useId } from 'react';
import styles from './TextField.module.css';

/** Like TextField, for a long text: grows with what is typed (where the browser can), never smaller than `rows`. */
export function TextArea({ label, help, error, rows = 6, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; help?: string; error?: string }) {
  const id = useId();
  const note = error ?? help;
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <div className={styles.row}>
        <textarea id={id} data-field rows={rows} className={`${styles.input} ${styles.area}`} aria-invalid={error ? true : undefined} aria-describedby={note ? `${id}-note` : undefined} {...rest} />
      </div>
      {note ? (
        <p id={`${id}-note`} className={error ? styles.error : styles.help} role={error ? 'alert' : undefined}>
          {note}
        </p>
      ) : null}
    </div>
  );
}
