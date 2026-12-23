import { Injectable } from '@nestjs/common';
import type { PolicyLocale, PolicySide, PolicyTexts } from '@aangan/validation';
import { DatabaseService } from '../database/database.service.js';

const CACHE_MS = 15_000;

export interface PolicyVersionView {
  /** "Version 3". */
  number: number;
  /** The day it was published, in India: "2026-12-23". */
  publishedOn: string;
}
export interface LivePolicy extends PolicyVersionView {
  /** What the consent record keeps (consents.version). */
  version: string;
  texts: PolicyTexts;
}
/** What everybody may read: both texts in one language. */
export interface PublicPolicy extends PolicyVersionView {
  version: string;
  terms: PolicySide[];
  privacy: PolicySide[];
}

const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
export const publishedOn = (at: Date): string => DAY.format(at);

/** The Terms & Conditions and Privacy Policy that are live now (V3-2): the newest row of policy_versions. */
@Injectable()
export class PolicyService {
  private cached: { value: LivePolicy; at: number } | null = null;

  constructor(private readonly database: DatabaseService) {}

  /** `fresh`: not from the 15-second memory. */
  async live(fresh = false): Promise<LivePolicy> {
    if (!fresh && this.cached && Date.now() - this.cached.at < CACHE_MS) return this.cached.value;
    const row = await this.database.run({ kind: 'system', reason: 'read the live policy' }, (db) =>
      db.policyVersion.findFirstOrThrow({ orderBy: { number: 'desc' } }),
    );
    const value = { number: row.number, version: row.version, publishedOn: publishedOn(row.publishedAt), texts: row.texts as unknown as PolicyTexts };
    this.cached = { value, at: Date.now() };
    return value;
  }

  async inLanguage(locale: PolicyLocale): Promise<PublicPolicy> {
    const { texts, ...version } = await this.live();
    return { ...version, terms: texts.terms.map((s) => s[locale]), privacy: texts.privacy.map((s) => s[locale]) };
  }

  /**
   * Is this the version a person must have seen? With several API copies one may still remember the version before for some
   * seconds, so a "no" is checked again in the database.
   */
  async isLive(version: string): Promise<boolean> {
    return (await this.live()).version === version || (await this.live(true)).version === version;
  }
}
