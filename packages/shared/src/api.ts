import type { CompetitionStatus } from './competition.ts';
import type { Discipline } from './discipline.ts';
import type { AgeCategory } from './ffta-category.ts';
import type { MandateDeparture, MandatePrice, Rhythm } from './mandate.ts';
import type { BowType, Distance, PaymentMethod, PaymentStatus, RegistrationStatus, Sex } from './registration.ts';

/** Bun route patterns; the client fills the `:params` with `apiPath`. */
export const API_ROUTES = {
  health: '/api/health',
  competitions: '/api/competitions',
  session: '/api/session',
  competitionRegistrations: '/api/competitions/:competitionId/registrations',
  myRegistrations: '/api/me/registrations',
  myRegistration: '/api/me/registrations/:registrationId',
  /**
   * PUT adds or changes the password (an admin's too: it is the same), DELETE removes it (never an admin's).
   */
  myPassword: '/api/me/password',
  /** GET: the signed-in admin, or why the panel is closed (`not_signed_in`, `not_admin`, `password_required`). */
  adminSession: '/api/admin/session',
  adminCompetitions: '/api/admin/competitions',
  /** Every upcoming competition, hidden ones included, with what is wrong with each. */
  adminCompetitionOverview: '/api/admin/competition-overview',
  adminCompetitionRegistrations: '/api/admin/competitions/:competitionId/registrations',
  adminCompetitionExport: '/api/admin/competitions/:competitionId/export',
  /** GET: the FFTA values, the admin's edits and the FFTA details. PUT: replaces every edit. */
  adminCompetitionOverrides: '/api/admin/competitions/:competitionId/overrides',
  adminRegistration: '/api/admin/registrations/:registrationId',
  /** PUT `ChangeDepartureRequest`: moves the départ to another one of the competition. */
  adminRegistrationDeparture: '/api/admin/registrations/:registrationId/departure',
  /** PUT: the club paid the organizer for the archer's paid départs; DELETE: not paid after all. */
  adminOrganizerPayment: '/api/admin/payment-references/:paymentReference/organizer-payment',
  /** GET: what each archer still owes the club, every competition together. */
  adminAmountsDue: '/api/admin/amounts-due',
  adminMemberImport: '/api/admin/members/import',
  adminMembers: '/api/admin/members',
  adminMember: '/api/admin/members/:licenceNumber',
  adminMemberAdminRights: '/api/admin/members/:licenceNumber/admin',
  /** DELETE: removes a member's password, when they forgot it. */
  adminMemberPassword: '/api/admin/members/:licenceNumber/password',
  adminScraper: '/api/admin/scraper',
  adminScraperRuns: '/api/admin/scraper/runs',
  /** Server-sent events: the `ScraperStatusResponse` at once, then each time it changes. */
  adminScraperEvents: '/api/admin/scraper/events',
} as const;

export function apiPath(route: string, params: Record<string, string | number>): string {
  return route.replace(/:(\w+)/g, (_, name: string) => encodeURIComponent(String(params[name])));
}

/** Error bodies always have this shape; the client turns the code into a French message. */
export type ApiError = {
  error:
    | 'not_found'
    | 'invalid_request'
    | 'not_signed_in'
    | 'invalid_credentials'
    | 'too_many_attempts'
    /**
     * The account has a password the sign-in did not send. From the admin API: an admin signed in to the site with
     * the birth date alone (an older session) must sign in again, with it.
     */
    | 'password_required'
    /** The archer's own password (sign-in, change, removal) is wrong. */
    | 'wrong_password'
    /** The new password is the current one (the generated one, above all). */
    | 'same_password'
    | 'registration_closed'
    /** The competition takes registrations on Inscript'Arc, and the club does not pay this archer's. */
    | 'inscriptarc_required'
    | 'already_registered'
    | 'cannot_withdraw'
    /** An admin route refused: signed out, not an admin, or signed in without the password (`adminSession` says). */
    | 'admin_sign_in_required'
    /** From `adminSession`: a signed-in member who is not in the admin list. */
    | 'not_admin'
    | 'status_change_not_allowed'
    | 'invalid_member_export'
    /** An admin with a generated password must choose their own before anything else. */
    | 'password_change_required'
    | 'password_too_short'
    /** An admin cannot deactivate themselves or remove their own admin rights. */
    | 'cannot_change_self'
    | 'member_inactive'
    | 'already_admin'
    /** An admin's password is also their panel password: it can be changed, not removed. */
    | 'admin_needs_password'
    /** An FFTA scraper run is already going (`ScraperBusyResponse` also gives it). */
    | 'scraper_busy'
    /** The server has no browser to read the FFTA site with (`CHROME_PATH` not set). */
    | 'scraper_unavailable'
    /** Paying with the credit: it is smaller than what this competition costs. */
    | 'credit_too_low'
    /** Paying with the credit: the mandate gives no price that fits, so nobody knows what to take from it. */
    | 'credit_price_unknown'
    /** A départ kept as credit cannot change any more: the archer already spent that credit. */
    | 'credit_already_used'
    /** A paid départ that ends is kept as credit: no mandate price fits, so the admin must give the amount. */
    | 'credit_amount_required'
    /** Changing a départ: the archer is already on that one. */
    | 'departure_taken';
};

