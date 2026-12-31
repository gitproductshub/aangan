import { FILE_RULES, type FileKind, type ListingKind } from '@aangan/validation';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { MediaBlocks } from './MediaBlocks';
import { type ListingFile, wordsFor } from './property-types';
import type { Files } from './useFiles';

/** "Photos and video" of "Add property": photos with their order and cover, one video, papers. */
export function MediaStep({ listing, list, files, minutes, papers = true }: { listing: ListingKind; list: readonly ListingFile[]; files: Files<FileKind>; /** How long the video may be; not known yet = not said. */ minutes: number | null; /** Aangan adds no papers for a member: they stay the owner's own business. */ papers?: boolean }) {
  const t = wordsFor(usePreferences().messages.property, listing).files;
  const mb = (kind: FileKind) => ({ n: files.kinds[kind].most, mb: FILE_RULES[kind].bytes / 1024 / 1024 });
  return (
    <MediaBlocks
      list={list}
      files={files}
      blocks={[
        { kind: 'PHOTO', title: t.photos, hints: [fill(t.photosHelp, mb('PHOTO'))] },
        { kind: 'VIDEO', title: t.video, hints: minutes === null ? [] : [`${fill(t.videoHelp, { ...mb('VIDEO'), m: minutes })} ${t.videoLong}`], add: t.addVideo },
        ...(papers ? [{ kind: 'PDF' as const, title: t.papers, hints: [t.papersFor, fill(t.papersMax, mb('PDF'))], lock: t.papersHelp, add: t.addPdf }] : []),
      ]}
    />
  );
}
