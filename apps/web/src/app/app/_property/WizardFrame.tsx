import type { ListingKind, ListingStep } from '@aangan/validation';
import type { ComponentProps } from 'react';
import { useMessages } from '../../../components/PreferencesProvider';
import { useMember } from '../member-context';
import { HelpCard } from './HelpCard';
import { wordsFor } from './property-types';
import { StepFrame } from './StepFrame';

type Frame = Omit<ComponentProps<typeof StepFrame<ListingStep>>, 'words' | 'help' | 'first' | 'listed'>;

/** One step of "Add property". */
export function WizardFrame({ kind, ...frame }: Frame & { /** The words of the questions depend on it. */ kind: ListingKind }) {
  const { step } = frame;
  const messages = useMessages();
  const t = wordsFor(messages.property, kind);
  const [title, sub] = useMember().house && step === 'words' ? messages.own.last : t.steps[step];
  // The first step is full of pictures; in the last two nothing has a star.
  return <StepFrame words={[title ?? '', sub ?? '']} help={(onClose) => <HelpCard kind={kind} step={step} onClose={onClose} />} first={step === 'type'} listed={!['type', 'media', 'words'].includes(step)} {...frame} />;
}
