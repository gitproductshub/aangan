import { isHelpText } from '@aangan/validation';
import { ValidateBy } from 'class-validator';
import { CleanLines } from '../common/validators.js';
import type { ThreeTexts } from './help-content.service.js';

const IsHelp = (most: number) => ValidateBy({ name: 'helpText', validator: { validate: (v) => isHelpText(v, most), defaultMessage: () => 'text' } });
/** One text in the three languages, each to so many characters. */
export function threeOf(most: number) {
  class Three implements ThreeTexts {
    @CleanLines()
    @IsHelp(most)
    en!: string;

    @CleanLines()
    @IsHelp(most)
    hi!: string;

    @CleanLines()
    @IsHelp(most)
    gu!: string;
  }
  return Three;
}
