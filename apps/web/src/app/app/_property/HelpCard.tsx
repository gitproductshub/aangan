import { FILE_KINDS, type FileKind, type ListingKind, listingAsks, type ListingStep } from '@aangan/validation';
import type { HelpText } from '../../../i18n/help/en';
import { HelpSheet } from './HelpSheet';

type Topic = keyof HelpText['texts'];
const FILES: Record<FileKind, Topic> = { PHOTO: 'photos', VIDEO: 'video', PDF: 'papers' };
/** Questions that are explained together, or in other words. */
const SAME: Partial<Record<string, Topic>> = { unit: 'size', school: 'near', hospital: 'near', carpet: 'sizes', builtUp: 'sizes', superBuiltUp: 'sizes' };

/** What is explained in this step, for this kind of property. */
function helpTopics(kind: ListingKind, step: ListingStep, all: HelpText['texts']): { need: Topic[]; more: Topic[] } {
  if (step === 'media') return { need: [], more: FILE_KINDS.map((k) => (k === 'PDF' && kind.form === 'FARM' ? 'farmPapers' : FILES[k])) };
  if (step === 'words') return { need: ['check', 'send'], more: ['description'] };
  const topic = (field: string) => (field === 'price' && kind.purpose === 'RENT' ? 'rent' : (SAME[field] ?? field)) as Topic;
  // Every question of the step, also the ones that come only after an answer.
  const once = (fields: readonly string[]) => [...new Set(fields.map(topic))].filter((x) => x in all);
  const { need, more } = listingAsks({ ...kind, whose: 'OWNER' }, step);
  return { need: step === 'type' ? ['purpose', 'typeId'] : once(need), more: once(more) };
}

/** "?" of "Add property". */
export function HelpCard({ kind, step, onClose }: { kind: ListingKind; step: ListingStep; onClose: () => void }) {
  return (
    <HelpSheet
      texts={({ steps, texts }) => {
        const { need, more } = helpTopics(kind, step, texts);
        return { intro: steps[step], need: need.map((x) => texts[x]), more: more.map((x) => texts[x]) };
      }}
      onClose={onClose}
    />
  );
}
