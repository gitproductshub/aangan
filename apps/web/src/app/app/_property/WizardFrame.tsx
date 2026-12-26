import type { ListingKind, ListingStep } from '@aangan/validation';
import type { ComponentProps } from 'react';
import { useMessages } from '../../../components/PreferencesProvider';
import { HelpCard } from './HelpCard';
import { wordsFor } from './property-types';
import { StepFrame } from './StepFrame';

type Frame = Omit<ComponentProps<typeof StepFrame<ListingStep>>, 'words' | 'help' | 'first' | 'listed'>;

/** One step of "Add property". */
export function WizardFrame({ kind, ...frame }: Frame & { /** The words of the questions depend on it. */ kind: ListingKind }) {
  const { step } = frame;
  const t = wordsFor(useMessages().property, kind);
  // The first step is full of pictures; in the last two nothing has a star.
  return <StepFrame words={t.steps[step]} help={(onClose) => <HelpCard kind={kind} step={step} onClose={onClose} />} first={step === 'type'} listed={!['type', 'media', 'words'].includes(step)} {...frame} />;
}
