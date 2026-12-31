import {
  ageCategory,
  amountDue,
  BOW_TYPES,
  DISTANCES,
  heldDepartureValue,
  organizerNoteOf,
  PAYMENT_METHODS,
  type AgeCategory,
  type BowType,
  type DepartureChoice,
  type Distance,
  type PaymentStatus,
  type Sex,
} from '@inscript-carte/shared';

import type { ArcherRepository } from '../domain/archer-repository.ts';
import { birthYear, type Archer } from '../domain/archer.ts';
import { toFrenchDate } from '../domain/calendar-date.ts';
import type { CompetitionRepository } from '../domain/competition-repository.ts';
import { clubRegistrationDeadline, departureCount, type Competition } from '../domain/competition.ts';
import type { RegistrationChange, RegistrationRepository } from '../domain/registration-repository.ts';
import { canWithdraw, isClubRegistrationOpen, type Registration } from '../domain/registration.ts';
import type { Clock } from './ports/clock.ts';

const MAX_CONTACT_LENGTH = 200;

/** The registration form, as sent; every field is checked here. */
export type RegistrationForm = {
  departures: unknown;
  trispot: unknown;
  carpool: unknown;
  distance: unknown;
  contact: unknown;
  paymentMethod: unknown;
  /** The archer's note for organizers, saved on their profile; missing leaves it as it is. */
  organizerNote?: unknown;
};

export type RegisterResult =
  | {
      ok: true;
      departures: number[];
      category: AgeCategory;
      paymentReference: string;
      paymentDeadline: string;
      paymentStatus: PaymentStatus;
      amountDue: number | null;
      creditUsed: number | null;
    }
  | {
      ok: false;
      reason:
        | 'not_found'
        | 'invalid_request'
        | 'registration_closed'
        | 'inscriptarc_required'
        | 'already_registered'
        | 'credit_too_low'
        | 'credit_price_unknown';
    };

export type RegistrantGroup = {
  fullName: string;
  category: AgeCategory;
  sex: Sex;
  bowType: BowType;
  departures: number[];
  carpool: boolean;
};

export type MyRegistration = {
  registration: Registration;
  competition: Competition;
  canWithdraw: boolean;
  /** For the whole competition: the same on each of its rows. */
  amountDue: number | null;
};

export type WithdrawResult = { ok: true } | { ok: false; reason: 'not_found' | 'cannot_withdraw' };

/** Registration through the club, for signed-in members. */
export class ClubRegistrations {
  readonly #competitions: CompetitionRepository;
  readonly #registrations: RegistrationRepository;
  readonly #archers: ArcherRepository;
  readonly #clock: Clock;

  constructor(
    competitions: CompetitionRepository,
    registrations: RegistrationRepository,
    archers: ArcherRepository,
    clock: Clock,
  ) {
    this.#competitions = competitions;
    this.#registrations = registrations;
    this.#archers = archers;
    this.#clock = clock;
  }

