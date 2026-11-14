import {
  competitionName,
  type AdminCompetitionDto,
  type AdminMemberDto,
  type AdminRegistrationDto,
  type ArcherAmountsDueDto,
  type CompetitionDto,
  type CompetitionEditDto,
  type CompetitionOverviewDto,
  type MyRegistrationDto,
  type ScraperRunDto,
  type SignedInArcher,
} from '@inscript-carte/shared';

import type { CompetitionOverview } from '../../application/admin-competition-overview.ts';
import type { AdminCompetition, ArcherAmountsDue } from '../../application/admin-registrations.ts';
import type { ClubMember } from '../../application/club-members.ts';
import type { MyRegistration } from '../../application/club-registrations.ts';
import type { UpcomingCompetition } from '../../application/list-upcoming-competitions.ts';
import type { ScraperRun } from '../../application/ports/scraper-run-store.ts';
import { birthYear, type Archer } from '../../domain/archer.ts';
import type { EditableCompetition } from '../../domain/competition-override-repository.ts';
import { clubRegistrationDeadline, departureLabel, type Competition } from '../../domain/competition.ts';
import type { RegistrationDetails } from '../../domain/registration-repository.ts';

/** What the screens show (`competitionName`); the FFTA title stays for the edit modal and the organizer's file. */
const nameOf = ({ title, discipline, town }: Competition) => competitionName(title, discipline, town);

export function toCompetitionDto({ competition, clubArcherCount }: UpcomingCompetition): CompetitionDto {
  return {
    id: competition.id,
    title: nameOf(competition),
    discipline: competition.discipline,
    isPostponed: competition.status === 'postponed',
    hasParaTir: competition.hasParaTir,
    hasFoamTargets: competition.hasFoamTargets,
    rhythms: [...competition.rhythms],
    startDate: competition.startDate,
    endDate: competition.endDate,
    clubRegistrationDeadline: clubRegistrationDeadline(competition),
    organizerClub: competition.organizerClub,
    town: competition.town,
    departmentCode: competition.departmentCode,
    position: competition.position,
    mandateUrl: competition.mandateUrl,
    inscriptarcUrl: competition.inscriptarcUrl,
    departures: competition.departures ? [...competition.departures] : null,
    clubArcherCount,
  };
}

export function toSignedInArcher(archer: Archer, isAdmin: boolean): SignedInArcher {
  return {
    licenceNumber: archer.licenceNumber,
    fullName: archer.fullName,
    sex: archer.sex,
    birthYear: birthYear(archer),
    isAdmin,
    clubPaysRegistrations: archer.clubPaysRegistrations,
    hasPassword: archer.hasPassword,
    organizerNote: archer.organizerNote,
  };
}

export function toMyRegistrationDto({
  registration,
  competition,
  canWithdraw,
  amountDue,
}: MyRegistration): MyRegistrationDto {
  return {
    id: registration.id,
    competitionId: competition.id,
    competitionTitle: nameOf(competition),
    startDate: competition.startDate,
    endDate: competition.endDate,
    town: competition.town,
    departure: registration.departure,
    mandateDeparture: competition.departures?.[registration.departure - 1] ?? null,
    bowType: registration.bowType,
    carpool: registration.carpool,
    trispot: registration.trispot,
    category: registration.category,
    status: registration.status,
    paymentStatus: registration.paymentStatus,
    paymentMethod: registration.paymentMethod,
    paymentReference: registration.paymentReference,
    amountDue,
    clubRegistrationDeadline: clubRegistrationDeadline(competition),
    clubNote: registration.clubNote,
    canWithdraw,
  };
}

