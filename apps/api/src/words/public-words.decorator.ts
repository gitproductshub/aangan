import { SetMetadata } from '@nestjs/common';

export const PUBLIC_WORDS = 'aangan:public-words';
/** What is written here is read by others: no word of Super Admin's list may stand in it (`PublicWordsInterceptor`). The routes are listed in words.e2e.spec.ts. */
export const PublicWords = () => SetMetadata(PUBLIC_WORDS, true);
