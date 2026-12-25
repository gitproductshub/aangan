'use client';

import { cleanText, LIMITS, type Pin } from '@aangan/validation';
import { useEffect, useId, useRef, useState } from 'react';
import { FieldBox } from '../../../components/FieldBox';
import { Icon, ICON } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { PIN } from '../_admin/MemberRows';
import styles from './Media.module.css';
import type { FoundPlace, MapLook, Search } from './useMap';

const GLASS = 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM21 21l-5-5';
const LEAST = 3;
const STOPPED_TYPING_MS = 450;

/** "Road, area or apartment" on top of the map. The places stand over the map, so nothing below moves; a tap brings the map there. */
export function MapSearch({ look, near, city, search, onPlace }: { look: MapLook | null; near: Pin; city: string | null; search: Search; onPlace: (place: FoundPlace) => void }) {
  const t = useMessages().property.map;
  const id = useId();
  const [text, setText] = useState('');
  const [state, setState] = useState<{ places: FoundPlace[] } | { problem: 'busy' | 'off' } | 'asking' | null>(null);
  const asked = useRef(0);
  const field = useRef<HTMLInputElement>(null);
  const q = cleanText(text);
  const go = async (words: string) => {
    const mine = ++asked.current;
    setState('asking');
    const answer = await search(words, near, city);
    // An answer to older words comes too late.
    if (mine === asked.current) setState(answer);
  };
  const goNow = useRef(go);
  useEffect(() => {
    goNow.current = go;
  });
  const typing = look?.typing ?? false;
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => {
    if (!typing || q.length < LEAST || q === chosen) return;
    const wait = window.setTimeout(() => void goNow.current(q), STOPPED_TYPING_MS);
    return () => window.clearTimeout(wait);
  }, [typing, q, chosen]);
  const clear = () => {
    asked.current += 1;
    setState(null);
  };
  const places = state && typeof state === 'object' && 'places' in state ? state.places : null;
  const line = state === 'asking' ? t.searching : places?.length === 0 ? t.nothing : state && typeof state === 'object' && 'problem' in state ? (state.problem === 'busy' ? t.searchBusy : t.searchOff) : null;
  return (
    <form
      className={styles.find}
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (q.length >= LEAST && look) void go(q);
      }}
      onKeyDown={(e) => {
        // Escape closes the places first, not the whole card.
        if (e.key === 'Escape' && state) {
          e.stopPropagation();
          e.nativeEvent.stopImmediatePropagation();
          clear();
        }
      }}
    >
      <label htmlFor={id} className={styles.findLabel}>
        {t.find}
      </label>
      <FieldBox className={styles.findRow}>
        <input
          ref={field}
          id={id}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          placeholder={t.findPh}
          value={text}
          maxLength={LIMITS.search}
          onChange={(e) => {
            setText(e.target.value);
            setChosen(null);
            clear();
          }}
        />
        {text ? (
          <button
            type="button"
            className={styles.findClear}
            aria-label={t.findClear}
            onClick={() => {
              setText('');
              clear();
              field.current?.focus();
            }}
          >
            <Icon path={ICON.close} size={17} strokeWidth={2.4} />
          </button>
        ) : null}
        <button type="submit" className={styles.findGo} aria-label={t.findGo} aria-disabled={q.length < LEAST}>
          <Icon path={GLASS} size={19} strokeWidth={2.2} />
        </button>
      </FieldBox>
      {state ? (
        <div className={styles.found}>
          {line ? (
            <p className={styles.foundLine} role="status">
              {line}
            </p>
          ) : null}
          {places && places.length > 0 ? (
            <ul aria-label={t.found}>
              {places.map((p) => (
                <li key={`${p.lat}/${p.lng}/${p.name}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setText(p.name);
                      setChosen(cleanText(p.name));
                      clear();
                      // The keyboard of a phone would cover the map.
                      field.current?.blur();
                      onPlace(p);
                    }}
                  >
                    <Icon path={PIN} size={18} strokeWidth={1.9} />
                    <span>
                      <b>{p.name}</b>
                      {p.detail ? <small>{p.detail}</small> : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