export function toAdminCompetitionDto({
  competition,
  isFinished,
  statusCounts,
  toPayCount,
}: AdminCompetition): AdminCompetitionDto {
  return {
    id: competition.id,
    title: nameOf(competition),
    discipline: competition.discipline,
    startDate: competition.startDate,
    endDate: competition.endDate,
    clubRegistrationDeadline: clubRegistrationDeadline(competition),
    town: competition.town,
    departmentCode: competition.departmentCode,
    mandateUrl: competition.mandateUrl,
    inscriptarcUrl: competition.inscriptarcUrl,
    rhythms: [...competition.rhythms],
    departures: competition.departures ? [...competition.departures] : null,
    prices: competition.prices ? [...competition.prices] : null,
    isPostponed: competition.status === 'postponed',
    isCancelled: competition.status === 'cancelled',
    isFinished,
    statusCounts,
    toPayCount,
  };
}

export function toCompetitionOverviewDto({
  competition,
  clubArcherCount,
  problems,
  isEdited,
}: CompetitionOverview): CompetitionOverviewDto {
  return {
    id: competition.id,
    title: nameOf(competition),
    discipline: competition.discipline,
    hasParaTir: competition.hasParaTir,
    hasFoamTargets: competition.hasFoamTargets,
    rhythms: [...competition.rhythms],
    startDate: competition.startDate,
    endDate: competition.endDate,
    town: competition.town,
    departmentCode: competition.departmentCode,
    isPostponed: competition.status === 'postponed',
    isCancelled: competition.status === 'cancelled',
    mandateUrl: competition.mandateUrl,
    clubArcherCount,
    problems,
    isEdited,
  };
}

export function toCompetitionEditDto(
  id: string,
  { ffta, overrides, details, updatedByName, updatedAt }: EditableCompetition,
): CompetitionEditDto {
  return { id, ffta, overrides, details, updatedByName, updatedAt };
}

export function toAdminRegistrationDto(
  { registration, fullName, sex, updatedByName, clubPaysRegistrations, organizerNote }: RegistrationDetails,
  competition: Competition,
): AdminRegistrationDto {
  return {
    id: registration.id,
    licenceNumber: registration.archerLicenceNumber,
    fullName,
    sex,
    category: registration.category,
    departure: registration.departure,
    departureLabel: departureLabel(competition, registration.departure),
    bowType: registration.bowType,
    trispot: registration.trispot,
    carpool: registration.carpool,
    distance: registration.distance,
    paymentMethod: registration.paymentMethod,
    paymentReference: registration.paymentReference,
    paymentStatus: registration.paymentStatus,
    status: registration.status,
    contact: registration.contact,
    clubNote: registration.clubNote,
    createdAt: registration.createdAt,
    updatedByName,
    clubPaysRegistrations,
    credit: registration.creditCents === null ? null : registration.creditCents / 100,
    organizerPaidOn: registration.organizerPaidOn,
    organizerNote,
  };
}

/** The birth date stays on the server. */
export function toAdminMemberDto({ archer, category, isAdmin }: ClubMember): AdminMemberDto {
  return {
    licenceNumber: archer.licenceNumber,
    fullName: archer.fullName,
    sex: archer.sex,
    category,
    isActive: archer.isActive,
    isAdmin,
    clubPaysRegistrations: archer.clubPaysRegistrations,
    hasPassword: archer.hasPassword,
    credit: archer.creditCents / 100,
    organizerNote: archer.organizerNote,
  };
}

/** Without the starter's licence number: the name is enough to know who asked. */
export function toScraperRunDto(run: ScraperRun): ScraperRunDto {
  return {
    id: run.id,
    kind: run.kind,
    fftaId: run.fftaId,
    dryRun: run.dryRun,
    startedByName: run.startedByName,
    status: run.status,
    progress: run.progress,
    report: run.report,
    error: run.error,
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
  };
}

export function toArcherAmountsDueDto({
  licenceNumber,
  fullName,
  total,
  competitions,
}: ArcherAmountsDue): ArcherAmountsDueDto {
  return {
    licenceNumber,
    fullName,
    total,
    competitions: competitions.map(({ competition, paymentReference, amount, toPayCount, paymentMethod }) => ({
      competitionId: competition.id,
      title: nameOf(competition),
      startDate: competition.startDate,
      endDate: competition.endDate,
      paymentReference,
      amount,
      toPayCount,
      paymentMethod,
    })),
  };
}
