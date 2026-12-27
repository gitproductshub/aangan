import { PROJECT_STEPS, type ProjectStep } from '@aangan/validation';
import type { ComponentProps } from 'react';
import { useMessages } from '../../../components/PreferencesProvider';
import type { HelpText } from '../../../i18n/help/en';
import { HelpSheet } from '../_property/HelpSheet';
import { StepFrame } from '../_property/StepFrame';
import { useMember } from '../member-context';

type Topic = keyof HelpText['project']['texts'];
const TOPICS: Record<ProjectStep, { need: Topic[]; more: Topic[] }> = {
  base: { need: ['name', 'kinds', 'stage', 'readyBy'], more: ['rera'] },
  place: { need: ['city', 'area'], more: ['address', 'pin'] },
  words: { need: [], more: ['about', 'amenities'] },
  media: { need: [], more: ['photos', 'plans', 'designs', 'video', 'brochure'] },
  check: { need: ['check', 'send'], more: [] },
};

/** What only a developer is asked. */
const DEVELOPER: Partial<Record<ProjectStep, Topic>> = { base: 'type', media: 'master' };

type Frame = Omit<ComponentProps<typeof StepFrame<ProjectStep>>, 'words' | 'help' | 'first' | 'listed' | 'steps'>;

/** One step of "Add project" (P2 Project): the frame of "Add property". */
export function ProjectFrame(frame: Frame) {
  const { step } = frame;
  const t = useMessages().projects;
  const own = useMember().role === 'DEVELOPER' ? DEVELOPER[step] : undefined;
  const first = (is: boolean): Topic[] => (own && is ? [own] : []);
  return (
    <StepFrame
      words={t.steps[step]}
      steps={PROJECT_STEPS}
      listed={step === 'base' || step === 'place'}
      help={(onClose) => (
        <HelpSheet
          texts={({ project: { steps, texts } }) => ({ intro: steps[step], need: [...first(step === 'base'), ...TOPICS[step].need].map((x) => texts[x]), more: [...first(step === 'media'), ...TOPICS[step].more].map((x) => texts[x]) })}
          onClose={onClose}
        />
      )}
      {...frame}
    />
  );
}
