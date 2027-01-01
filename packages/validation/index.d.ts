export declare const LIMITS: Readonly<{
  email: number;
  emailLocal: number;
  otp: number;
  backupCode: number;
  phone: number;
  fullName: number;
  city: number;
  search: number;
  reason: number;
  suspendDays: number;
  demoDays: number;
  inviteCode: number;
  inviteUses: number;
  inviteNote: number;
  devices: number;
  roleName: number;
  listName: number;
  rera: number;
  note: number;
  policyHeading: number;
  policyPoint: number;
  policyPoints: number;
  policySide: number;
  policySections: number;
  address: number;
  nearby: number;
  survey: number;
  power: number;
  description: number;
  fileName: number;
  rupees: number;
  size: number;
  floors: number;
  parking: number;
  freeListings: number;
  videoMinutes: number;
  perDay: number;
  agreementWords: number;
  siteMessage: number;
  office: number;
  experience: number;
  company: number;
  companyAbout: number;
  bannerTitle: number;
  bannerLine: number;
  bannerSmall: number;
  bannerLink: number;
  /** So many banners at the most. */
  banners: number;
  /** The plans (Part 11): the name in one language, days, price in rupees, photos and every other number. */
  planName: number;
  planDays: number;
  planPrice: number;
  planPhotos: number;
  planNumber: number;
  eventTitle: number;
  eventAbout: number;
  eventPlace: number;
  upiId: number;
  upiName: number;
  gatewayKey: number;
  shop: number;
  serviceAbout: number;
  rate: number;
  ticketWords: number;
  ticketFiles: number;
  helpQuestion: number;
  helpAnswer: number;
  replyName: number;
  noticeWords: number;
  reviewWords: number;
  bannedWord: number;
  ownText: number;
  helpVideo: number;
  notices: number;
  paidBanners: number;
  adsAsked: number;
  project: number;
  diaryText: number;
}>;
/** Records on one page of a list (V5-35): the choices of a role; `null` = the public website (always 20). */
export declare const PAGE_SIZE: number;
export declare const PAGE_SIZES: readonly number[];
export declare function pageSizesFor(role: string | null): readonly number[];
export declare function pageSizeFor(role: string | null, chosen: unknown): number;
export declare function cleanEmail(value: unknown): string;
export declare function isEmail(value: unknown): boolean;
export declare function emailDomain(value: unknown): string;
export declare function normalizeEmail(value: unknown): string;
export declare function cleanPhoneInput(value: unknown): string;
export declare function isIndianMobile(value: unknown): boolean;
export declare function cleanOtpInput(value: unknown): string;
export declare function isOtp(value: unknown): boolean;
export declare function cleanBackupInput(value: unknown): string;
export declare function isBackupCode(value: unknown): boolean;
export declare function cleanText(value: unknown): string;
export declare function isFullName(value: unknown): boolean;
export declare function isCity(value: unknown): boolean;
export declare function isReason(value: unknown): boolean;
export declare function isSuspendDays(value: unknown): boolean;
export declare function isDemoDays(value: unknown): boolean;
export declare function isDeviceLimit(value: unknown): boolean;
export declare function isFreeListings(value: unknown): value is number;
export declare function isPerDay(value: unknown): value is number;
export type EnquiryState = 'NEW' | 'CONTACTED' | 'CLOSED';
export declare const ENQUIRY_STATES: readonly EnquiryState[];
/** in = somebody asked about my property; out = I asked. */
export type EnquirySide = 'in' | 'out';
export declare const ENQUIRY_SIDES: readonly EnquirySide[];
export declare const VISIT_HOURS: readonly number[];
export declare const VISIT_DAYS: number;
export declare function visitAt(day: string, hour: number): string;
export declare function isVisitTime(value: unknown, now?: number): boolean;
/** A reminder of a broker to call again: on the same hours, up to CALL_DAYS ahead (Phase 5.3). */
export declare const CALL_DAYS: number;
export declare function isCallTime(value: unknown, now?: number): boolean;
export type CustomerVisitState = 'PLANNED' | 'DONE' | 'OFF';
export declare const CUSTOMER_VISIT_STATES: readonly CustomerVisitState[];
/** The number of another person, written down: an Indian mobile number, or one of the test people. */
export declare function isContactPhone(value: unknown): boolean;
export declare function isRupees(value: unknown): value is number;
/** What a staff role may do (P1 RBAC, P7). */
export type StaffRight =
  | 'members.view' | 'members.phone' | 'members.login' | 'members.activate' | 'members.demo' | 'members.suspend' | 'members.view_as'
  | 'listings.approve' | 'listings.edit' | 'listings.status' | 'listings.check'
  | 'verify.rera' | 'verify.vendor' | 'verify.documents'
  | 'tickets.work' | 'tickets.lead' | 'complaints.work' | 'outreach.work'
  | 'content.help' | 'content.site' | 'finance.view' | 'reports.view';
