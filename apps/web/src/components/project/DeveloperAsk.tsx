'use client';

import Link from 'next/link';
import look from '../property/Look.module.css';

/** "Invest in this project", "You have land?" (P3 Investor, V4-7; Phase 7.7): beside a project of a developer and on the page of the company. `words`: heading, one line with "Aangan is not responsible", the button. */
export function DeveloperAsk({ words: [title, line, button], href, onClick }: { words: readonly string[]; href: string; onClick?: () => void }) {
  return (
    <section className={look.contact} aria-label={title}>
      <h2>{title}</h2>
      <p className={look.note}>{line}</p>
      <Link href={href} prefetch={false} className={look.ask} onClick={onClick}>
        {button}
      </Link>
    </section>
  );
}