/** Admin passwords have at least this many characters. */
export const MIN_ADMIN_PASSWORD_LENGTH = 10;
/** A member's optional password: shorter than an admin's, the sign-in limit is strict. */
export const MIN_MEMBER_PASSWORD_LENGTH = 8;

export type HealthResponse = {
  status: 'ok';
};

export type GeoPosition = {
  latitude: number;
  longitude: number;
};

/** Dates are calendar dates in ISO format: `YYYY-MM-DD`. */
export type CompetitionDto = {
  id: string;
  title: string;
  discipline: Discipline;
  isPostponed: boolean;
  hasParaTir: boolean;
  /** Shot on foam targets ("cibles mousses"). Not known yet for any competition: the scraper will fill it. */
  hasFoamTargets: boolean;
  /** From the mandate (or an admin's edit), in `RHYTHMS` order; several when each is for its own départs, `[]` when
   * not known. */
  rhythms: Rhythm[];
  startDate: string;
  endDate: string;
  clubRegistrationDeadline: string;
  organizerClub: string | null;
  town: string;
  departmentCode: string;
  /** Always set: competitions whose place is unknown are not in the public list. */
  position: GeoPosition;
  mandateUrl: string | null;
  /** The organizer takes registrations on Inscript'Arc: the member registers there first. */
  inscriptarcUrl: string | null;
  /**
   * The départs read in the mandate, in order: départ N is the Nth. `null` when the mandate was not read (or lists
   * none): the form then offers 1 to `DEFAULT_DEPARTURE_COUNT`.
   */
  departures: MandateDeparture[] | null;
  /**
   * Club archers with at least one départ confirmed by the organizer, each counted once. Registrations made directly on
   * Inscript'Arc are not known. Public: names are protected.
   */
  clubArcherCount: number;
};

export type ListCompetitionsResponse = {
  competitions: CompetitionDto[];
};

export type SignInRequest = {
  licenceNumber: string;
  /** `YYYY-MM-DD` */
  birthDate: string;
  /**
   * « Rester connecté sur cet appareil » (the archer's choice, asked by a member 2026-10-11): a 180-day cookie.
   * Otherwise the cookie ends with the browser.
   */
  remember?: boolean;
  /** Only for a member who added a password; the first try without it answers `password_required`. */
  password?: string;
};

/** The full birth date is never sent back: the birth year is enough to compute the FFTA category. */
export type SignedInArcher = {
  licenceNumber: string;
  fullName: string;
  sex: Sex;
  birthYear: number;
  /** Shows the "Administration" button; the admin page still asks for the admin password. */
  isAdmin: boolean;
  /** The club pays their registrations: the form asks no payment method. */
  clubPaysRegistrations: boolean;
  /** The member added a password: the « Mot de passe » button offers to change or remove it. */
  hasPassword: boolean;
  /** What the archer wants organizers to know: the form shows it, to keep or change. */
  organizerNote: string | null;
};

/** Adding a password sends `currentPassword: null`; changing it needs the current one. */
export type ChangeMemberPasswordRequest = { currentPassword: string | null; newPassword: string };
export type RemoveMemberPasswordRequest = { currentPassword: string };