export declare const STAFF_RIGHTS: readonly StaffRight[];
export type StaffScope = 'OWN' | 'COMPANY' | 'ALL';
export declare const STAFF_SCOPES: readonly StaffScope[];
export declare function isRoleName(value: unknown): boolean;
export type ListKind = 'PROPERTY' | 'VENDOR' | 'CITY' | 'AREA';
export declare const LIST_KINDS: readonly ListKind[];
export declare function isEntryName(value: unknown): boolean;
export declare function isSiteMessage(value: unknown): boolean;
export declare function isNote(value: unknown): boolean;
export declare const CALENDAR_YEARS: readonly [number, number];
export declare function isDay(value: unknown): value is string;
export declare const RERA_ROLES: readonly ['BUILDER', 'DEVELOPER'];
export declare function cleanRera(value: unknown): string;
export declare function isRera(value: unknown): boolean;
export declare const PHONE_CHANGE_DAYS: number;
export declare function isInviteUses(value: unknown): boolean;
export declare function cleanInviteInput(value: unknown): string;
export declare const INVITE_LETTERS: string;
export declare function isInviteCode(value: unknown): boolean;
export type RegisterRole = 'customer' | 'broker' | 'builder' | 'developer' | 'vendor';
export declare const REGISTER_ROLES: readonly RegisterRole[];
export declare function isRegisterRole(value: unknown): value is RegisterRole;
export type CustomerKind = 'BUYER' | 'SELLER' | 'RENT' | 'FARMER' | 'INDUSTRY';
export declare const CUSTOMER_KINDS: readonly CustomerKind[];
export type CustomerMode = 'BUY' | 'SELL' | 'RENT';
export declare const CUSTOMER_MODES: readonly CustomerMode[];
export type PolicyDoc = 'terms' | 'privacy';
export type PolicyLocale = 'en' | 'hi' | 'gu';
/** One language of a section. */
export type PolicySide = { heading: string; points: string[] };
export type PolicySection = Record<PolicyLocale, PolicySide>;
export type PolicyTexts = Record<PolicyDoc, PolicySection[]>;
export declare const POLICY_DOCS: readonly PolicyDoc[];
export declare const POLICY_LOCALES: readonly PolicyLocale[];
export declare function policyPoints(text: unknown): string[];
export declare function policyTooLong(side: PolicySide): 'heading' | 'points' | null;
export declare function policySideReady(side: PolicySide): boolean;
export declare function policySideEmpty(side: PolicySide): boolean;
export declare function isPolicyEnglish(side: unknown): side is PolicySide;
export declare function isPolicySection(section: unknown): section is PolicySection;
export declare function policyReady(texts: PolicyTexts): boolean;
export declare function samePolicySection(a: PolicySection, b: PolicySection): boolean;
export declare function samePolicy(a: PolicyTexts, b: PolicyTexts): boolean;
export type PropertyForm = 'FLAT' | 'HOME' | 'SHOP' | 'LAND' | 'FARM' | 'FACTORY' | 'ESTATE' | 'OTHER';
export declare const PROPERTY_FORMS: readonly PropertyForm[];
export type ListingPurpose = 'SELL' | 'RENT';
export declare const LISTING_PURPOSES: readonly ListingPurpose[];
/** The kind of property, and whether it is sold or given on rent: what is asked depends on both. */
export interface ListingKind {
  form: PropertyForm | null;
  purpose: ListingPurpose;
  /** Put in by a broker: he is asked whose it is. */
  byBroker?: boolean;
  whose?: Whose | null;
}
export type Whose = 'OWNER' | 'MINE';
export declare const WHOSE: readonly Whose[];
export declare function purposeFits(purpose: ListingPurpose, form: PropertyForm): boolean;
export type SetupKind = 'INTERIOR' | 'FURNITURE' | 'ELECTRIC' | 'PAINT';
export declare const SETUP_KINDS: readonly SetupKind[];
export declare const LAND_FORMS: readonly PropertyForm[];
/** What this role may buy and sell: a developer only land (Phase 7.8), everybody else each kind. */
export declare function tradesIn(role: string, purpose: string, form: string | null | undefined): boolean;
export type AreaUnit = 'SQFT' | 'SQYD' | 'SQM' | 'VIGHA' | 'GUNTHA' | 'ACRE';
export declare const AREA_UNITS: readonly AreaUnit[];
export declare function unitsOf(form: PropertyForm | null): readonly AreaUnit[];
export declare function firstUnit(form: PropertyForm): AreaUnit | null;
export type Facing = 'EAST' | 'WEST' | 'NORTH' | 'SOUTH' | 'NORTH_EAST' | 'NORTH_WEST' | 'SOUTH_EAST' | 'SOUTH_WEST';
export declare const FACINGS: readonly Facing[];
export type Possession = 'READY' | 'BUILDING';
export declare const POSSESSIONS: readonly Possession[];
export type Ownership = 'FREEHOLD' | 'LEASEHOLD' | 'SOCIETY';
export declare const OWNERSHIPS: readonly Ownership[];
export type Amenity = 'WATER' | 'POWER_BACKUP' | 'SECURITY' | 'CCTV' | 'GARDEN' | 'PLAY_AREA' | 'GYM' | 'POOL' | 'CLUB' | 'GAS';
export declare const AMENITIES: readonly Amenity[];
export declare const MOST_BHK: number;
export type Tenant = 'FAMILY' | 'BACHELOR' | 'COMPANY';
export declare const TENANTS: readonly Tenant[];
export type Furnishing = 'FURNISHED' | 'SEMI' | 'UNFURNISHED';
export declare const FURNISHINGS: readonly Furnishing[];
export type Water = 'BOREWELL' | 'WELL' | 'CANAL' | 'RAIN' | 'PIPELINE' | 'TANKER';
export declare function waterOf(form: PropertyForm | null): readonly Water[];
export type Zone = 'NA' | 'GIDC' | 'INDUSTRIAL';
export declare const ZONES: readonly Zone[];
export interface Pin {
  lat: number;
  lng: number;
}
/** In India. */
export declare const isPin: (value: unknown) => boolean;
/** Everything the owner writes about a property; null = not answered. */
export interface ListingFields {
  typeId: string | null;
  cityId: string | null;
  areaId: string | null;
  areaText: string | null;
  /** Six digits; only the search uses it. */
  pincode: string | null;
  address: string | null;
  /** Where it is on the map. */
  pin: Pin | null;
  size: number | null;
  unit: AreaUnit | null;
  /** Rupees; on rent: a month. */
  price: number | null;
  /** Only on rent; 0 = none. */
  deposit: number | null;
  bhk: number | null;
  floor: number | null;
  floors: number | null;
  lift: boolean | null;
  parking: number | null;
  maintenance: number | null;
  carpet: number | null;
  builtUp: number | null;
  superBuiltUp: number | null;
  facing: Facing | null;
  vastu: boolean | null;
  possession: Possession | null;
  ownership: Ownership | null;
  gated: boolean | null;
  amenities: Amenity[];
  school: string | null;
  hospital: string | null;
  description: string | null;
  tenants: Tenant[];
  furnishing: Furnishing | null;
  /** Survey number of farm land: only the owner and Aangan see it, like the address. */
  survey: string | null;
  water: Water[];
  /** A road goes up to the farm. */
  road: boolean | null;
  /** A truck comes to the gate. */
  truck: boolean | null;
  /** Electricity load in HP. */
  power: number | null;
  zone: Zone | null;
  /** Only of a broker, and only he sees these three: whose property it is, name and number (10 digits) of the owner. */
  whose: Whose | null;
  ownerName: string | null;
  ownerPhone: string | null;
}
export type ListingField = keyof ListingFields;
export declare const LISTING_FIELDS: readonly ListingField[];
export declare function listingAnswerOk(field: ListingField, value: unknown): boolean;
export type ListingStep = 'type' | 'owner' | 'place' | 'price' | 'details' | 'media' | 'words';
export type FileKind = 'PHOTO' | 'VIDEO' | 'PDF';
export declare const FILE_KINDS: readonly FileKind[];
export declare const FILE_RULES: Readonly<Record<FileKind, Readonly<{ most: number; bytes: number }>>>;
export declare function isVideoMinutes(value: unknown): value is number;
export declare function videoFits(seconds: number, minutes: number): boolean;
export declare const LISTING_LISTS: readonly ListingField[];
export declare function listingAsks(listing: ListingKind, step: ListingStep): { need: ListingField[]; more: ListingField[] };
export declare function listingFacts(listing: ListingKind): ListingField[];
export type SearchSort = 'NEW' | 'CHEAP' | 'DEAR' | 'NEAR';
export declare const SEARCH_SORTS: readonly SearchSort[];
/** "Near me": at most so many km away. */
export declare const NEAR_KM: readonly number[];
export declare const SEARCH_BHK: readonly number[];
export type SearchMore = 'bhk' | 'tenants' | 'furnishing' | 'possession' | 'zone' | 'road';
export declare function searchMore(listing: ListingKind): SearchMore[];
export declare function listingNotAsked(listing: ListingKind): ListingField[];
export declare function listingSteps(listing: ListingKind): ListingStep[];
export declare function listingMissing(listing: Partial<ListingFields> & ListingKind, step?: ListingStep): ListingField[];
export declare function floorsFit(listing: Pick<ListingFields, 'floor' | 'floors'>): boolean;
export declare function cleanNumberInput(value: unknown, decimals?: boolean): string;
export declare function hasContact(value: unknown): boolean;
export declare function latinDigits(value: unknown): string;
export declare const BANNED_WORDS: readonly string[];
export declare const MOST_BANNED_WORDS: 300;
export declare function cleanBannedWord(value: unknown): string;
export declare function isBannedWord(value: unknown): value is string;
export declare function bannedWordIn(value: string, words: readonly string[]): string | null;
export declare const PINCODE: RegExp;
export declare function pincodeIn(value: unknown): string;
export declare function cleanPincodeInput(value: unknown): string;
export type FeeKind = 'PERCENT' | 'AMOUNT';
export type BannerKind = 'BUILDER' | 'DEVELOPER' | 'BROKER' | 'VENDOR' | 'OWNER' | 'AANGAN';
export declare const BANNER_KINDS: readonly BannerKind[];
export type EventKind = 'OFFER' | 'EXPO' | 'SEMINAR';
export declare const EVENT_KINDS: readonly EventKind[];

