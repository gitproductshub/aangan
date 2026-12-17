import type { PolicySection } from "./policy";

// Owner details that fill the [placeholders] of the Terms and Privacy texts (Phase 1.9). A value that is not known yet
// stays null: its [placeholder] is then shown as it is, so nothing is invented. Only the owner gives the legal details.
const LEGAL_DETAILS: Record<string, string | null> = {
  CITY: "Junagadh",
  "COMPANY LEGAL NAME": null,
  ADDRESS: null,
  "WEBSITE LINK": null,
  NAME: null,
  EMAIL: null,
  PHONE: null,
  LINK: null,
};

/** Puts the known owner details into the texts; unknown ones keep their [PLACEHOLDER]. */
export function fillLegal(
  sections: readonly PolicySection[],
  details: Record<string, string | null> = LEGAL_DETAILS,
): PolicySection[] {
  const fillText = (text: string) =>
    text.replace(
      /\[([A-Z ]+)\]/g,
      (whole, key: string) => details[key] ?? whole,
    );
  return sections.map(
    ([heading, points]) => [fillText(heading), points.map(fillText)] as const,
  );
}
