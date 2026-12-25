'use client';

import dynamic from 'next/dynamic';
import { useCallback, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Button } from '../../../components/Button';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { useUnfinished } from '../../../lib/unfinished';
import { MapSearch } from '../_property/MapSearch';
import type { View } from '../_property/MapView';
import { JUNAGADH, type MapProvider, useMap } from '../_property/useMap';
import settings from '../Settings.module.css';
import { BackToSettings } from './BackToSettings';
import styles from './MapSettings.module.css';
import policy from './Policy.module.css';
import { ReasonDialog } from './ReasonDialog';
import { ResetToDefault } from './ResetToDefault';
import { useRefresh } from './useRefresh';

const MapView = dynamic(() => import('../_property/MapView').then((m) => m.MapView), { ssr: false });
const PROVIDERS: MapProvider[] = ['ola', 'google', 'free'];

interface Setting {
  provider: MapProvider;
  inUse: MapProvider;
  available: MapProvider[];
  defaults: { provider: MapProvider };
}

/** Aangan control > Map: which company draws the map; he tries a company with a place he knows, then saves (owner, 25/12/2026). */
export function MapSettings() {
  const { messages } = usePreferences();
  const t = messages.maps;
  const toast = useToast();
  const [setting, setSetting] = useState<Setting | null>(null);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState<MapProvider | null>(null);
  const [saving, setSaving] = useState(false);
  const load = useCallback(async () => {
    const res = await api<Setting>('/admin/map');
    setFailed(!res.ok);
    if (res.ok) setSetting(res.data);
  }, []);
  useRefresh(load);
  const dirty = setting !== null && chosen !== null && chosen !== setting.provider;
  useUnfinished(dirty, 'page');
  if (!setting) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  const { provider, inUse, available, defaults } = setting;
  const next = chosen ?? provider;
  const save = (value: MapProvider) => api('/admin/map', { method: 'POST', body: { provider: value } });
  const saved = () => {
    setChosen(null);
    setSaving(false);
    void load();
  };
  return (
    <>
      <BackToSettings />
      <div className={styles.page}>
        <section className={settings.card} aria-label={t.which}>
          <p className={settings.heading}>{t.which}</p>
          <p className={settings.sub}>{t.sub}</p>
          {inUse !== provider ? (
            <p className={styles.resting} role="status">
              {fill(t.restingLine, { name: t.names[provider] })}
            </p>
          ) : null}
          <div role="radiogroup" aria-label={t.which} className={`${policy.choices} ${styles.list}`}>
            {PROVIDERS.map((id) => {
              const ready = available.includes(id);
              return (
                <button key={id} type="button" role="radio" aria-checked={id === next} disabled={!ready} className={`${policy.choice} ${styles.one}`} onClick={() => setChosen(id)}>
                  <span className={policy.dot} />
                  <span className={policy.rowText}>
                    <span className={styles.name}>
                      <span className={policy.choiceTitle}>{t.names[id]}</span>
                      <Badge tone={!ready ? 'off' : id !== provider || id === inUse ? 'ok' : 'warn'} className={styles.state}>
                        {!ready ? t.noKey : id !== provider ? t.ready : id === inUse ? t.using : t.resting}
                      </Badge>
                    </span>
                    <span className={policy.choiceSub}>{t.about[id]}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {available.length < PROVIDERS.length ? <p className={styles.hint}>{t.keyHint}</p> : null}
          <Button fullWidth disabled={!dirty} onClick={() => setSaving(true)}>
            {t.save}
          </Button>
          <ResetToDefault sub={t.askSub} lines={provider === defaults.provider ? [] : [{ label: t.which, now: t.names[provider], standard: t.names[defaults.provider] }]} send={() => save(defaults.provider)} onDone={saved} />
        </section>
        <TryIt key={next} provider={next} />
      </div>
      {saving ? (
        <ReasonDialog
          title={t.ask}
          sub={`${t.names[provider]} → ${t.names[next]}. ${t.askSub}`}
          button={t.save}
          noReason
          send={() => save(next)}
          onClose={() => setSaving(false)}
          onDone={() => {
            toast(messages.settings.saved);
            saved();
          }}
        />
      ) : null}
    </>
  );
}

/** The chosen company as members would see it: its own map and its own search, nothing in its place. */
function TryIt({ provider }: { provider: MapProvider }) {
  const t = usePreferences().messages.maps;
  const { look, failed, broken, search } = useMap(provider);
  const [view, setView] = useState<View>(JUNAGADH);
  return (
    <section className={settings.card} aria-label={t.try}>
      <p className={settings.heading}>
        {t.try}: {t.names[provider]}
      </p>
      <p className={settings.sub}>{t.trySub}</p>
      {failed ? (
        <p className={styles.resting} role="status">
          {fill(t.tryOff, { name: t.names[provider] })}
        </p>
      ) : (
        <div className={styles.tryIt}>
          <MapSearch look={look} near={view} city={null} search={search} onPlace={({ lat, lng }) => setView({ lat, lng, zoom: 17 })} />
          <MapView look={look} view={view} label={t.try} onMove={setView} onBroken={broken} />
        </div>
      )}
    </section>
  );
}