/** What Super Admin takes out as a file, one at a time (P1 "Data export"; Phase 10.14). */
export type DownloadKind = 'members' | 'listings' | 'projects' | 'leads' | 'agreements' | 'tickets' | 'complaints' | 'changes';
export declare const DOWNLOAD_KINDS: readonly DownloadKind[];
export declare const FEATURED_DAYS: readonly number[];
export declare function isEventTime(startsAt: string, endsAt: string): boolean;
export declare function isBannerText(value: unknown, most: number): boolean;
export declare function isBannerLink(value: unknown): boolean;
export declare function isCompany(value: unknown): boolean;
export declare function isSinceYear(value: unknown, now?: Date): boolean;
export declare function isCompanyAbout(value: unknown): boolean;
export declare const PROJECT_KINDS: readonly ['PLOT', 'FLAT', 'BUNGALOW', 'SHOP', 'OFFICE'];
export type ProjectKind = (typeof PROJECT_KINDS)[number];
export type ProjectType = 'TOWNSHIP' | 'PLOTTING' | 'RESIDENTIAL' | 'COMMERCIAL';
export declare const PROJECT_TYPES: readonly ProjectType[];
/** What there can be in a project of this type; null = the project of a builder. */
export declare const projectKinds: (type: ProjectType | null) => readonly ProjectKind[];
export declare const PROJECT_STAGES: readonly ['SOON', 'BUILDING', 'READY'];
export type ProjectStage = (typeof PROJECT_STAGES)[number];
export declare const PROJECT_STEPS: readonly ['base', 'place', 'words', 'media', 'check'];
export type ProjectStep = (typeof PROJECT_STEPS)[number];
export type ProjectFileKind = 'PHOTO' | 'PLAN' | 'MASTER' | 'DESIGN' | 'VIDEO' | 'BROCHURE';
export declare const PROJECT_FILES: Readonly<Record<ProjectFileKind, { as: FileKind; most: number }>>;
export declare const PROJECT_FILE_KINDS: readonly ProjectFileKind[];
export declare function isReadyBy(value: unknown, now?: Date): boolean;
/** The answers about a project; null = not answered. */
export interface ProjectFields {
  name: string | null;
  /** What a developer develops; null = the project of a builder. */
  type: ProjectType | null;
  kinds: ProjectKind[];
  stage: ProjectStage | null;
  /** "2027-06". */
  readyBy: string | null;
  cityId: string | null;
  areaId: string | null;
  areaText: string | null;
  address: string | null;
  pin: Pin | null;
  /** The RERA number of this project. */
  rera: string | null;
  amenities: Amenity[];
  about: string | null;
}
export type ProjectField = keyof ProjectFields;
export declare const PROJECT_FIELDS: readonly ProjectField[];
export declare function projectAnswerOk(field: ProjectField, value: unknown): boolean;
export declare function projectMissing(project: Partial<ProjectFields>, step?: ProjectStep): ProjectField[];
export declare const RATE_UNITS: readonly ['JOB', 'PIECE', 'SQFT', 'RFT', 'DAY', 'HOUR', 'VISIT', 'MONTH', 'KG', 'LITRE'];
export type RateUnit = (typeof RATE_UNITS)[number];
export declare const MOST_SERVICES: number;
export declare function isServiceAbout(value: unknown): boolean;
export declare function isRate(value: unknown): boolean;
export type ShopFileKind = 'PHOTO' | 'VIDEO';
export declare const SHOP_FILES: Readonly<Record<ShopFileKind, { as: FileKind; most: number }>>;
export declare const SHOP_FILE_KINDS: readonly ShopFileKind[];
export declare function isShop(value: unknown): boolean;
export declare const MOST_SHOP_CATEGORIES: number;
export declare const MOST_SHOP_AREAS: number;
export declare const SHOP_HOUR_STEP: number;
export declare function areShopHours(opensAt: unknown, closesAt: unknown): boolean;
export declare function areClosedDays(value: unknown): boolean;
export declare function isOffice(value: unknown): boolean;
export declare function isOfficeAddress(value: unknown): boolean;
export declare function isExperience(value: unknown): boolean;
export declare const MOST_BROKER_AREAS: number;
export declare const FEE_KINDS: readonly FeeKind[];
export declare const AGREEMENT_DAYS: readonly number[];
export type AgreementKindName = 'OWNER_BROKER' | 'FOR_OWNER' | 'BROKER_BROKER' | 'NETWORK' | 'NEED' | 'PROJECT' | 'WORK';
export declare const AGREEMENT_KINDS: readonly AgreementKindName[];
export declare const ANSWER_DAYS_MOST: number;
export declare function isAnswerDays(value: unknown): value is number;
export declare const AANGAN_LINE_LENGTH: readonly [number, number];
export declare function isAanganLine(value: unknown): value is string;
export type NetworkAccess = 'OPEN' | 'ASK' | 'FIVE';
export declare const NETWORK_ACCESS: readonly NetworkAccess[];
export declare const NETWORK_MOST: number;
export declare const NETWORK_GLIMPSE: number;
export declare function isFee(kind: FeeKind | null | undefined, value: unknown, purpose?: ListingPurpose): boolean;
export declare function isSplit(kind: FeeKind | null | undefined, value: unknown): boolean;
export declare function isAgreementWords(value: unknown): boolean;
export type ContactKind = 'CLIENT' | 'OWNER' | 'BROKER' | 'OTHER';
export declare const CONTACT_KINDS: readonly ContactKind[];
export declare function isContactName(value: unknown): boolean;
export declare function cleanLines(value: unknown): string;
export declare function isDiaryText(value: unknown): boolean;
export declare const DIARY: Readonly<{ contacts: number; properties: number; photos: number; files: number; import: number }>;
export type DealKind = 'BUY' | 'SELL' | 'RENT';
export type OpenStage = 'TALK' | 'SHOWN' | 'PRICE' | 'TOKEN' | 'PAPERS';
export type DealStage = OpenStage | 'DONE' | 'LOST';
export type DealFeeKind = 'PERCENT' | 'MONTHS' | 'AMOUNT';
export declare const DEAL_KINDS: readonly DealKind[];
export declare const OPEN_STAGES: readonly OpenStage[];
export declare const DEAL_STAGES: readonly DealStage[];
export declare const DEAL_FEE_KINDS: readonly DealFeeKind[];
export declare function dealFeesOf(kind: DealKind): readonly DealFeeKind[];
export declare function isDealFee(feeKind: DealFeeKind | null | undefined, fee: unknown, kind: DealKind): boolean;
export declare function isPaidDay(value: unknown, now?: number): boolean;
export declare function feeOf(feeKind: DealFeeKind, fee: number, amount: number | null | undefined): number | null;
export declare const MOST_NEEDS: number;
export declare function isNeedNote(value: unknown): boolean;
export type ReportReason = 'SOLD' | 'FAKE' | 'WRONG' | 'OTHER';
export declare const REPORT_REASONS: readonly ReportReason[];
export declare const REFUSALS: readonly Readonly<Record<'en' | 'hi' | 'gu', string>>[];
export declare function refusalIn(text: string, locale: 'en' | 'hi' | 'gu'): string;
export type RatingPoint = 'QUICK' | 'POLITE' | 'AS_SAID' | 'SLOW' | 'RUDE' | 'NOT_AS_SAID' | ShopRatingPoint;
export type ShopRatingPoint = 'GOOD_WORK' | 'ON_TIME' | 'FAIR_PRICE' | 'POLITE' | 'BAD_WORK' | 'LATE' | 'PRICE_UP' | 'RUDE';
export declare function isReviewText(value: unknown): value is string;
export type ReviewState = 'WAITING' | 'SHOWN' | 'REFUSED';
export declare const REVIEW_STATES: readonly ReviewState[];
export declare const FEWEST_RATINGS: number;
export declare function ratingPoints(stars: number, shop?: boolean): readonly RatingPoint[];