export type SessionResponse = {
  archer: SignedInArcher;
};

/** Usually the same bow on every départ, but an archer may shoot each départ with a different one. */
export type DepartureChoice = {
  departure: number;
  bowType: BowType;
};

export type RegistrationRequest = {
  departures: DepartureChoice[];
  trispot: boolean;
  /** Would like to share a car from the club. */
  carpool: boolean;
  /** Required for "Extérieur" competitions, `null` otherwise. */
  distance: Distance | null;
  contact: string | null;
  /** `null` only when the club pays the archer's registrations. `credit` only while the archer has some. */
  paymentMethod: PaymentMethod | null;
  /**
   * Saved on the archer's profile and sent to every organizer with their registrations (`null` or blank removes it,
   * missing leaves it as it is). At most `MAX_ORGANIZER_NOTE_LENGTH` characters.
   */
  organizerNote?: string | null;
};

export type RegistrationCreatedResponse = {
  departures: number[];
  category: AgeCategory;
  /** One reference per archer and competition (a later request reuses it), to give when paying the club. */
  paymentReference: string;
  /** The club deadline: pay before it. */
  paymentDeadline: string;
  /** "nothing_due" when the club pays. */
  paymentStatus: PaymentStatus;
  /** What is left to pay the club for this competition, all the archer's départs there; `null` when nothing is
   * left to pay or the mandate gives no price that fits (`amountDue`). */
  amountDue: number | null;
  /** Paid with the archer's credit: what it took from it. */
  creditUsed: number | null;
};

/** Only départs confirmed by the organizer. */
export type CompetitionRegistrantDto = {
  fullName: string;
  /** For that competition, as stored with the registration; with `sex` for « Senior 1 Femme ». */
  category: AgeCategory;
  sex: Sex;
  bowType: BowType;
  departures: number[];
  /** Interested in carpooling from the club, so the members can organize together. */
  carpool: boolean;
};

export type ListCompetitionRegistrantsResponse = {
  registrants: CompetitionRegistrantDto[];
};

/** One row per départ, like the club's sheet. */
export type MyRegistrationDto = {
  id: number;
  competitionId: string;
  competitionTitle: string;
  startDate: string;
  endDate: string;
  town: string;
  departure: number;
  /** The mandate's départ (name, day, times); `null` when the mandate was not read. */
  mandateDeparture: MandateDeparture | null;
  bowType: BowType;
  trispot: boolean;
  category: AgeCategory;
  status: RegistrationStatus;
  paymentStatus: PaymentStatus;
  /** `null` for registrations made before the payment method was asked. */
  paymentMethod: PaymentMethod | null;
  paymentReference: string;
  /** For the whole competition, the same on each of its rows: see `RegistrationCreatedResponse.amountDue`. */
  amountDue: number | null;
  clubRegistrationDeadline: string;
  clubNote: string | null;
  canWithdraw: boolean;
  /** Interested in carpooling from the club. */
  carpool: boolean;
};

export type ListMyRegistrationsResponse = {
  registrations: MyRegistrationDto[];
  /** The archer's credit (« avoir »), in euros: money the club keeps for their next registrations. `0`: none. */
  credit: number;
};

export type AdminSessionResponse = {
  admin: {
    licenceNumber: string;
    fullName: string;
    /** Signed in with a password generated by another admin: nothing else works until it is changed. */
    mustChangePassword: boolean;
  };
};

/** A competition that has club registrations, as listed in the admin panel. */
export type AdminCompetitionDto = {
  id: string;
  title: string;
  discipline: Discipline;
  startDate: string;
  endDate: string;
  clubRegistrationDeadline: string;
  town: string;
  departmentCode: string;
  mandateUrl: string | null;
  inscriptarcUrl: string | null;
  rhythms: Rhythm[];
  /** What the mandate says, from a checked reading of its current link; `null` when not read or not given. */
  departures: MandateDeparture[] | null;
  prices: MandatePrice[] | null;
  isPostponed: boolean;
  /** Cancelled by the organizer while the club still has registrations. */
  isCancelled: boolean;
  isFinished: boolean;
  /** Rows (one per départ) in each status. */
  statusCounts: Record<RegistrationStatus, number>;
  /** Départs « En attente de paiement ». */
  toPayCount: number;
};

