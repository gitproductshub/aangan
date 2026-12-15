'use client';

import { useState } from 'react';
import { BackToTop } from '../../components/BackToTop';
import { Brand } from '../../components/Brand';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Badge, Chip, ChipGroup, Tag } from '../../components/Chip';
import { EmptyState } from '../../components/EmptyState';
import { LanguageSwitch } from '../../components/LanguageSwitch';
import { OptionGroup } from '../../components/OptionGroup';
import { Pagination } from '../../components/Pagination';
import { usePreferences } from '../../components/PreferencesProvider';
import { SkeletonList } from '../../components/Skeleton';
import { Table } from '../../components/Table';
import { TextField } from '../../components/TextField';
import { ThemeToggle } from '../../components/ThemeToggle';
import { useToast } from '../../components/Toast';
import type { TextSize, Theme } from '../../lib/preferences';
import styles from './DesignShowcase.module.css';
import { OtpTester } from './OtpTester';

const COLOURS = ['--brand', '--primary', '--onBrand', '--ink', '--muted', '--line', '--soft', '--chip', '--card', '--bg', '--good', '--bad'];

export function DesignShowcase() {
  const { messages: m, theme, setTheme, textSize, setTextSize } = usePreferences();
  const d = m.design;
  const toast = useToast();
  const [type, setType] = useState(0);
  const [page, setPage] = useState(1);
  const [bigPage, setBigPage] = useState(6);
  const [phone, setPhone] = useState('98765');

  const rows = [
    { id: '1', name: 'Ramesh Patel', tone: 'warn' as const, status: m.status.new },
    { id: '2', name: 'Meena Shah', tone: 'info' as const, status: m.status.visit },
    { id: '3', name: 'Arjun Kumar', tone: 'ok' as const, status: m.status.talked },
  ];

  return (
    <div className={styles.page} data-surface="panel">
      <header className={styles.header}>
        <Brand />
        <div className={styles.controls}>
          <LanguageSwitch />
          <ThemeToggle />
        </div>
      </header>

      <main className={styles.main}>
        <div>
          <h1 className={styles.title}>{d.title}</h1>
          <p className={styles.lead}>{d.sub}</p>
          <p className={styles.lead}>{d.sample}</p>
        </div>

        <div className={styles.grid}>
          <Card>
            <p className={styles.label}>{m.common.theme}</p>
            <OptionGroup<Theme>
              label={m.common.theme}
              value={theme}
              onChange={setTheme}
              options={[
                { value: 'light', label: m.common.light },
                { value: 'dark', label: m.common.dark },
                { value: 'auto', label: m.common.auto },
              ]}
            />
            <p className={styles.small} style={{ marginTop: 8 }}>
              {m.common.auto}: {m.common.autoSub}
            </p>
            <p className={styles.label} style={{ marginTop: 22 }}>
              {m.common.textSize}
            </p>
            <OptionGroup<TextSize>
              label={m.common.textSize}
              value={textSize}
              onChange={setTextSize}
              options={[
                { value: 'normal', label: m.common.textNormal },
                { value: 'large', label: m.common.textLarge },
                { value: 'xlarge', label: m.common.textXLarge },
              ]}
            />
          </Card>

          <section className={styles.section} aria-labelledby="s-type">
            <h2 id="s-type" className={styles.h2}>
              {d.type}
            </h2>
            <Card className={styles.stack}>
              <p className={styles.heading}>{d.heading}</p>
              <p className={styles.body}>{d.body}</p>
              <p className={styles.small}>{d.phoneHelp}</p>
            </Card>
          </section>

          <section className={styles.section} aria-labelledby="s-colours">
            <h2 id="s-colours" className={styles.h2}>
              {d.colours}
            </h2>
            <div className={styles.swatches}>
              {COLOURS.map((c) => (
                <div key={c} className={styles.swatch}>
                  <span className={styles.chipBox} style={{ background: `var(${c})` }} />
                  {c}
                </div>
              ))}
            </div>
          </section>

          <section className={styles.section} aria-labelledby="s-buttons">
            <h2 id="s-buttons" className={styles.h2}>
              {d.buttons}
            </h2>
            <div className={styles.stack}>
              <Button fullWidth>{d.sendOtp}</Button>
              <Button variant="secondary" fullWidth>
                {d.continue}
              </Button>
              <div className={styles.row}>
                <Button variant="outline" size="sm">
                  {d.register}
                </Button>
                <Button variant="secondary" size="md">
                  {m.common.cancel}
                </Button>
                <Button size="md" disabled>
                  {d.sendOtp}
                </Button>
              </div>
            </div>
          </section>

          <section className={styles.section} aria-labelledby="s-form">
            <h2 id="s-form" className={styles.h2}>
              {d.form}
            </h2>
            <div className={styles.stack}>
              <TextField label={d.fullName} placeholder={d.phName} autoComplete="name" />
              <TextField
                label={d.phone}
                prefix="+91"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/[^0-9]/g, '').slice(0, 10))}
                placeholder="98765 43210"
                help={d.phoneHelp}
                error={phone.length > 0 && phone.length < 10 ? d.phoneError : undefined}
              />
              <TextField label={d.email} type="email" autoComplete="email" placeholder="ramesh@gmail.com" />
            </div>
          </section>

          <section className={styles.section} aria-labelledby="s-card">
            <h2 id="s-card" className={styles.h2}>
              {d.cards}
            </h2>
            <Card>
              <div className={styles.cardTop}>
                <div>
                  <p className={styles.cardTitle}>{d.cardTitle}</p>
                  <p className={styles.cardSub}>{d.cardSub}</p>
                </div>
                <p className={styles.price}>₹85 L</p>
              </div>
              <div className={styles.row} style={{ marginTop: 14, gap: 8 }}>
                <Tag>{d.enquiries}</Tag>
                <Badge tone="verified">{m.status.verified}</Badge>
              </div>
            </Card>
          </section>

          <section className={styles.section} aria-labelledby="s-chips">
            <h2 id="s-chips" className={styles.h2}>
              {d.chips}
            </h2>
            <ChipGroup label={d.chips}>
              {d.types.map((t, i) => (
                <Chip key={t} selected={type === i} onClick={() => setType(i)}>
                  {t}
                </Chip>
              ))}
            </ChipGroup>
            <div className={styles.row}>
              <Badge tone="warn">{m.status.new}</Badge>
              <Badge tone="info">{m.status.visit}</Badge>
              <Badge tone="ok">{m.status.talked}</Badge>
            </div>
          </section>

          <section className={styles.section} aria-labelledby="s-table">
            <h2 id="s-table" className={styles.h2}>
              {d.table}
            </h2>
            <Table
              columns={[
                { key: 'name', label: d.colName },
                { key: 'city', label: d.colCity },
                { key: 'status', label: d.colStatus },
              ]}
              rows={rows.map((r) => ({
                id: r.id,
                cells: { name: r.name, city: d.city, status: <Badge tone={r.tone}>{r.status}</Badge> },
              }))}
            />
          </section>

          <section className={styles.section} aria-labelledby="s-pages">
            <h2 id="s-pages" className={styles.h2}>
              {d.pagination}
            </h2>
            <Pagination page={page} total={3} onChange={setPage} />
            <Pagination page={bigPage} total={20} onChange={setBigPage} />
          </section>

          <section className={styles.section} aria-labelledby="s-toast">
            <h2 id="s-toast" className={styles.h2}>
              {d.toast}
            </h2>
            <div>
              <Button variant="secondary" size="md" onClick={() => toast(d.toastText)}>
                {d.showToast}
              </Button>
            </div>
          </section>

          <section className={styles.section} aria-labelledby="s-skeleton">
            <h2 id="s-skeleton" className={styles.h2}>
              {d.skeleton}
            </h2>
            <Card style={{ padding: '4px 16px' }}>
              <SkeletonList rows={3} label={m.common.loading} />
            </Card>
          </section>

          <section className={styles.section} aria-labelledby="s-empty">
            <h2 id="s-empty" className={styles.h2}>
              {d.empty}
            </h2>
            <EmptyState
              title={m.empty.title}
              sub={d.emptySub}
              action={
                <Button size="md" onClick={() => setType(0)}>
                  {d.types[0]}
                </Button>
              }
            />
          </section>

          <section className={styles.section} aria-labelledby="s-otp">
            <h2 id="s-otp" className={styles.h2}>
              {m.otp.title}
            </h2>
            <p className={styles.small}>{m.otp.help}</p>
            <Card>
              <OtpTester />
            </Card>
          </section>

          <section className={styles.section} aria-labelledby="s-top">
            <h2 id="s-top" className={styles.h2}>
              {d.backTop}
            </h2>
            <p className={styles.small}>{d.backTopHelp}</p>
          </section>
        </div>
        <div className={styles.spacer} aria-hidden="true" />
      </main>
      <BackToTop />
    </div>
  );
}