/** The units of a project (Phase 6.3). */
export declare const TEAM_ROLES: readonly ['MANAGER', 'SALES'];
export type TeamRole = (typeof TEAM_ROLES)[number];
export declare const TEAM: { readonly most: number; readonly day: number; readonly inviteDays: number };
export declare const UNIT_STATES: readonly ['AVAILABLE', 'BOOKED', 'SOLD'];
export type UnitState = (typeof UNIT_STATES)[number];
export declare const UNITS: Readonly<{ once: number; project: number; steps: number; name: number; step: number }>;
export declare const unitHasBhk: (kind: ProjectKind) => boolean;
export interface UnitFields {
  kind: ProjectKind;
  /** "A-101". */
  name: string;
  bhk: number | null;
  /** In sq ft. */
  area: number | null;
  price: number | null;
}
export declare const unitAnswerOk: (field: keyof UnitFields, value: unknown) => boolean;
export interface PaymentStep {
  what: string;
  percent: number;
}
export declare function isPaymentPlan(value: unknown): value is PaymentStep[];
export declare const LAND: Readonly<{ lands: number; name: number; surveys: number; no: number }>;
export type LandPaper = 'NA' | 'TP' | 'PERMIT' | 'RERA';
export declare const LAND_PAPERS: readonly LandPaper[];
export type LandPaperState = 'APPLIED' | 'DONE' | 'REFUSED';
export declare const LAND_PAPER_STATES: readonly LandPaperState[];
export interface PaperLine {
  /** null = not yet. */
  state: LandPaperState | null;
  no: string | null;
  /** "2026-04-15" */
  on: string | null;
}
/** What a developer writes about one land. */
export interface LandFields {
  name: string;
  place: string;
  address: string | null;
  surveys: string | null;
  size: number | null;
  unit: AreaUnit | null;
  pin: Pin | null;
  note: string | null;
  papers: Record<LandPaper, PaperLine>;
}
export declare function isPaperDay(value: unknown, now?: number): value is string;
export declare function isLandPaper(paper: LandPaper, value: unknown): boolean;
export declare function landAnswerOk(field: keyof LandFields, value: unknown): boolean;
export declare function landSizeFits(land: Pick<LandFields, 'size' | 'unit'>): boolean;

