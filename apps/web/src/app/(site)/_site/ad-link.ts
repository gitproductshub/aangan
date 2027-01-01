/** The word on the button of an ad says what is behind its link: the kind of page of our website, or something else. */
export type AdCta = 'project' | 'property' | 'list' | 'profile' | 'more';
export function ctaOf(link: string): AdCta {
  if (/^\/projects\/./.test(link)) return 'project';
  if (/^\/property\/./.test(link)) return 'property';
  if (/^\/(properties|projects)(\?|$)/.test(link)) return 'list';
  return /^\/(builders|brokers|vendors)\/./.test(link) ? 'profile' : 'more';
}
