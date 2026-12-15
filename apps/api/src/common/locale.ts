// Product languages (Common p4). Messages (email, later SMS / push) go out in the member's language.
export const LOCALES = ['en', 'hi', 'gu'] as const;
export type Locale = (typeof LOCALES)[number];