// How far a developer's project is (Phase 7.5).
export type ProjectWork = 'LEVEL' | 'ROADS' | 'DRAINS' | 'WATER' | 'POWER' | 'WALL' | 'BASE' | 'FRAME' | 'BRICKS' | 'FINISH' | 'GARDEN';
export type WorkState = 'TODO' | 'NOW' | 'DONE';
export type ProjectWorks = Partial<Record<ProjectWork, WorkState>>;
export declare const PROJECT_WORKS: readonly ProjectWork[];
export declare const WORK_STATES: readonly WorkState[];
export declare function projectWorks(type: ProjectType | null, kinds: readonly ProjectKind[]): ProjectWork[];
export declare function isProjectWorks(value: unknown): value is ProjectWorks;
export declare function isPercent(value: unknown): value is number;

// The money of a project (Phase 7.5).
export type MoneyWay = 'OUT' | 'IN';
export type MoneyFor = 'LAND' | 'PAPERS' | 'WORK' | 'MATERIAL' | 'LABOUR' | 'ADS' | 'BUYERS' | 'OWN' | 'PARTNER' | 'LOAN' | 'OTHER';
export interface MoneyFields {
  way: MoneyWay;
  what: MoneyFor;
  /** Whole rupees. */
  amount: number;
  /** "2026-12-27" */
  day: string;
  note: string | null;
}
export declare const PROJECT_MONEY: Readonly<{ entries: number; most: number }>;
export declare const MONEY_WAYS: readonly MoneyWay[];
export declare const MONEY_FOR: Readonly<Record<MoneyWay, readonly MoneyFor[]>>;
export declare function isMoneyAmount(value: unknown): value is number;
export declare function moneyAnswerOk(field: keyof MoneyFields, value: unknown): boolean;
export declare function moneyFits(entry: Pick<MoneyFields, 'way' | 'what'>): boolean;