export type ListAdminCompetitionsResponse = {
  /** Upcoming first (soonest first), then finished ones (latest first). */
  competitions: AdminCompetitionDto[];
};

/** What one archer owes the club for one competition (« Paiements » page). */
export type CompetitionAmountDueDto = {
  competitionId: string;
  title: string;
  startDate: string;
  endDate: string;
  paymentReference: string;
  /** `null` when the mandate gives no price that fits. */
  amount: number | null;
  /** Départs « En attente de paiement ». */
  toPayCount: number;
  paymentMethod: PaymentMethod | null;
};

export type ArcherAmountsDueDto = {
  licenceNumber: string;
  fullName: string;
  /** The known amounts, added, in euros. */
  total: number;
  /** Soonest first. */
  competitions: CompetitionAmountDueDto[];
};

export type ListAmountsDueResponse = {
  /** Every archer who still owes the club something, the biggest total first. */
  archers: ArcherAmountsDueDto[];
};

/** Something an admin should know about one competition. `details` are French lines from the mandate reading. */
export type CompetitionProblem =
  /** No position: not on the public map nor list. */
  | { kind: 'no_place' }
  /** Gone from the FFTA calendar since that day: hidden from the public. */
  | { kind: 'missing'; since: string }
  /** A mandate link no reading covers yet (waiting for the next run, or beyond its cap). */
  | { kind: 'mandate_unread' }
  /** No answer (download, PDF, LLM); `willRetry` while tries are left on this link. */
  | { kind: 'mandate_failed'; willRetry: boolean; details: string[] }
  /** The LLM answered, the checks refused it. */
  | { kind: 'mandate_refused'; willRetry: boolean; details: string[] }
  /**
   * Read, but without départs (the form offers 1 to 4) or without prices (no amount in the Excel file). `details`:
   * why the prices were left out, when the reading had some that contradicted each other.
   */
  | { kind: 'mandate_without_departures' }
  | { kind: 'mandate_without_prices'; details: string[] };

export type CompetitionOverviewDto = {
  id: string;
  title: string;
  discipline: Discipline;
  hasParaTir: boolean;
  hasFoamTargets: boolean;
  rhythms: Rhythm[];
  startDate: string;
  endDate: string;
  town: string;
  departmentCode: string;
  isPostponed: boolean;
  isCancelled: boolean;
  mandateUrl: string | null;
  /** Club archers with an active départ, confirmed or not (unlike the public count): their rows can be opened. */
  clubArcherCount: number;
  problems: CompetitionProblem[];
  /** An admin changed at least one field. */
  isEdited: boolean;
};

export type CompetitionOverviewResponse = {
  /** Upcoming (not finished), soonest first. */
  competitions: CompetitionOverviewDto[];
};

/**
 * What an admin can change on a competition. An edited field replaces the FFTA value, even after a later FFTA change,
 * until the admin puts it back. Départs and prices replace the mandate reading.
 */
export type CompetitionFields = {
  title: string;
  startDate: string;
  endDate: string;
  discipline: Discipline;
  status: CompetitionStatus;
  hasParaTir: boolean;
  hasFoamTargets: boolean;
  /** `[]` when not known. An edit cannot remove every rhythm, only change them. */
  rhythms: Rhythm[];
  mandateUrl: string | null;
  /** From the mandate reading; an edit cannot remove it, only change it. */
  inscriptarcUrl: string | null;
  town: string;
  departmentCode: string;
  position: GeoPosition | null;
  departures: MandateDeparture[] | null;
  prices: MandatePrice[] | null;
};

/** Read on the FFTA detail page, for reference; never edited. */
export type FftaDetailsDto = {
  organizerClub: string | null;
  organizerEmail: string | null;
  organizerPhone: string | null;
  organizerWebsite: string | null;
  championship: string | null;
  hasDuels: boolean | null;
  regionalCommittee: string | null;
  departmentalCommittee: string | null;
  venue: string | null;
  streetLines: string[];
  postalCode: string | null;
  city: string | null;
  country: string | null;
};