  async register(archer: Archer, competitionId: string, form: RegistrationForm): Promise<RegisterResult> {
    const competition = await this.#competitions.findById(competitionId);
    if (!competition) return { ok: false, reason: 'not_found' };
    if (!isClubRegistrationOpen(competition, this.#clock.today())) return { ok: false, reason: 'registration_closed' };
    // Members book and pay on Inscript'Arc themselves; the club only does it for those whose registrations it pays.
    if (competition.inscriptarcUrl !== null && !archer.clubPaysRegistrations) {
      return { ok: false, reason: 'inscriptarc_required' };
    }

    const departures = parseDepartures(form.departures, departureCount(competition));
    const paymentMethod = PAYMENT_METHODS.find((value) => value === form.paymentMethod) ?? null;
    // Distances only exist for "Extérieur" competitions, where they are required.
    const distance = DISTANCES.find((value) => value === form.distance) ?? null;
    const distanceValid = competition.discipline === 'exterieur' ? distance !== null : form.distance === null;
    const contact = typeof form.contact === 'string' ? form.contact.trim() : null;
    const organizerNote = form.organizerNote === undefined ? archer.organizerNote : organizerNoteOf(form.organizerNote);
    if (
      !departures ||
      typeof form.trispot !== 'boolean' ||
      typeof form.carpool !== 'boolean' ||
      // Required, except when the club pays: then the form sends `null`. Nothing to take from the credit then.
      (paymentMethod === null && !(archer.clubPaysRegistrations && form.paymentMethod === null)) ||
      (paymentMethod === 'credit' && archer.clubPaysRegistrations) ||
      !distanceValid ||
      (form.contact !== null && contact === null) ||
      (contact !== null && contact.length > MAX_CONTACT_LENGTH) ||
      organizerNote === undefined
    ) {
      return { ok: false, reason: 'invalid_request' };
    }

    const taken = await this.#registrations.activeDepartures(competition.id, archer.licenceNumber);
    if (departures.some(({ departure }) => taken.includes(departure))) {
      return { ok: false, reason: 'already_registered' };
    }

    const category = ageCategory(birthYear(archer), competition.startDate);
    // Earlier requests on the same competition count too: degressive prices are for all the départs.
    const ownDepartures = async () =>
      (await this.#registrations.forArcher(archer.licenceNumber)).filter(
        (registration) => registration.competitionId === competition.id,
      );
    // The credit pays what this competition costs, or nothing: a part would leave the rest to pay another way.
    let creditUsedCents: number | null = null;
    if (paymentMethod === 'credit') {
      const newDepartures = departures.map(() => ({ status: 'received', paymentStatus: 'to_pay' }) as const);
      const due = amountDue(competition.prices, category, [...(await ownDepartures()), ...newDepartures]);
      if (due === null) return { ok: false, reason: 'credit_price_unknown' };
      creditUsedCents = Math.round(due * 100);
      if (archer.creditCents < creditUsedCents) return { ok: false, reason: 'credit_too_low' };
    }
    let paymentStatus: PaymentStatus = creditUsedCents === null ? 'to_pay' : 'paid';
    if (archer.clubPaysRegistrations) paymentStatus = 'nothing_due';
    const result = await this.#registrations.add({
      competitionId: competition.id,
      archerLicenceNumber: archer.licenceNumber,
      departures,
      category,
      trispot: form.trispot,
      carpool: form.carpool,
      distance: distance satisfies Distance | null,
      contact: contact || null,
      paymentMethod,
      paymentStatus,
      creditUsedCents,
    });
    if (!result.ok) return result;
    // On the archer's profile: every organizer's file has it, this competition's and the next ones.
    if (organizerNote !== archer.organizerNote) {
      await this.#archers.saveOrganizerNote(archer.licenceNumber, organizerNote);
    }
    return {
      ok: true,
      departures: departures.map(({ departure }) => departure),
      category,
      paymentReference: result.paymentReference,
      paymentDeadline: clubRegistrationDeadline(competition),
      paymentStatus,
      amountDue: amountDue(competition.prices, category, await ownDepartures()),
      creditUsed: creditUsedCents === null ? null : creditUsedCents / 100,
    };
  }