// Document locker of a project (Phase 7.6).
export type LockerPaper = 'LAND712' | 'NA' | 'TP';
export declare const LOCKER_PAPERS: readonly LockerPaper[];
export declare const LOCKER: Readonly<{ most: number; days: number; minutes: number; asks: number }>;

/** Investors and land owners ask a developer (P3 Investor; Phase 7.7). */
export type PartnerKind = 'INVEST' | 'LAND';
export const PARTNER_KINDS: readonly PartnerKind[];
export const PARTNER: { readonly words: number; readonly asks: number };
/** Who wants to invest: own words and an amount, if wanted. */
export interface InvestAsk {
  words: string | null;
  amount: number | null;
}
/** Who has land and looks for a partner: where, how big (a size says of what), own words. */
export interface LandAsk {
  words: string | null;
  place: string;
  size: number | null;
  unit: AreaUnit | null;
}
export function partnerAnswerOk(field: keyof InvestAsk | keyof LandAsk, value: unknown): boolean;

export type TicketPriority = 'URGENT' | 'NORMAL';
export type TicketCategory = 'LOGIN' | 'LISTING' | 'PAYMENT' | 'DEMO' | 'FAKE' | 'MEMBER' | 'OTHER' | 'WARNING';
export type PersonComplaint = 'SPAM' | 'BEHAVIOUR' | 'RATING';
export type ComplaintKind = 'LISTING' | PersonComplaint;
export type ComplaintEnd = 'WARNED' | 'HIDDEN' | 'SUSPENDED' | 'RATING_OUT' | 'DONE' | 'NOTHING';
export type FollowList = 'TODAY' | 'ENDING' | 'OVER' | 'WAITING' | 'NEW';
export type TicketState = 'NEW' | 'OPEN' | 'WAITING' | 'SOLVED' | 'CLOSED';
export type TicketFileKind = 'PHOTO' | 'PDF';
export type HelpTopic = 'FIND' | 'SELL' | 'PEOPLE' | 'PROJECT' | 'PRIVATE' | 'SHOP' | 'ACCOUNT' | 'MONEY';
export declare const SUPPORT: Readonly<{ opens: number; closes: number; days: readonly number[]; answer: Readonly<Record<TicketPriority, number>>; closeDays: number }>;
export interface SupportTime {
  opens: number;
  closes: number;
  /** 0 = Sunday. */
  days: readonly number[];
}
export interface SupportAnswer {
  urgent: number;
  normal: number;
  closeDays: number;
}
export declare function isSupportTime(value: unknown): value is SupportTime;
export declare function isSupportAnswer(value: unknown): value is SupportAnswer;
export declare const TICKET_ALWAYS: readonly TicketCategory[];
export declare const MOST_STAFF_DAYS: 30;
export declare function isLateHours(value: unknown): value is number;
export declare const STAFF_DAYS: 7;
export declare function isStaffDays(value: unknown): value is number;
export declare const TICKET_CATEGORIES: readonly Exclude<TicketCategory, 'WARNING'>[];
export declare const PERSON_COMPLAINTS: readonly PersonComplaint[];
export declare const COMPLAINT_KINDS: readonly ComplaintKind[];
export declare const COMPLAINT_ENDS: readonly ComplaintEnd[];
export declare const FOLLOW_LISTS: readonly FollowList[];
export declare const TICKET_STATES: readonly TicketState[];
export declare const TICKET_PRIORITIES: readonly TicketPriority[];
export declare const TICKET_FILE_KINDS: readonly TicketFileKind[];
export declare const HELP_TOPICS: readonly HelpTopic[];
/** One text of the help, a ready reply or a notice, in one language. */
export function isHelpText(value: unknown, most: number): boolean;
/** Only a real address of YouTube. */
export function isHelpVideo(value: unknown): boolean;
export const NOTICE_HOURS: readonly [2, 6, 24, 72, 168];
export type NoticeHours = (typeof NOTICE_HOURS)[number];
export const REPORT_DAYS: readonly [7, 30, 90];
export type ReportDays = (typeof REPORT_DAYS)[number];
export declare function isTicketText(value: unknown): boolean;
export declare function supportOpen(at?: Date, time?: SupportTime): boolean;
export declare function supportDue(from: Date, hours: number, time?: SupportTime): Date;
/** Milliseconds of support time between two moments: nights and days off do not count. */
export declare function supportTime(from: Date, to: Date, time?: SupportTime): number;
export declare function isPrivatePage(path: string): boolean;
export declare function pageForSupport(path: unknown): string | null;

