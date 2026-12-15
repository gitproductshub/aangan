import type { ButtonHTMLAttributes } from 'react';
import { Icon } from './icons';
import styles from './IconButton.module.css';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** What the button does, read out by screen readers (there is no visible text). */
  label: string;
  icon: string;
  size?: 44 | 40;
  shape?: 'round' | 'square';
}

export function IconButton({ label, icon, size = 44, shape = 'round', type = 'button', className, ...rest }: IconButtonProps) {
  const classes = [styles.icon, styles[shape], size === 44 ? styles.s44 : styles.s40, className].filter(Boolean).join(' ');
  return (
    <button type={type} aria-label={label} className={classes} {...rest}>
      <Icon path={icon} size={size === 44 ? 20 : 19} strokeWidth={shape === 'round' ? 1.9 : 2.2} />
    </button>
  );
}
