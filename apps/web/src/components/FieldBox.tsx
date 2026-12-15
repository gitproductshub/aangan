import type { HTMLAttributes } from 'react';

/**
 * The rounded shape around an input that has something else inside it (icon, +91, button), e.g. the login email box.
 * Focus style comes from global.css [data-field] (owner rule 15 Dec): the whole shape gets the brand border, never a
 * square inside. Every new input is built with TextField or FieldBox (or carries data-field itself).
 */
export function FieldBox(props: HTMLAttributes<HTMLDivElement>) {
  return <div data-field {...props} />;
}
