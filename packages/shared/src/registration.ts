/** The one club whose members register through the app. */
export const CLUB_NAME = "Les Archers de l'Erdre";

export type Sex = 'female' | 'male';

export const BOW_TYPES = ['classique', 'poulies', 'arc_nu', 'chasse', 'longbow'] as const;
export type BowType = (typeof BOW_TYPES)[number];
export const BOW_TYPE_LABELS: Record<BowType, string> = {
  classique: 'Classique',
  poulies: 'Poulies',
  arc_nu: 'Arc nu',
  chasse: 'Arc de chasse',
  longbow: 'Longbow',
};

/** Asked only for "Extérieur" competitions. */
export const DISTANCES = ['nationales', 'internationales'] as const;
export type Distance = (typeof DISTANCES)[number];
export const DISTANCE_LABELS: Record<Distance, string> = {
  nationales: 'Nationales',
  internationales: 'Internationales',
};

export const REGISTRATION_STATUSES = ['received', 'sent_to_organizer', 'confirmed', 'full', 'cancelled'] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];
export const REGISTRATION_STATUS_LABELS: Record<RegistrationStatus, string> = {
  received: 'Reçue',
  sent_to_organizer: "Transmise à l'organisateur",
  confirmed: 'Validée',
  full: 'Plus de place',
  cancelled: 'Annulée',
};

/**
 * What the club may change a départ to: anything, except a cancelled départ, which stays cancelled (the archer
 * registers again instead; reviving it could make a second active row on the same départ). Going back to "Reçue" is
 * allowed (to fix a mistake), with a warning in the panel: the archer can withdraw it again.
 */
export function canChangeStatus(from: RegistrationStatus, to: RegistrationStatus): boolean {
  return from === to || from !== 'cancelled';
}

/** The archer's note for organizers (a handicap, a wheelchair…): one or two sentences. */
export const MAX_ORGANIZER_NOTE_LENGTH = 300;

/** Trimmed, `null` when empty; `undefined` when not a valid note (not text, or too long). */
export function organizerNoteOf(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  const note = value.trim().replaceAll(/\s+/g, ' ');
  if (note.length > MAX_ORGANIZER_NOTE_LENGTH) return undefined;
  return note || null;
}

/**
 * Stored and chosen by the club (a menu in the panel, asked 2026-10-10). "Rien à payer" belongs to a départ the club
 * no longer counts on ("Plus de place", "Annulée") that was never paid. Decided (2026-11-06): no refunds; a paid
 * départ that ends is « Gardé en avoir » (asked 2026-10-30), kept for the archer's next registrations.
 */
export const PAYMENT_STATUSES = ['to_pay', 'paid', 'nothing_due', 'credited'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  to_pay: 'En attente de paiement',
  paid: 'Payé',
  nothing_due: 'Rien à payer',
  credited: 'Gardé en avoir',
};

/** A départ the club no longer counts on: no place left, or cancelled. */
export function isEnded(status: RegistrationStatus): boolean {
  return status === 'full' || status === 'cancelled';
}

/** Only a paid départ that ended can be kept as credit by hand; every other payment change is allowed. */
export function canChangePayment(status: RegistrationStatus, from: PaymentStatus, to: PaymentStatus): boolean {
  return from === to || to !== 'credited' || (from === 'paid' && isEnded(status));
}

/**
 * The payment that goes with a new status, when the club does not choose one itself: a départ that ends has nothing
 * to pay, or is kept as credit when it was paid; one put back the other way round (one kept as credit is paid again:
 * the server takes the credit back, or asks to pay when it was already spent). `clubPays`: the club pays this
 * archer, so an un-ended départ stays `nothing_due`.
 */
export function paymentForStatus(status: RegistrationStatus, payment: PaymentStatus, clubPays: boolean): PaymentStatus {
  const ended = isEnded(status);
  if (ended && payment === 'to_pay') return 'nothing_due';
  if (ended && payment === 'paid') return 'credited';
  if (!ended && payment === 'nothing_due') return clubPays ? 'nothing_due' : 'to_pay';
  if (!ended && payment === 'credited') return 'paid';
  return payment;
}

/** How the archer will pay the club; chosen when registering. « Avoir » only while the archer has some. */
export const PAYMENT_METHODS = ['cash', 'cheque', 'transfer', 'credit'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Espèces',
  cheque: 'Chèque',
  transfer: 'Virement',
  credit: 'Avoir',
};

/**
 * Départs are numbered from 1. Until the mandate is read, the form offers 1 to this number (most competitions have
 * two to four); a départ that turns out not to exist is cancelled by the club.
 */
export const DEFAULT_DEPARTURE_COUNT = 4;

/** "Départ 2 · Après-midi" with the mandate's name, "Départ 2" without: the number is what club and organizer use. */
export function departureTitle(departure: number, label: string | null): string {
  return label ? `Départ ${departure} · ${label}` : `Départ ${departure}`;
}
