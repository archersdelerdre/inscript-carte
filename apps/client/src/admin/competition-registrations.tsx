import {
  amountDue,
  apiPath,
  API_ROUTES,
  BOW_TYPE_LABELS,
  canChangePayment,
  canChangeStatus,
  categoryLabel,
  departureTitle,
  DISTANCE_LABELS,
  heldDepartureValue,
  isEnded,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  PAYMENT_STATUSES,
  REGISTRATION_STATUS_LABELS,
  REGISTRATION_STATUSES,
  type AdminCompetitionRegistrationsResponse,
  type AdminRegistrationDto,
  type MandatePrice,
  type PaymentStatus,
  type RegistrationStatus,
  type ChangeDepartureRequest,
  type UpdateRegistrationRequest,
} from '@inscript-carte/shared';
import { cn } from 'cn';
import {
  ArrowLeftRightIcon,
  CarIcon,
  ChevronDownIcon,
  DownloadIcon,
  EllipsisVerticalIcon,
  ExternalLinkIcon,
  FileTextIcon,
  InfoIcon,
  MessageSquareTextIcon,
  PencilIcon,
  SearchIcon,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, type ApiResult } from '@/lib/api';
import { formatDateRange, formatDateTime, formatDay } from '@/lib/dates';
import { formatEuros } from '@/lib/euros';
import { matchesSearch } from '@/lib/search';
import { departureOptions, type DepartureOption } from '@/registrations/departures';
import { ERROR_MESSAGES } from '@/registrations/messages';
import { PaymentDot, StatusBadge, StatusDot } from '@/registrations/status-badge';

import { MandateSummary } from './mandate-summary';
import { RegistrationsSummary, type TileFilter } from './registrations-summary';

const ALL = 'all';
const MAX_CLUB_NOTE_LENGTH = 500;
/** What the organizer may receive, as on the server: not "Plus de place", not "Annulée". */
const SENT_STATUSES: readonly RegistrationStatus[] = ['received', 'sent_to_organizer', 'confirmed'];

type Props = { competitionId: string; onSessionExpired: () => void; onChanged: () => void };

/** The two status changes that need the admin to confirm: cancelling cannot be undone, "Reçue" reopens withdrawal. */
type ConfirmedStatus = 'cancelled' | 'received';
type PendingChange = { status: ConfirmedStatus; label: string; apply: () => Promise<void> };

const CONFIRMATIONS: Record<ConfirmedStatus, { title: (label: string) => string; text: string; button: string }> = {
  cancelled: {
    title: (label) => `Annuler ${label} ?`,
    text:
      "Une inscription annulée ne peut plus être réactivée : l'archer devra se réinscrire. La date d'annulation est " +
      'ajoutée à la note du club.',
    button: 'Oui, annuler',
  },
  received: {
    title: (label) => `Remettre ${label} à « Reçue » ?`,
    text:
      "L'archer pourra de nouveau retirer cette inscription lui-même depuis « Mon suivi », sans que l'organisateur " +
      "en soit informé. Si vous l'avez déjà transmise, prévenez-le.",
    button: 'Oui, remettre à « Reçue »',
  },
};