/** Support about one member (Phase 9.5). */
export type TalkResult = 'TALKED' | 'LATER' | 'INTERESTED' | 'NO';
export declare const TALK_RESULTS: readonly TalkResult[];
export declare const AGAIN_DAYS: readonly number[];
export declare function isTalkText(value: unknown): boolean;

export declare const NEWS_ALWAYS: readonly ['ACCOUNT', 'AGREEMENT'];
export declare const NEWS_CHOICES: readonly ['LISTING', 'ENQUIRY', 'REMINDER', 'SUPPORT', 'WORK'];
export type NewsChoice = (typeof NEWS_CHOICES)[number];
export type NewsGroup = (typeof NEWS_ALWAYS)[number] | NewsChoice;
export declare function newsGroupsFor(role: string): NewsGroup[];

/** Master Control (Phase 10.5). */
export type FeatureRole = 'CUSTOMER' | 'BROKER' | 'BUILDER' | 'DEVELOPER' | 'VENDOR';
export type FeatureKey = 'panel' | 'vendors' | 'brokers' | 'money' | 'locker' | 'projects' | 'find' | 'listings' | 'enquiries' | 'customers' | 'deals' | 'diary' | 'network' | 'requirements' | 'homeSetup' | 'loan' | 'papers' | 'friends' | 'team' | 'land' | 'services' | 'oldWork' | 'ratings' | 'profile' | 'reports';
export type SiteFeatureKey = 'siteMap' | 'siteDirectory' | 'siteProjects' | 'siteHomeSetup' | 'siteEvents';
export type FeatureLook = 'HIDDEN' | 'SOON' | 'LOCK';
export type FeaturePlan = 'DEMO' | 'ACTIVE';
export declare const FEATURES: Readonly<Record<FeatureKey, { roles: readonly FeatureRole[]; pages: readonly string[] }>>;
export declare const SITE_FEATURES: Readonly<Record<SiteFeatureKey, { pages: readonly string[] }>>;
export declare const FEATURE_LOOKS: readonly FeatureLook[];
export declare const FEATURE_PLANS: readonly FeaturePlan[];
export declare function isFeature(key: string): key is FeatureKey | SiteFeatureKey;
export declare function featureOfPage(path: string): FeatureKey | null;
export declare function featureOfPage(path: string, all: typeof SITE_FEATURES): SiteFeatureKey | null;

/** The plans (Part 11): every role has its own three. */
export declare const PLAN_ROLES: readonly FeatureRole[];
export declare const PLAN_FEATURES: Readonly<Record<FeatureRole, readonly FeatureKey[]>>;
export declare const PLAN_TIERS: readonly ['BASIC', 'NORMAL', 'PREMIUM'];
export type PlanTier = (typeof PLAN_TIERS)[number];
export type PlanNumber = 'properties' | 'projects' | 'team' | 'leads' | 'photos' | 'videoMinutes';
/** null = no limit. */
export type PlanLimits = Partial<Record<PlanNumber, number | null>>;
export interface PlanTerms {
  name: Record<'en' | 'hi' | 'gu', string>;
  /** Whole rupees for all its days. */
  price: number;
  days: number;
  limits: PlanLimits;
  /** Which of PLAN_FEATURES are in it. */
  features: FeatureKey[];
}
export type PlanField = 'name' | 'price' | 'days' | 'features' | PlanNumber;
export declare const PLAN_NUMBERS: Readonly<Record<FeatureRole, readonly PlanNumber[]>>;
export declare function isFreePlan(role: string, tier: string): boolean;
export declare function isPlanNumber(role: string, tier: string, name: PlanNumber, value: unknown): boolean;
/** Empty = the plan is right. */
export declare function planProblems(role: FeatureRole, tier: PlanTier, plan: unknown): PlanField[];