export type CompetitionEditDto = {
  id: string;
  /** What the FFTA says; départs and prices from the checked mandate reading (`null` when none). */
  ffta: CompetitionFields;
  /** Only the fields an admin changed. */
  overrides: Partial<CompetitionFields>;
  details: FftaDetailsDto;
  /** The last admin who saved edits, and when (ISO date and time); `null` when never edited. */
  updatedByName: string | null;
  updatedAt: string | null;
};

export type CompetitionEditResponse = { competition: CompetitionEditDto };

/**
 * Replaces every edit of the competition: a field left out goes back to the FFTA value. `mandateUrl`,
 * `inscriptarcUrl` and `position` cannot be edited to `null` (no "no mandate", no "no place"); `departures` /
 * `prices` given as `[]` mean none.
 */
export type CompetitionOverridesRequest = Partial<CompetitionFields>;

/** One row per départ, with everything the secretary needs. Never the birth date. */
export type AdminRegistrationDto = {
  id: number;
  licenceNumber: string;
  fullName: string;
  sex: Sex;
  category: AgeCategory;
  departure: number;
  /** The mandate's name for that départ ("Après-midi"); `null` when the mandate was not read. */
  departureLabel: string | null;
  bowType: BowType;
  trispot: boolean;
  carpool: boolean;
  distance: Distance | null;
  paymentMethod: PaymentMethod | null;
  paymentReference: string;
  paymentStatus: PaymentStatus;
  status: RegistrationStatus;
  contact: string | null;
  clubNote: string | null;
  /** ISO date and time (UTC) of the request. */
  createdAt: string;
  /** The admin who changed the row last; `null` if no admin changed it. */
  updatedByName: string | null;
  /** The club pays this archer's registrations (why the départs say "Rien à payer"). */
  clubPaysRegistrations: boolean;
  /** Kept as credit (`paymentStatus` `credited`): the amount, in euros. */
  credit: number | null;
  /** The day the club paid the organizer for this départ (`YYYY-MM-DD`); `null` when not yet. */
  organizerPaidOn: string | null;
  /** The archer's note for organizers, from their profile. */
  organizerNote: string | null;
};

export type AdminCompetitionRegistrationsResponse = {
  competition: AdminCompetitionDto;
  /** Sorted by payment reference, then départ. */
  registrations: AdminRegistrationDto[];
};

/** Only the fields to change are sent. `clubNote: null` (or blank) removes the note. */
export type UpdateRegistrationRequest = {
  status?: RegistrationStatus;
  /**
   * `credited` (only from `paid`, on an ended départ) needs `credit`, the amount kept in euros. A status change that
   * ends a paid départ keeps it as credit by itself, and needs `credit` only when no mandate price fits.
   */
  paymentStatus?: PaymentStatus;
  credit?: number;
  clubNote?: string | null;
};

export type ChangeDepartureRequest = { departure: number };

/** One club member in the admin list. Never the birth date: the category is computed by the server. */
export type AdminMemberDto = {
  licenceNumber: string;
  fullName: string;
  sex: Sex;
  /** Category of the current season. */
  category: AgeCategory;
  /** `false` for members missing from the last FFTA export: they can no longer sign in. */
  isActive: boolean;
  isAdmin: boolean;
  clubPaysRegistrations: boolean;
  hasPassword: boolean;
  /** In euros; `0`: none. */
  credit: number;
  organizerNote: string | null;
};

export type ListAdminMembersResponse = {
  /** Sorted by name. */
  members: AdminMemberDto[];
};

/**
 * At least one field. `isActive` holds until the next FFTA import; `clubPaysRegistrations` is never touched by it.
 * `clearCredit`: the club gave the member's credit back (or wrote it off): it goes to `0`.
 */
export type UpdateMemberRequest = {
  isActive?: boolean;
  clubPaysRegistrations?: boolean;
  clearCredit?: true;
  /** `null` or blank removes it. */
  organizerNote?: string | null;
};

export type GrantAdminResponse = {
  /**
   * Shown once to the admin who granted the rights; the new admin must replace it at first sign-in. `null`: the member
   * already had a password, it stays (one password per person).
   */
  password: string | null;
};