/** One competition: its registrations grouped by payment reference (one per archer), with every action. */
export function CompetitionRegistrations({ competitionId, onSessionExpired, onChanged }: Props) {
  const [data, setData] = useState<AdminCompetitionRegistrationsResponse | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<typeof ALL | RegistrationStatus>(ALL);
  const [paymentFilter, setPaymentFilter] = useState<typeof ALL | PaymentStatus>(ALL);
  const [noteFor, setNoteFor] = useState<AdminRegistrationDto | null>(null);
  const [pendingChange, setPendingChange] = useState<PendingChange | null>(null);
  /** Keeping a paid départ as credit with an amount to confirm: chosen in its payment menu, or by a status. */
  const [toCredit, setToCredit] = useState<{ registration: AdminRegistrationDto; status?: RegistrationStatus } | null>(
    null,
  );
  const [moveFor, setMoveFor] = useState<AdminRegistrationDto | null>(null);
  const [query, setQuery] = useState('');

  const showResult = useCallback(
    (result: ApiResult<AdminCompetitionRegistrationsResponse>) => {
      if (result.ok) return setData(result.data);
      if (result.error === 'admin_sign_in_required') return onSessionExpired();
      setMessage(ERROR_MESSAGES[result.error]);
    },
    [onSessionExpired],
  );
  const reload = useCallback(
    () =>
      api<AdminCompetitionRegistrationsResponse>(
        apiPath(API_ROUTES.adminCompetitionRegistrations, { competitionId }),
      ).then(showResult),
    [competitionId, showResult],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Every change reloads the rows (and the counts on the left), or explains why it was refused. */
  async function afterChange(result: ApiResult<unknown>) {
    if (!result.ok && result.error === 'admin_sign_in_required') return onSessionExpired();
    await reload();
    setMessage(result.ok ? null : ERROR_MESSAGES[result.error]);
    onChanged();
  }

  const updateRow = (registration: AdminRegistrationDto, body: UpdateRegistrationRequest) =>
    api(apiPath(API_ROUTES.adminRegistration, { registrationId: registration.id }), { method: 'PATCH', body }).then(
      afterChange,
    );
  const moveRow = (registration: AdminRegistrationDto, departure: number) =>
    api(apiPath(API_ROUTES.adminRegistrationDeparture, { registrationId: registration.id }), {
      method: 'PUT',
      body: { departure } satisfies ChangeDepartureRequest,
    }).then(afterChange);
  const setOrganizerPaid = (paymentReference: string, paid: boolean) =>
    api(apiPath(API_ROUTES.adminOrganizerPayment, { paymentReference }), { method: paid ? 'PUT' : 'DELETE' }).then(
      afterChange,
    );

  function changeRowStatus(registration: AdminRegistrationDto, status: RegistrationStatus) {
    // A paid départ that ends is kept as credit by itself; without a mandate price, the admin gives the amount.
    const needsAmount =
      isEnded(status) &&
      registration.paymentStatus === 'paid' &&
      heldDepartureValue(data?.competition.prices ?? null, registration.category, referenceRows(registration)) === null;
    const apply = () =>
      needsAmount ? setToCredit({ registration, status }) : void updateRow(registration, { status });
    const needsConfirmation = status === 'cancelled' || (status === 'received' && registration.status !== 'received');
    if (!needsConfirmation) return apply();
    setPendingChange({
      status,
      label: `le départ ${registration.departure} de ${registration.fullName}`,
      apply: async () => apply(),
    });
  }

  function referenceRows(registration: AdminRegistrationDto): AdminRegistrationDto[] {
    return (data?.registrations ?? []).filter((row) => row.paymentReference === registration.paymentReference);
  }

  async function download() {
    // The file follows the filters on screen: usually only the paid départs go to the organizer.
    const filters = new URLSearchParams();
    if (statusFilter !== ALL) filters.set('status', statusFilter);
    if (paymentFilter !== ALL) filters.set('paymentStatus', paymentFilter);
    const path = `${apiPath(API_ROUTES.adminCompetitionExport, { competitionId })}?${filters}`;
    const response = await fetch(path).catch(() => null);
    if (response?.status === 401) return onSessionExpired();
    if (!response?.ok) return setMessage(ERROR_MESSAGES.network);
    const name =
      /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')?.[1] ?? 'inscriptions.xlsx';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await response.blob());
    link.download = name;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  if (!data) {
    return message ? (
      <p role='alert' className='m-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900'>
        {message}
      </p>
    ) : (
      <p className='text-muted-foreground p-4'>Chargement…</p>
    );
  }

  const { competition, registrations } = data;
  const shown = registrations.filter(
    (registration) =>
      (statusFilter === ALL || registration.status === statusFilter) &&
      (paymentFilter === ALL || registration.paymentStatus === paymentFilter),
  );
  // The search only narrows what is shown: the Excel file follows the status and payment filters alone.
  const groups = groupByReference(shown, registrations).filter((group) =>
    matchesSearch(query, `${group.fullName} ${group.licenceNumber} ${group.paymentReference}`),
  );
  /** Same rule as the server: the shown départs the club still counts on. */
  const exported = shown.filter((registration) => SENT_STATUSES.includes(registration.status)).length;
  /** The same, for the whole competition: the heading and the tiles do not follow the filters. */
  const going = registrations.filter((registration) => SENT_STATUSES.includes(registration.status));
  const archerCount = new Set(going.map((registration) => registration.licenceNumber)).size;

  const isChosen = (filter: TileFilter) =>
    'status' in filter
      ? statusFilter === filter.status && paymentFilter === ALL
      : paymentFilter === filter.paymentStatus && statusFilter === ALL;
  /** A tile shows its départs alone; a second click shows everything again. */
  function chooseTile(filter: TileFilter) {
    const again = isChosen(filter);
    setStatusFilter(!again && 'status' in filter ? filter.status : ALL);
    setPaymentFilter(!again && 'paymentStatus' in filter ? filter.paymentStatus : ALL);
  }

  return (
    <div className='mx-auto grid max-w-6xl gap-8 p-4 md:p-8'>
      <header className='grid gap-2'>
        <div className='flex flex-wrap items-baseline gap-x-4 gap-y-1'>
          <h1 className='text-2xl leading-snug font-semibold tracking-tight'>{competition.title}</h1>
          {competition.mandateUrl && (
            <a
              href={competition.mandateUrl}
              target='_blank'
              rel='noopener'
              className='text-primary inline-flex items-center gap-1.5 font-medium underline-offset-4 hover:underline'
            >
              <FileTextIcon className='size-4' />
              Mandat (PDF)
            </a>
          )}
          {competition.inscriptarcUrl && (
            <a
              href={competition.inscriptarcUrl}
              target='_blank'
              rel='noopener'
              className='text-primary inline-flex items-center gap-1.5 font-medium underline-offset-4 hover:underline'
            >
              <ExternalLinkIcon className='size-4' />
              Inscriptions sur Inscript'Arc
            </a>
          )}
        </div>
        <p className='text-muted-foreground'>
          {formatDateRange(competition.startDate, competition.endDate)} · {competition.town} (
          {competition.departmentCode}) · inscription par le club jusqu'au{' '}
          <strong className='text-foreground font-semibold'>{formatDay(competition.clubRegistrationDeadline)}</strong>
        </p>
        {competition.isCancelled && (
          <p className='w-fit rounded-md bg-red-50 px-3 py-2 text-sm text-red-900'>
            Ce concours a été annulé par l'organisateur.
          </p>
        )}
      </header>

      <div className='grid gap-4'>
        <RegistrationsSummary competition={competition} going={going} isChosen={isChosen} onChoose={chooseTile} />
        <MandateSummary competition={competition} />
      </div>

      <section aria-labelledby='registrations-title' className='grid gap-4'>
        <h2 id='registrations-title' className='text-lg font-semibold'>
          Inscriptions{' '}
          <span className='text-muted-foreground font-normal'>
            · {going.length} {going.length > 1 ? 'départs en cours' : 'départ en cours'} pour {archerCount}{' '}
            {archerCount > 1 ? 'archers' : 'archer'}
          </span>
        </h2>
        {/* One toolbar for what narrows the list and for the file that follows the same filters. */}
        <div className='bg-card grid gap-3 rounded-xl border p-4 shadow-sm'>
          <div className='flex flex-wrap items-center gap-3'>
            <div className='relative min-w-52 flex-1 basis-52'>
              <SearchIcon className='text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4.5 -translate-y-1/2' />
              <Input
                type='search'
                aria-label='Chercher un archer'
                placeholder='Nom, licence ou référence'
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className='bg-background pl-10'
              />
            </div>
            <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as typeof statusFilter)}>
              <SelectTrigger aria-label='Statut'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tous les statuts</SelectItem>
                {REGISTRATION_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>
                    <StatusDot status={status} />
                    {REGISTRATION_STATUS_LABELS[status]} ({competition.statusCounts[status]})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={paymentFilter} onValueChange={(value) => setPaymentFilter(value as typeof paymentFilter)}>
              <SelectTrigger aria-label='Paiement'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tous les paiements</SelectItem>
                {PAYMENT_STATUSES.map((paymentStatus) => (
                  <SelectItem key={paymentStatus} value={paymentStatus}>
                    <PaymentDot paymentStatus={paymentStatus} />
                    {PAYMENT_STATUS_LABELS[paymentStatus]} (
                    {registrations.filter((registration) => registration.paymentStatus === paymentStatus).length})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant='outline' onClick={() => void download()} disabled={exported === 0}>
              <DownloadIcon />
              Fichier Excel pour l'organisateur
            </Button>
          </div>
          <p className='text-muted-foreground text-sm'>
            {exported === 0
              ? 'Aucun départ pour le fichier Excel avec ces filtres.'
              : `Le fichier Excel contiendra ${exported} ${exported > 1 ? 'départs' : 'départ'} : ceux affichés avec ces filtres, jamais « Plus de place » ni « Annulée ».`}
          </p>
        </div>

        {message && (
          <p role='alert' className='rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900'>
            {message}
          </p>
        )}
        {groups.length === 0 && (
          <p className='text-muted-foreground'>
            {query ? 'Aucun archer ne correspond à cette recherche.' : 'Aucune inscription avec ces filtres.'}
          </p>
        )}

        <ul className='grid gap-4'>
          {groups.map((group) => (
            <li key={group.paymentReference}>
              <ReferenceCard
                group={group}
                prices={competition.prices}
                forceOpen={query.trim() !== ''}
                onRowStatus={changeRowStatus}
                onRowPayment={(registration, paymentStatus) =>
                  paymentStatus === 'credited'
                    ? setToCredit({ registration })
                    : void updateRow(registration, { paymentStatus })
                }
                onRowNote={setNoteFor}
                onRowMove={setMoveFor}
                onOrganizerPaid={(paid) => void setOrganizerPaid(group.paymentReference, paid)}
              />
            </li>
          ))}
        </ul>
      </section>

      {noteFor && (
        <NoteDialog
          registration={noteFor}
          onClose={() => setNoteFor(null)}
          onSave={async (clubNote) => {
            setNoteFor(null);
            await updateRow(noteFor, { clubNote });
          }}
        />
      )}

      {moveFor && (
        <DepartureDialog
          registration={moveFor}
          options={departureOptions(competition)}
          taken={referenceRows(moveFor)
            .filter((row) => row.status !== 'cancelled' && row.id !== moveFor.id)
            .map((row) => row.departure)}
          onClose={() => setMoveFor(null)}
          onSave={async (departure) => {
            setMoveFor(null);
            await moveRow(moveFor, departure);
          }}
        />
      )}

      {toCredit && (
        <CreditDialog
          registration={toCredit.registration}
          suggested={heldDepartureValue(
            competition.prices,
            toCredit.registration.category,
            referenceRows(toCredit.registration),
          )}
          onClose={() => setToCredit(null)}
          onSave={async (credit) => {
            setToCredit(null);
            const { registration, status } = toCredit;
            await updateRow(registration, status ? { status, credit } : { paymentStatus: 'credited', credit });
          }}
        />
      )}

      <AlertDialog open={pendingChange !== null} onOpenChange={(open) => !open && setPendingChange(null)}>
        {pendingChange && (
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{CONFIRMATIONS[pendingChange.status].title(pendingChange.label)}</AlertDialogTitle>
              <AlertDialogDescription>{CONFIRMATIONS[pendingChange.status].text}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Non, ne rien changer</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  void pendingChange.apply();
                  setPendingChange(null);
                }}
              >
                {CONFIRMATIONS[pendingChange.status].button}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialog>
    </div>
  );
}

type Group = {
  paymentReference: string;
  fullName: string;
  licenceNumber: string;
  /** The rows that match the filters. */
  rows: AdminRegistrationDto[];
  /** Every row of the reference that is not cancelled, shown or not: what the archer owes counts all of them. */
  activeRows: AdminRegistrationDto[];
};

/** Grouped by hand: `Map.groupBy` is missing from browsers older than 2024. Rows come sorted by reference. */
function groupByReference(shown: AdminRegistrationDto[], all: AdminRegistrationDto[]): Group[] {
  const groups = new Map<string, Group>();
  for (const registration of shown) {
    const group = groups.get(registration.paymentReference);
    if (group) group.rows.push(registration);
    else
      groups.set(registration.paymentReference, {
        paymentReference: registration.paymentReference,
        fullName: registration.fullName,
        licenceNumber: registration.licenceNumber,
        rows: [registration],
        activeRows: all.filter(
          (row) => row.paymentReference === registration.paymentReference && row.status !== 'cancelled',
        ),
      });
  }
  return [...groups.values()];
}

type ReferenceCardProps = {
  group: Group;
  /** The mandate's prices, for what the archer still owes. */
  prices: MandatePrice[] | null;
  /** While searching, every card found is open. */
  forceOpen: boolean;
  onRowStatus: (registration: AdminRegistrationDto, status: RegistrationStatus) => void;
  onRowPayment: (registration: AdminRegistrationDto, paymentStatus: PaymentStatus) => void;
  onRowNote: (registration: AdminRegistrationDto) => void;
  onRowMove: (registration: AdminRegistrationDto) => void;
  /** « Réglé à l'organisateur » ticked or unticked. */
  onOrganizerPaid: (paid: boolean) => void;
};

function ReferenceCard({
  group,
  prices,
  forceOpen,
  onRowStatus,
  onRowPayment,
  onRowNote,
  onRowMove,
  onOrganizerPaid,
}: ReferenceCardProps) {
  const [first] = group.rows as [AdminRegistrationDto, ...AdminRegistrationDto[]];
  const paidCount = group.activeRows.filter((row) => row.paymentStatus === 'paid').length;
  const dueRows = group.activeRows.filter((row) => row.paymentStatus === 'to_pay');
  const allPaid = paidCount > 0 && dueRows.length === 0;
  // What the archer still owes, as « Mon suivi » shows it (asked by Loïc, 2026-11-06): degressive prices, less what is
  // already paid.
  const due = dueRows.length > 0 ? amountDue(prices, first.category, group.activeRows) : null;
  // Each request of the reference may have chosen another way to pay.
  const paymentMethods = [
    ...new Set(group.rows.flatMap((row) => (row.paymentMethod ? [PAYMENT_METHOD_LABELS[row.paymentMethod]] : []))),
  ];
  // What the club sends the organizer: the paid départs it still counts on. Ticked when all of them were sent; one
  // paid since is left to send.
  const toSend = group.activeRows.filter((row) => row.paymentStatus === 'paid' && row.status !== 'full');
  const notSent = toSend.filter((row) => row.organizerPaidOn === null).length;
  const organizerPaid = toSend.length > 0 && notSent === 0;
  const showOrganizer = toSend.length > 0 || group.activeRows.some((row) => row.organizerPaidOn !== null);
  // Nothing left to do for this archer: every départ is paid (or has nothing to pay) and answered by the organizer
  // (Validée or Plus de place), cancelled ones aside. Their card starts closed. It does not close by itself after a
  // change, so the admin keeps seeing what they just did.
  const finished = group.activeRows.every(
    (row) =>
      row.status === 'full' ||
      (row.status === 'confirmed' && (row.paymentStatus === 'paid' || row.paymentStatus === 'nothing_due')),
  );
  const [open, setOpen] = useState(!finished);
  const expanded = open || forceOpen;

  return (
    <section className='bg-card overflow-hidden rounded-xl border shadow-sm'>
      <header className={cn('flex flex-wrap items-center justify-between gap-3 px-5 py-4', expanded && 'border-b')}>
        <button
          type='button'
          aria-expanded={expanded}
          onClick={() => setOpen(!expanded)}
          className='flex min-w-0 flex-1 basis-72 items-start gap-2 text-left'
        >
          <ChevronDownIcon
            className={cn(
              'text-muted-foreground mt-0.5 size-5 shrink-0 transition-transform',
              !expanded && '-rotate-90',
            )}
          />
          <span className='grid min-w-0 gap-1'>
            <span className='flex flex-wrap items-center gap-x-2 gap-y-1'>
              <span className='text-lg leading-snug font-semibold'>{first.fullName}</span>
              <span className='text-muted-foreground text-sm'>{categoryLabel(first.category, first.sex)}</span>
              {allPaid && (
                <Badge className='bg-green-100 text-green-900'>
                  Tout est payé · {paidCount} {paidCount > 1 ? 'départs' : 'départ'}
                </Badge>
              )}
              {dueRows.length > 0 && (
                <Badge className='bg-amber-100 text-amber-900'>
                  {due === null ? 'Montant à payer inconnu' : `${formatEuros(due)} à payer`}
                </Badge>
              )}
              {first.clubPaysRegistrations && <Badge className='bg-green-100 text-green-900'>Payé par le club</Badge>}
              {group.activeRows.some((row) => row.carpool) && (
                <Badge className='bg-sky-100 text-sky-900'>
                  <CarIcon />
                  Covoiturage
                </Badge>
              )}
            </span>
            <span className='text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm'>
              <span
                title='Référence de paiement'
                className='bg-background text-foreground rounded border px-1.5 font-mono text-sm font-semibold'
              >
                {group.paymentReference}
              </span>
              {paymentMethods.length > 0 && <span>{paymentMethods.join(', ')}</span>}
              <span aria-hidden>·</span>
              <span>licence {first.licenceNumber}</span>
              {first.contact && (
                <>
                  <span aria-hidden>·</span>
                  <span className='whitespace-nowrap'>{first.contact}</span>
                </>
              )}
              <span aria-hidden>·</span>
              <span className='whitespace-nowrap'>inscrit le {formatDateTime(first.createdAt)}</span>
            </span>
            {/* The archer's own note: it goes in the organizer's file, « Remarques » column. */}
            {first.organizerNote && (
              <span className='flex gap-1.5 text-sm'>
                <InfoIcon className='text-muted-foreground mt-0.5 size-4 shrink-0' />
                <span>
                  <span className='text-muted-foreground'>Pour l’organisateur :</span> {first.organizerNote}
                </span>
              </span>
            )}
          </span>
        </button>
        {showOrganizer && (
          <div className='grid justify-items-start'>
            <Label htmlFor={`organizer-${group.paymentReference}`} className='min-h-10 cursor-pointer font-normal'>
              <Checkbox
                id={`organizer-${group.paymentReference}`}
                checked={organizerPaid}
                onCheckedChange={() => onOrganizerPaid(!organizerPaid)}
              />
              Réglé à l’organisateur
            </Label>
            {notSent > 0 && toSend.length > notSent && (
              <span className='text-sm text-amber-900'>
                {notSent > 1 ? `${notSent} départs payés restent` : '1 départ payé reste'} à régler.
              </span>
            )}
          </div>
        )}
      </header>

      {expanded && (
        <ul className='bg-muted/40 divide-y'>
          {group.rows.map((registration) => (
            <li key={registration.id} className='px-5 py-3'>
              <DepartureRow
                registration={registration}
                onStatus={(status) => onRowStatus(registration, status)}
                onPayment={(paymentStatus) => onRowPayment(registration, paymentStatus)}
                onNote={() => onRowNote(registration)}
                onMove={() => onRowMove(registration)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type DepartureRowProps = {
  registration: AdminRegistrationDto;
  onStatus: (status: RegistrationStatus) => void;
  onPayment: (paymentStatus: PaymentStatus) => void;
  onNote: () => void;
  onMove: () => void;
};

/**
 * One line per départ, in columns that line up from one row to the next: what, status, payment, actions (note,
 * another départ). The note, the credit, the organizer's payment and the last admin go below, only when there are.
 */
function DepartureRow({ registration, onStatus, onPayment, onNote, onMove }: DepartureRowProps) {
  const cancelled = registration.status === 'cancelled';
  const details = [
    BOW_TYPE_LABELS[registration.bowType],
    registration.trispot && 'Trispot',
    registration.distance && `Distances ${DISTANCE_LABELS[registration.distance].toLowerCase()}`,
  ].filter(Boolean);
  const noteLabel = registration.clubNote ? 'Modifier la note' : 'Ajouter une note';

  return (
    <div className={cn('grid gap-x-4 gap-y-1.5', cancelled && 'opacity-70')}>
      <div className='flex flex-wrap items-center gap-x-4 gap-y-2 md:grid md:grid-cols-[minmax(9rem,1fr)_15rem_18rem_2.5rem]'>
        <p className='min-w-0'>
          <span className='font-semibold'>{departureTitle(registration.departure, registration.departureLabel)}</span>
          <span className='text-muted-foreground'> · {details.join(' · ')}</span>
        </p>

        {cancelled ? (
          <StatusBadge status='cancelled' />
        ) : (
          <Select value={registration.status} onValueChange={(value) => onStatus(value as RegistrationStatus)}>
            <SelectTrigger aria-label={`Statut du départ ${registration.departure}`} className='w-60 md:w-full'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {REGISTRATION_STATUSES.map((status) => (
                <SelectItem key={status} value={status} disabled={!canChangeStatus(registration.status, status)}>
                  <StatusDot status={status} />
                  {REGISTRATION_STATUS_LABELS[status]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {/* Open on cancelled départs too: a paid one can still be kept as credit by hand. */}
        <Select value={registration.paymentStatus} onValueChange={(value) => onPayment(value as PaymentStatus)}>
          <SelectTrigger aria-label={`Paiement du départ ${registration.departure}`} className='w-60 md:w-full'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAYMENT_STATUSES.map((paymentStatus) => (
              <SelectItem
                key={paymentStatus}
                value={paymentStatus}
                disabled={!canChangePayment(registration.status, registration.paymentStatus, paymentStatus)}
              >
                <PaymentDot paymentStatus={paymentStatus} />
                {PAYMENT_STATUS_LABELS[paymentStatus]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant='ghost' size='icon' aria-label={`Actions sur le départ ${registration.departure}`}>
              <EllipsisVerticalIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align='end'>
            <DropdownMenuItem onSelect={onNote}>
              <PencilIcon />
              {noteLabel}
            </DropdownMenuItem>
            {!cancelled && (
              <DropdownMenuItem onSelect={onMove}>
                <ArrowLeftRightIcon />
                Changer de départ
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {(registration.clubNote ||
        registration.updatedByName ||
        registration.credit !== null ||
        registration.organizerPaidOn !== null) && (
        <div className='text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-sm'>
          {registration.credit !== null && (
            <p className='text-foreground'>
              {formatEuros(registration.credit)} {registration.credit >= 2 ? 'gardés' : 'gardé'} en avoir
            </p>
          )}
          {registration.clubNote && (
            <p className='text-foreground flex gap-1.5 whitespace-pre-line'>
              <MessageSquareTextIcon className='text-muted-foreground mt-0.5 size-4 shrink-0' />
              {registration.clubNote}
            </p>
          )}
          {/* Secondary: smaller than the rest (the user's choice, 2026-11-06). */}
          {registration.updatedByName && <p className='text-xs'>Modifié par {registration.updatedByName}</p>}
          {registration.organizerPaidOn !== null && (
            <p className='text-xs'>Réglé à l’organisateur le {formatDay(registration.organizerPaidOn)}</p>
          )}
        </div>
      )}
    </div>
  );
}

type NoteDialogProps = {
  registration: AdminRegistrationDto;
  onClose: () => void;
  onSave: (clubNote: string | null) => Promise<void>;
};

/** The note is shown to the archer in "Mon suivi". */
function NoteDialog({ registration, onClose, onSave }: NoteDialogProps) {
  const [note, setNote] = useState(registration.clubNote ?? '');

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form
          className='grid gap-4'
          onSubmit={(event) => {
            event.preventDefault();
            void onSave(note.trim() || null);
          }}
        >
          <DialogHeader>
            <DialogTitle>Note du club</DialogTitle>
            <DialogDescription>
              {registration.fullName}, départ {registration.departure}. L'archer voit cette note dans « Mon suivi ».
            </DialogDescription>
          </DialogHeader>
          <div className='grid gap-2'>
            <Label htmlFor='club-note'>Note</Label>
            <Input
              id='club-note'
              value={note}
              maxLength={MAX_CLUB_NOTE_LENGTH}
              onChange={(event) => setNote(event.target.value)}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              Annuler
            </Button>
            <Button type='submit'>Enregistrer</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type CreditDialogProps = {
  registration: AdminRegistrationDto;
  /** What the départ is worth from the mandate's prices (`heldDepartureValue`); `null` when none fits. */
  suggested: number | null;
  onClose: () => void;
  onSave: (credit: number) => Promise<void>;
};

/** « Gardé en avoir »: the money of a paid départ that ended stays at the club, for the archer's next registrations. */
function CreditDialog({ registration, suggested, onClose, onSave }: CreditDialogProps) {
  const [amount, setAmount] = useState(suggested === null ? '' : String(suggested).replace('.', ','));
  const value = Number(amount.trim().replace(',', '.'));
  // Euros and cents, nothing smaller: 6,5 or 6,50 but not 6,505.
  const valid = amount.trim() !== '' && value > 0 && Math.abs(Math.round(value * 100) - value * 100) < 1e-6;
  const They = registration.sex === 'female' ? 'Elle' : 'Il';

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form
          className='grid gap-4'
          onSubmit={(event) => {
            event.preventDefault();
            if (valid) void onSave(value);
          }}
        >
          <DialogHeader>
            <DialogTitle>Garder ce départ en avoir ?</DialogTitle>
            <DialogDescription>
              Le départ {registration.departure} de {registration.fullName} était payé : le club garde la somme en
              avoir. {They} pourra s'en servir pour payer une prochaine inscription, depuis le formulaire.
            </DialogDescription>
          </DialogHeader>
          <div className='grid gap-2'>
            <Label htmlFor='credit-amount'>Montant gardé en avoir, en euros</Label>
            <Input
              id='credit-amount'
              inputMode='decimal'
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className='w-32'
              autoFocus
            />
            <p className='text-muted-foreground text-sm'>
              {suggested === null
                ? "Le mandat ne donne pas de prix pour ce départ : indiquez la somme que l'archer a payée pour lui."
                : 'Calculé à partir des tarifs du mandat. Corrigez-le si l’archer a payé une autre somme.'}
            </p>
          </div>
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              Annuler
            </Button>
            <Button type='submit' disabled={!valid}>
              Garder en avoir
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type DepartureDialogProps = {
  registration: AdminRegistrationDto;
  options: DepartureOption[];
  /** The archer's other active départs: not offered. */
  taken: number[];
  onClose: () => void;
  onSave: (departure: number) => Promise<void>;
};

/**
 * Puts the archer on another départ (asked by Loïc, 2026-11-14), for example when theirs was full and they accepted
 * another. Status, payment and note stay as they are.
 */
function DepartureDialog({ registration, options, taken, onClose, onSave }: DepartureDialogProps) {
  const [departure, setDeparture] = useState(String(registration.departure));
  const changed = Number(departure) !== registration.departure;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form
          className='grid gap-4'
          onSubmit={(event) => {
            event.preventDefault();
            if (changed) void onSave(Number(departure));
          }}
        >
          <DialogHeader>
            <DialogTitle>Changer de départ</DialogTitle>
            <DialogDescription>
              {registration.fullName} est inscrit{registration.sex === 'female' ? 'e' : ''} sur le «{'\u00a0'}
              {departureTitle(registration.departure, registration.departureLabel)}
              {'\u00a0'}». Le statut et le paiement ne changent pas.
            </DialogDescription>
          </DialogHeader>
          <RadioGroup value={departure} onValueChange={setDeparture} className='grid gap-1'>
            {options.map(({ number, name, details }) => {
              const isTaken = taken.includes(number);
              return (
                <Label
                  key={number}
                  htmlFor={`move-${number}`}
                  className={cn(
                    'hover:bg-muted min-h-10 items-start rounded-md px-1 py-1.5 font-normal [&>button]:mt-0.5',
                    isTaken ? 'text-muted-foreground cursor-not-allowed' : 'cursor-pointer',
                  )}
                >
                  <RadioGroupItem id={`move-${number}`} value={String(number)} disabled={isTaken} />
                  <span>
                    <span className='font-medium'>
                      {departureTitle(number, name === `Départ ${number}` ? null : name)}
                    </span>
                    {details && <span className='text-muted-foreground'> · {details}</span>}
                    {isTaken && <span> · déjà inscrit{registration.sex === 'female' ? 'e' : ''}</span>}
                  </span>
                </Label>
              );
            })}
          </RadioGroup>
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              Annuler
            </Button>
            <Button type='submit' disabled={!changed}>
              Changer de départ
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
