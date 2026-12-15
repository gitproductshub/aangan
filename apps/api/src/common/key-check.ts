/**
 * Result of a startup key check (owner rule 15 Dec). "wrong-keys" = the provider itself refused the key: the deploy
 * must fail. "unreachable" = the provider could not be asked (network / outage): only a warning, so an outage at the
 * provider never blocks a deploy.
 */
export type KeyCheck = 'ok' | 'wrong-keys' | 'unreachable';