/** Places that members pay for (Phase 11.9). */
export declare const PAID_PLACES: readonly ['PROPERTY', 'PROJECT', 'SHOP', 'BROKER', 'BANNER', 'EVENT'];
export type PaidPlace = (typeof PAID_PLACES)[number];
export declare const PLACE_ROLES: Readonly<Record<PaidPlace, readonly FeatureRole[]>>;
/** `days` null = until the event is over. */
export interface PlaceTerms {
  price: number;
  days: number | null;
}
export declare function placeKind(what: PaidPlace): 'FEATURED' | 'BANNER' | 'EVENT';
export declare function placeHasDays(what: PaidPlace): boolean;
/** Empty = the place is right. */
export declare function placeProblems(what: PaidPlace, place: unknown): ('price' | 'days')[];

/** How money comes to Aangan (V5-17/18; Phase 11.3). */
export declare const PAYMENT_PROVIDERS: readonly ['UPI', 'RAZORPAY', 'CASHFREE'];
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];
export declare const PAYMENT_GATEWAYS: readonly ['RAZORPAY', 'CASHFREE'];
export type PaymentGateway = (typeof PAYMENT_GATEWAYS)[number];
export declare const PAYMENT_MODES: readonly ['TEST', 'LIVE'];
export type PaymentMode = (typeof PAYMENT_MODES)[number];
export interface UpiId {
  id: string;
  /** What the member sees in the UPI app. */
  name: string;
}
export declare const SAMPLE_UPI: Readonly<UpiId>;
export declare function isUpiId(value: unknown): value is string;
export declare function isUpiName(value: unknown): value is string;
export declare function isSampleUpi(id: string): boolean;
export declare function isUtr(value: unknown): value is string;
export declare function upiLink(order: UpiId & { paise: number; note: string }): string;
export interface GatewayKeys {
  id: string;
  secret: string;
  /** Razorpay only. */
  webhook?: string;
}
/** Empty = the keys can be right. */
export declare function gatewayKeyProblems(provider: PaymentGateway, mode: PaymentMode, keys: unknown): (keyof GatewayKeys)[];

/** Words of Aangan that Super Admin may write in another way (Phase 10.11). */
export declare const TEXT_AREAS: readonly ['APP', 'NEWS', 'EMAIL'];
export type TextArea = (typeof TEXT_AREAS)[number];
export declare const TEXT_LANGUAGES: readonly ['en', 'hi', 'gu'];
export type TextLanguage = (typeof TEXT_LANGUAGES)[number];
export declare function isTextKey(value: unknown): value is string;
export declare function textHoles(text: string): string[];
export declare function longestText(was: string): number;
export type TextProblem = 'EMPTY' | 'HOLES' | 'LINES' | 'LONG';
export declare function textProblem(was: string, next: unknown): TextProblem | null;
export declare const HOME_NEWEST: readonly [0, 3, 6, 9, 12];

export type Social = 'facebook' | 'instagram' | 'youtube' | 'x' | 'linkedin';
export type BrandPicture = 'logo' | 'logoDark' | 'icon' | 'favicon';
export type InThree = Record<'en' | 'hi' | 'gu', string>;
/** What Super Admin published (Phase 10.12); null = as Aangan came. */
export interface Brand {
  name: InThree | null;
  tagline: InThree | null;
  /** Ids of pictures in the storage. */
  logo: string | null;
  logoDark: string | null;
  icon: string | null;
  favicon: string | null;
  color: string | null;
  footer: InThree | null;
  email: string | null;
  social: Record<Social, string | null>;
  title: InThree | null;
  about: InThree | null;
}
export declare const SOCIALS: readonly Social[];
export declare const BRAND_PICTURES: readonly BrandPicture[];
export declare const BRAND_LENGTH: { readonly name: number; readonly tagline: number; readonly footer: number; readonly title: number; readonly about: number; readonly link: number };
export declare const BRAND_COLOR: string;
export declare const OWN_TOKENS: Readonly<Record<'fill' | 'light' | 'dark', Record<string, string>>>;
export declare function isBrandName(value: unknown): boolean;
export declare function isBrandText(value: unknown, most: number): boolean;
export declare function isSocialLink(kind: Social, value: unknown): boolean;
export declare function withBrandName(text: string, name: InThree | null): string;
export declare function renamed<T>(words: T, name: InThree | null): T;
export declare function colorProblem(value: unknown): 'NOT_COLOR' | 'LIGHT' | null;
export declare function contrast(one: string, other: string): number;
export declare function brandColors(color: string): Record<'light' | 'dark', Record<string, string>>;
export declare function brandProblem(brand: Brand): string | null;