export type MemberImportDto = {
  /** ISO date and time (UTC). */
  importedAt: string;
  /** `null` when imported from the command line. */
  importedByName: string | null;
  memberCount: number;
  added: number;
  updated: number;
  unchanged: number;
};

export type MemberImportStatusResponse = {
  lastImport: MemberImportDto | null;
  activeMemberCount: number;
};

export type MemberImportResponse = MemberImportStatusResponse & { lastImport: MemberImportDto };

export const MEMBER_EXPORT_PROBLEMS = [
  'unreadable',
  'too_large',
  'empty',
  'missing_column',
  'no_members',
  'invalid_licence',
  'duplicate_licence',
  'missing_name',
  'unknown_sex',
  'invalid_birth_date',
] as const;
export type MemberExportProblem = (typeof MEMBER_EXPORT_PROBLEMS)[number];

/** Why an uploaded member list was refused. Nothing is imported in that case. */
export type MemberExportErrorResponse = {
  error: 'invalid_member_export';
  problem: MemberExportProblem;
  /** Line in the spreadsheet, when the problem is on one row. */
  line: number | null;
  /** The column title or the wrong value (never a name or a birth date). */
  detail: string | null;
};

/** What an FFTA scraper run is doing now. */
export type ScraperProgress =
  | { step: 'list'; page: number; found: number }
  | { step: 'details'; done: number; total: number }
  | { step: 'saving' }
  | { step: 'mandates'; done: number; total: number };

/** The mandates (organizers' PDFs) a run sent to the LLM. */
export type MandateCounts = {
  /** Read and checked: their départs, prices and foam targets are stored. */
  read: number;
  /** A new link, but the very same file as before: nothing sent to the LLM. */
  unchanged: number;
  /** The LLM answered something the checks refused: kept to look at, tried again later. */
  invalid: number;
  /** Download, page images or LLM call failed: tried again by a later run. */
  failed: number;
  /** Beyond the run's limit: read by a later run. */
  left: number;
  /** What OpenRouter billed, in US dollars. */
  costUsd: number;
};

/** The counts of a finished run. Never names, emails or phone numbers: FFTA text in `problems` only. */
export type ScraperReport = {
  dryRun: boolean;
  /** Why nothing was written; `null` when the run went through. */
  aborted: string | null;
  pages: number;
  listed: number;
  added: number;
  changed: number;
  unchanged: number;
  back: number;
  missing: number;
  detailsRead: number;
  /** Beyond the run's limit: read by a later run. */
  detailsLeft: number;
  /** Read, but not stored: abroad (no département), or a detail page that could not be read. */
  skippedAbroad: number;
  skippedUnreadable: number;
  /** Every position comes from the address service (postal code and commune); a dry run tries none. */
  positions: { geocoded: number; notFound: number; notTried: number };
  /** `null` when the run read no mandate: a dry run, or no OpenRouter key on this server. */
  mandates: MandateCounts | null;
  problems: string[];
  durationMs: number;
};

export type ScraperRunKind = 'full' | 'competition';
export type ScraperRunStatus = 'running' | 'succeeded' | 'failed' | 'interrupted';

export type ScraperRunDto = {
  id: number;
  kind: ScraperRunKind;
  /** Only for `competition` runs. */
  fftaId: string | null;
  dryRun: boolean;
  /** `null` for the night run and the command line. */
  startedByName: string | null;
  status: ScraperRunStatus;
  progress: ScraperProgress | null;
  report: ScraperReport | null;
  error: string | null;
  /** ISO date and time (UTC). */
  startedAt: string;
  finishedAt: string | null;
};

export type ScraperStatusResponse = {
  /** `false` when the server has no browser: runs cannot start. */
  available: boolean;
  current: ScraperRunDto | null;
  /** The last finished runs, latest first. */
  recent: ScraperRunDto[];
};

export type StartScraperRunRequest = { kind: 'full' } | { kind: 'competition'; fftaId: string };
export type StartScraperRunResponse = { run: ScraperRunDto };
export type ScraperBusyResponse = { error: 'scraper_busy'; run: ScraperRunDto };
