import type { HTMLAttributes } from 'react';
import styles from './Card.module.css';

export function Card({
  padded = true,
  className,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { padded?: boolean }) {
  const classes = [styles.card, padded ? styles.pad : styles.flush, className].filter(Boolean).join(' ');
  return <div className={classes} {...rest} />;
}
