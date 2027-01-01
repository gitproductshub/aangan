import { HttpException, HttpStatus } from '@nestjs/common';
import type { AuthMember } from '../auth/auth.service.js';
import type { TranslationProblem } from '../translation/translation.types.js';

type ListingErrorCode =
  /** Tickets (Phase 9.3): somebody else has it; written down by hand without a number, an email or a name. */
  | 'TICKET_TAKEN'
  | 'TICKET_NO_ACCOUNT'
  | 'TICKET_PERSON_WRONG'
  | 'TICKET_NOT_SAME'
  /** Complaints (Phase 9.9): not there; decided or changed meanwhile; this ticket is one already; nobody to do it to. */
  | 'COMPLAINT_GONE'
  | 'COMPLAINT_CHANGED'
  | 'COMPLAINT_THERE'
  | 'COMPLAINT_NOBODY'
  /** Reviews (Phase 10.10): decided, or written anew, meanwhile. */
  | 'REVIEW_CHANGED'
  /** Help and notices (Phase 9.10): so many run already; a real one, and he is a test account; the translator says no. */
  | 'NOTICES_FULL'
  | 'NOT_A_TEST'
  | TranslationProblem
  /** The ads on the public Home (Phase 7.11): all places taken, on without a photo, the list is another one by now. */
  | 'BANNERS_FULL'
  | 'DOWNLOAD_EMPTY'
  | 'DOWNLOAD_TOO_MANY'
  | 'BANNER_NO_PHOTO'
  | 'BANNERS_CHANGED'
  /** Events and Featured (Phase 10.13): the page is over or away; it stands there already; it is not up now. */
  | 'EVENT_GONE'
  | 'FEATURED_THERE'
  | 'FEATURED_CLOSED'
  | 'LISTING_GONE'
  /** It is not a draft (any more). */
  | 'LISTING_SENT'
  | 'LISTING_NOT_COMPLETE'
  | 'LISTING_DRAFTS_FULL'
  /** All free places of the customer are used. */
  | 'LISTING_PLACES_FULL'
  | 'PROJECT_PLACES_FULL'
  | 'ENQUIRY_WAITS'
  /** So many were sent today already (V5-24). */
  | 'LISTING_DAY_FULL'
  /** Decided, sold or over meanwhile: this can not be done with it now. */
  | 'LISTING_CHANGED'
  /** Super Admin gives it to an account that cannot have one. */
  | 'LISTING_OWNER_WRONG'
  /** Two that look the same cannot become one: another owner or purpose, or somebody is bound to the one that goes (Phase 9.8). */
  | 'LISTINGS_NOT_ONE'
  /** The only photo of a property is not taken out: then the whole property is taken down. */
  | 'LAST_PHOTO'
  /** Featured was asked for this property already, and nobody decided yet. */
  | 'FEATURED_ASKED'
  /** Banner or event of a member (Phase 11.9): enough of them already, not there, or Aangan has said yes or no meanwhile. */
  | 'ADS_FULL'
  | 'AD_GONE'
  | 'AD_DECIDED'
  | 'AGREEMENT_NOT_HIS'
  | 'AGREEMENT_OPEN'
  | 'LIST_ENTRY_GONE'
  /** A plot or farm land is not given on rent. */
  | 'LISTING_NOT_ON_RENT'
  | 'ENQUIRY_GONE'
  /** The own property. */
  | 'ENQUIRY_OWN'
  /** So many asked today already (V5-24). */
  | 'ENQUIRY_DAY_FULL'
  /** The other one did something with the visit meanwhile. */
  | 'VISIT_CHANGED'
  /** Not in the book of this broker (any more). */
  | 'CUSTOMER_GONE'
  /** Not a customer of this company, or not given to this one of Sales (Phase 6.5). */
  | 'LEAD_GONE'
  /** The same number is in the list of this project already. */
  | 'LEAD_THERE'
  | 'CUSTOMER_NO_PHONE'
  | 'CLAIMS_FULL'
  /** The number in the book is another one than the one that was registered (Phase 6.7). */
  | 'CLAIM_CHANGED'
  | 'NEED_EMPTY'
  | 'DEAL_GONE'
  /** Not in the diary of this broker (any more). */
  | 'DIARY_GONE'
  /** No room for more of this kind. */
  | 'DIARY_FULL'
  /** Not in the land bank of this developer (any more); no room for more (Phase 7.2). */
  | 'LAND_GONE'
  | 'MONEY_GONE'
  | 'MONEY_FULL'
  | 'LANDS_FULL'
  /** The papers of a project (Phase 7.6): not there, not for this member, or something was decided meanwhile. */
  | 'LOCKER_GONE'
  | 'LOCKER_CHANGED'
  | 'LOCKER_DAY_FULL'
  | 'PARTNER_GONE'
  | 'PARTNER_DAY_FULL'
  /** The commission does not fit this deal, or is missing where it is needed. */
  | 'DEAL_FEE_WRONG'
  | 'NEED_GONE'
  /** So many are open already (MOST_NEEDS). */
  | 'NEEDS_FULL'
  /** This member reported it before. */
  | 'REPORTED_ALREADY'
  /** So many reported today already. */
  | 'REPORT_DAY_FULL'
  /** Not there, or not of this member. */
  | 'AGREEMENT_GONE'
  /** The other one did something meanwhile, or its time is over: this can not be done now. */
  | 'AGREEMENT_CHANGED'
  /** The property has an open request or a broker already. */
  | 'AGREEMENT_OPEN'
  /** So many sent today already (V5-24). */
  | 'AGREEMENT_DAY_FULL'
  /** Super Admin has this kind of agreement off for new ones (V4-6; Phase 10.8). */
  | 'AGREEMENT_OFF'
  /** The terms were changed again and again: better talk, or start a new one. */
  | 'AGREEMENT_TOO_MANY'
  /** It is not in the Broker Network any more, or stands there with other terms now. */
  | 'NETWORK_CHANGED'
  /** In a demo a broker sees only a glimpse of the network. */
  | 'NETWORK_DEMO'
  /** The first five have it. */
  | 'NETWORK_FULL'
  /** The account of this broker is not open now. */
  | 'BROKER_GONE'
  | 'VENDOR_GONE'
  /** The shop of a vendor is not on the website now (Phase 8.1). */
  | 'SHOP_GONE'
  /** "Verified" is asked before everybody sees the shop, or without its address (Phase 8.4). */
  | 'SHOP_NOT_READY'
  /** Not in the rate list of this vendor (any more); no room for more (Phase 8.2). */
  | 'SERVICE_GONE'
  | 'SERVICES_FULL'
  | 'BUILDER_GONE'
  /** The link does not work (any more). */
  | 'HELP_GONE'
  /** So many links are open already. */
  | 'HELP_FULL'
  /** It is written for somebody: he gets it, not Aangan. */
  | 'LISTING_FOR_OWNER'
  /** A project that is not there, or of another company (Phase 6.2). */
  | 'PROJECT_GONE'
  /** A unit that is not there (any more), or was booked, sold or freed by somebody else meanwhile (Phase 6.3). */
  | 'UNIT_GONE'
  | 'UNIT_CHANGED'
  | 'UNIT_NAME_TAKEN'
  | 'UNITS_FULL'
  /** It is not a draft (any more). */
  | 'PROJECT_SENT'
  | 'PROJECT_NOT_COMPLETE'
  /** Decided or taken back meanwhile. */
  | 'PROJECT_CHANGED'
  /** Not for all brokers any more, or with other terms now; open already (Phase 6.7). */
  | 'OFFER_CHANGED'
  /** The company has no name or year yet: nothing of it is shown to anybody. */
  | 'COMPANY_FIRST'
  /** A salesperson does not do this. */
  | 'COMPANY_ROLE'
  /** The team of a company (Phase 6.4). Another email is needed; whether this one has an account is not said. */
  | 'TEAM_EMAIL'
  /** This email is in the team or invited already. */
  | 'TEAM_THERE'
  | 'TEAM_FULL'
  | 'TEAM_PLAN_FULL'
  /** So many invited today already. */
  | 'TEAM_DAY_FULL'
  /** The last email went out less than a minute ago. */
  | 'TEAM_SOON'
  /** Joined, taken out or taken back meanwhile. */
  | 'TEAM_CHANGED'
  /** Support (Phase 9.2): no such ticket of this member; so many today; it cannot be done now. */
  | 'TICKET_GONE'
  | 'TICKET_DAY_FULL'
  | 'TICKET_CHANGED'
  /** It came from a page nobody of Aangan sees: words only. */
  | 'TICKET_NO_PICTURE'
  | 'ACCOUNT_NOT_ACTIVE'
  /** The storage does not work now. */
  | 'FILES_OFF'
  /** "Undo" came too late. */
  | 'FILE_GONE'
  | 'FILES_FULL'
  | 'FILES_TOO_MANY'
  | 'FILE_TOO_BIG'
  | 'FILE_NOT_PHOTO'
  | 'FILE_NOT_VIDEO'
  | 'FILE_NOT_PDF'
  | 'VIDEO_TOO_LONG';
export const refuse = (code: ListingErrorCode, status: HttpStatus) => new HttpException({ statusCode: status, code }, status);

/** A closed, waiting or ended account sees no panel; its requests are refused here too. */
export function mayAdd(member: AuthMember): void {
  if (member.status !== 'ACTIVE' && member.status !== 'DEMO') throw refuse('ACCOUNT_NOT_ACTIVE', HttpStatus.FORBIDDEN);
}
/** What he agreed to before stays with him when his demo or plan is over: he reads it, says no to it, ends it and writes down its proof (V5-22; Phase 11.8). A new yes needs an open panel. */
export function mayKeep(member: AuthMember): void {
  if (member.status !== 'DEMO_EXPIRED') mayAdd(member);
}