  /**
   * Only the départs confirmed by the organizer. `null` when the competition does not exist. Only for signed-in
   * members: names are private.
   */
  async registrants(competitionId: string): Promise<RegistrantGroup[] | null> {
    if (!(await this.#competitions.findById(competitionId))) return null;
    const registrants = await this.#registrations.confirmedRegistrants(competitionId);
    // One request (or a later one for another départ) may have said so: the archer is interested for the competition.
    const carpoolers = new Set(registrants.filter(({ carpool }) => carpool).map((r) => r.archerLicenceNumber));
    const groups = new Map<string, RegistrantGroup>();
    for (const registrant of registrants) {
      const key = `${registrant.archerLicenceNumber}|${registrant.bowType}`;
      const group = groups.get(key);
      if (group) group.departures.push(registrant.departure);
      else
        groups.set(key, {
          fullName: registrant.fullName,
          category: registrant.category,
          sex: registrant.sex,
          bowType: registrant.bowType,
          departures: [registrant.departure],
          carpool: carpoolers.has(registrant.archerLicenceNumber),
        });
    }
    return [...groups.values()]
      .map((group) => ({ ...group, departures: group.departures.toSorted((a, b) => a - b) }))
      .toSorted((a, b) => a.fullName.localeCompare(b.fullName, 'fr'));
  }

  /** "Mon suivi": cancelled rows stay in the database for the club, but the archer no longer sees them. */
  async mine(archer: Archer): Promise<MyRegistration[]> {
    const registrations = (await this.#registrations.forArcher(archer.licenceNumber)).filter(
      (registration) => registration.status !== 'cancelled',
    );
    const competitions = new Map<string, Competition>();
    for (const id of new Set(registrations.map((registration) => registration.competitionId))) {
      const competition = await this.#competitions.findById(id);
      if (competition) competitions.set(id, competition);
    }
    const today = this.#clock.today();
    const dueByCompetition = new Map<string, number | null>();
    for (const [id, competition] of competitions) {
      const own = registrations.filter((registration) => registration.competitionId === id);
      dueByCompetition.set(id, amountDue(competition.prices, own[0]!.category, own));
    }
    return registrations
      .flatMap((registration) => {
        const competition = competitions.get(registration.competitionId);
        return competition
          ? [
              {
                registration,
                competition,
                canWithdraw: canWithdraw(registration, competition, today),
                amountDue: dueByCompetition.get(competition.id) ?? null,
              },
            ]
          : [];
      })
      .toSorted(
        (a, b) =>
          a.competition.startDate.localeCompare(b.competition.startDate) ||
          a.registration.departure - b.registration.departure,
      );
  }

  async withdraw(archer: Archer, registrationId: number): Promise<WithdrawResult> {
    const registration = await this.#registrations.findById(registrationId);
    // Someone else's registration looks like a missing one.
    if (!registration || registration.archerLicenceNumber !== archer.licenceNumber) {
      return { ok: false, reason: 'not_found' };
    }
    const competition = await this.#competitions.findById(registration.competitionId);
    const today = this.#clock.today();
    if (!competition || !canWithdraw(registration, competition, today)) return { ok: false, reason: 'cannot_withdraw' };

    await this.#registrations.withdraw(
      registrationId,
      `Retirée par l'archer le ${toFrenchDate(today)}`,
      today,
      await this.#paymentAfterWithdrawal(registration, competition),
    );
    return { ok: true };
  }

  /**
   * A paid départ the archer withdraws goes to their credit: what it was worth (`heldDepartureValue`), however it was
   * paid. It stays « Payé » when no price fits (the club then keeps it as credit by hand, with the amount). Any other
   * payment stays as it is.
   */
  async #paymentAfterWithdrawal(
    registration: Registration,
    competition: Competition,
  ): Promise<Pick<RegistrationChange, 'paymentStatus' | 'creditCents' | 'creditMoveCents'>> {
    const unchanged = {
      paymentStatus: registration.paymentStatus,
      creditCents: registration.creditCents,
      creditMoveCents: 0,
    };
    if (registration.paymentStatus !== 'paid') return unchanged;
    const reference = await this.#registrations.forPaymentReference(registration.paymentReference);
    const value = heldDepartureValue(competition.prices, registration.category, reference);
    if (value === null) return unchanged;
    const creditCents = Math.round(value * 100);
    return { paymentStatus: 'credited', creditCents, creditMoveCents: creditCents };
  }
}

/** One to `count` distinct départs (the mandate's, else `DEFAULT_DEPARTURE_COUNT`), each with a known bow, sorted. */
function parseDepartures(value: unknown, count: number): DepartureChoice[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const choices = value.flatMap((item: unknown): DepartureChoice[] => {
    if (typeof item !== 'object' || item === null) return [];
    const { departure, bowType } = item as Record<string, unknown>;
    const bow = BOW_TYPES.find((known) => known === bowType);
    return Number.isInteger(departure) && (departure as number) >= 1 && (departure as number) <= count && bow
      ? [{ departure: departure as number, bowType: bow }]
      : [];
  });
  const distinct = new Set(choices.map(({ departure }) => departure)).size === choices.length;
  return choices.length === value.length && distinct ? choices.toSorted((a, b) => a.departure - b.departure) : null;
}
