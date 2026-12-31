import {
  ageCategory,
  apiPath,
  API_ROUTES,
  BOW_TYPE_LABELS,
  BOW_TYPES,
  categoryLabel,
  DISTANCE_LABELS,
  DISTANCES,
  MAX_ORGANIZER_NOTE_LENGTH,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  type BowType,
  type CompetitionDto,
  type Distance,
  type PaymentMethod,
  type ListMyRegistrationsResponse,
  type RegistrationCreatedResponse,
  type RegistrationRequest,
  type SignedInArcher,
} from '@inscript-carte/shared';
import { CheckIcon, ChevronRightIcon, FileTextIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useSession } from '@/auth/session';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { api } from '@/lib/api';
import { formatDateRange, formatDay } from '@/lib/dates';
import { formatEuros } from '@/lib/euros';
import { cn } from '@/lib/utils';

import { AddToCalendarButton } from './add-to-calendar-button';
import { competitionEvents } from './calendar';
import { departureOptions } from './departures';
import { departuresPhrase, ERROR_MESSAGES, PAYMENT_METHOD_PHRASES } from './messages';

/** Remembered on the device so the next registration is pre-filled ("never ask twice"). */
const STORAGE = {
  bowType: 'registration.bowType',
  contact: 'registration.contact',
  paymentMethod: 'registration.paymentMethod',
} as const;

type Props = {
  competition: CompetitionDto;
  archer: SignedInArcher;
  onClose: () => void;
  onRegistered: () => void;
};

export function RegistrationFormDialog({ competition, archer, onClose, onRegistered }: Props) {
  const { sessionExpired, setOrganizerNote } = useSession();
  const [departures, setDepartures] = useState<string[]>([]);
  const [taken, setTaken] = useState<number[]>([]);
  const [bowType, setBowType] = useState<BowType>(
    () => BOW_TYPES.find((value) => value === localStorage.getItem(STORAGE.bowType)) ?? 'classique',
  );
  /** Rare case: a different bow on some départs. `null` = the same bow everywhere (the usual case). */
  const [bowByDeparture, setBowByDeparture] = useState<Record<string, BowType> | null>(null);
  const [distance, setDistance] = useState<Distance | ''>('');
  const [trispot, setTrispot] = useState(false);
  // Not remembered on the device (it depends on each competition); ticked again below for another départ of the
  // same competition.
  const [carpool, setCarpool] = useState(false);
  const [contact, setContact] = useState(() => localStorage.getItem(STORAGE.contact) ?? '');
  // « Avoir » is never remembered: the credit may be spent by the next time.
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>(
    () =>
      PAYMENT_METHODS.find((value) => value !== 'credit' && value === localStorage.getItem(STORAGE.paymentMethod)) ??
      '',
  );
  /** The archer's credit, in euros: « Avec mon avoir » is offered only when there is some. */
  const [credit, setCredit] = useState(0);
  // From the archer's profile: shown again at each registration, to keep or change.
  const [organizerNote, setNote] = useState(archer.organizerNote ?? '');
  const [message, setMessage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [created, setCreated] = useState<RegistrationCreatedResponse | null>(null);

  const isExterieur = competition.discipline === 'exterieur';
  const clubPays = archer.clubPaysRegistrations;
  // Only opened for members the club pays for: the others book on Inscript'Arc themselves.
  const { inscriptarcUrl } = competition;
  const submitLabel = inscriptarcUrl ? 'Envoyer ma demande' : 'Envoyer mon inscription';
  const category = categoryLabel(ageCategory(archer.birthYear, competition.startDate), archer.sex);
  const options = departureOptions(competition);
  const fromMandate = competition.departures !== null;
  const nameOf = (departure: string) => options.find(({ number }) => String(number) === departure)?.name ?? departure;
  const sortedDepartures = departures.toSorted((a, b) => Number(a) - Number(b));
  const bowPerDeparture = bowByDeparture !== null && departures.length >= 2;
  const bowFor = (departure: string) => (bowPerDeparture ? (bowByDeparture[departure] ?? bowType) : bowType);

  // Départs this archer already has: shown as taken instead of failing on submit. Covoiturage is ticked again if
  // they already said yes for this competition: the archer is the same person for every départ.
  useEffect(() => {
    void api<ListMyRegistrationsResponse>(API_ROUTES.myRegistrations).then((result) => {
      if (!result.ok) return;
      // "Mon suivi" only lists active départs.
      const mine = result.data.registrations.filter((registration) => registration.competitionId === competition.id);
      setTaken(mine.map((registration) => registration.departure));
      if (mine.some((registration) => registration.carpool)) setCarpool(true);
      setCredit(result.data.credit);
    });
  }, [competition.id]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const missing = [
      departures.length === 0 && 'le ou les départs',
      isExterieur && !distance && 'les distances',
      !clubPays && !paymentMethod && 'le mode de paiement',
    ].filter(Boolean);
    if (missing.length > 0) return setMessage(`Merci d'indiquer : ${missing.join(', ')}.`);

    setSending(true);
    const request: RegistrationRequest = {
      departures: sortedDepartures.map((departure) => ({ departure: Number(departure), bowType: bowFor(departure) })),
      trispot,
      carpool,
      distance: isExterieur && distance ? distance : null,
      contact: contact.trim() || null,
      paymentMethod: clubPays || !paymentMethod ? null : paymentMethod,
      organizerNote: organizerNote.trim() || null,
    };
    const result = await api<RegistrationCreatedResponse>(
      apiPath(API_ROUTES.competitionRegistrations, { competitionId: competition.id }),
      { method: 'POST', body: request },
    );
    setSending(false);
    if (!result.ok) {
      if (result.error === 'not_signed_in') sessionExpired();
      return setMessage(ERROR_MESSAGES[result.error]);
    }
    localStorage.setItem(STORAGE.bowType, bowType);
    localStorage.setItem(STORAGE.contact, contact.trim());
    if (!clubPays && paymentMethod && paymentMethod !== 'credit')
      localStorage.setItem(STORAGE.paymentMethod, paymentMethod);
    setOrganizerNote(organizerNote.trim().replaceAll(/\s+/g, ' ') || null);
    setCreated(result.data);
    onRegistered();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {inscriptarcUrl ? "Demande d'inscription par le club" : "S'inscrire"} : {competition.title}
          </DialogTitle>
          {/* No final period after the deadline: the short month already ends with one ("9 oct."). */}
          <DialogDescription>
            {formatDateRange(competition.startDate, competition.endDate)}, {competition.town}. Inscription par le club
            jusqu'au {formatDay(competition.clubRegistrationDeadline)}
          </DialogDescription>
        </DialogHeader>

        {created ? (
          <>
            <div role='status' className='grid gap-2 rounded-md bg-green-50 px-4 py-3 text-green-950'>
              {inscriptarcUrl ? (
                <>
                  <p className='font-semibold'>Demande reçue par le club ({departuresPhrase(created.departures)}).</p>
                  <p>
                    Le club s'occupe de la réservation et du paiement : ne réservez pas aussi de votre côté. Votre place
                    n'est pas garantie tant que l'organisateur ne l'a pas confirmée.
                  </p>
                  <p>Vous pourrez suivre votre demande et retrouver sa référence dans « Mon suivi ».</p>
                </>
              ) : (
                <>
                  <p className='font-semibold'>
                    {created.departures.length > 1 ? 'Inscriptions enregistrées' : 'Inscription enregistrée'} (
                    {departuresPhrase(created.departures)}).
                  </p>
                  <PaymentSentence created={created} paymentMethod={paymentMethod} />
                  <p>Vous retrouverez cette inscription et sa référence dans « Mon suivi ».</p>
                </>
              )}
            </div>
            <DialogFooter>
              <AddToCalendarButton
                events={competitionEvents({
                  title: competition.title,
                  town: competition.town,
                  startDate: competition.startDate,
                  endDate: competition.endDate,
                  departures: created.departures.map((number) => ({
                    number,
                    mandate: competition.departures?.[number - 1] ?? null,
                  })),
                })}
                uid={`${competition.id}-${created.paymentReference}@inscript-carte`}
              />
              <Button onClick={onClose}>Fermer</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit} className='grid gap-5' noValidate>
            {inscriptarcUrl && (
              <div role='note' className='grid gap-2 rounded-md bg-sky-50 px-3 py-2 text-sky-900'>
                <p>
                  Avec cette demande, le club s'occupe de la réservation et du paiement. Votre place n'est pas garantie
                  tant que l'organisateur ne l'a pas confirmée : vous pourrez suivre votre demande dans « Mon suivi ».
                </p>
                <p>
                  Vous préférez vous en occuper vous-même ? Réservez et payez sur{' '}
                  <a href={inscriptarcUrl} target='_blank' rel='noopener' className='font-medium underline'>
                    la page Inscript'Arc du concours
                  </a>
                  , puis demandez le remboursement au club, en dehors de l'application. Dans ce cas, n'envoyez pas de
                  demande ici.
                </p>
              </div>
            )}
            <p className='bg-muted rounded-md px-3 py-2'>
              {archer.fullName} · <span className='text-muted-foreground'>Catégorie</span> {category}
            </p>

            <fieldset className='grid gap-2'>
              <legend className='mb-2 flex items-baseline gap-3 font-medium'>
                Départ(s) souhaité(s)
                {competition.mandateUrl && (
                  <a
                    href={competition.mandateUrl}
                    target='_blank'
                    rel='noopener'
                    className='text-muted-foreground inline-flex items-center gap-1 self-center text-sm font-normal underline'
                  >
                    <FileTextIcon className='size-4' aria-hidden />
                    Mandat
                  </a>
                )}
              </legend>
              <ToggleGroup
                type='multiple'
                variant='outline'
                value={departures}
                onValueChange={setDepartures}
                className={cn(fromMandate ? 'grid grid-cols-1 gap-2 sm:grid-cols-2' : 'flex-wrap')}
              >
                {options.map(({ number, name, details }) => (
                  <ToggleGroupItem
                    key={number}
                    value={String(number)}
                    disabled={taken.includes(number)}
                    aria-label={details ? `${name}, ${details}` : name}
                    className={cn(
                      'border-input data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground',
                      fromMandate
                        ? 'h-auto min-h-14 min-w-0 justify-start gap-2 px-3 py-2 text-left whitespace-normal'
                        : 'min-w-12',
                    )}
                  >
                    {departures.includes(String(number)) && <CheckIcon />}
                    {fromMandate ? (
                      <span className='grid'>
                        <span className='text-base font-medium'>{name}</span>
                        {details && <span className='text-sm font-normal'>{details}</span>}
                      </span>
                    ) : (
                      number
                    )}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <p className='text-muted-foreground text-sm'>
                {/* A request may still be waiting, or have been refused by the organizer. */}
                {taken.length > 0 &&
                  (inscriptarcUrl
                    ? `Vous avez déjà envoyé une demande au club (${departuresPhrase(taken)}). `
                    : `Vous êtes déjà inscrit${archer.sex === 'female' ? 'e' : ''} (${departuresPhrase(taken)}). `)}
                {fromMandate && 'Départs et horaires repris du mandat.'}
                {!fromMandate && !competition.mandateUrl && 'Le mandat n’est pas encore publié. '}
                {!fromMandate &&
                  `Le nombre de départs n’est pas encore connu : une ${inscriptarcUrl ? 'demande pour' : 'inscription sur'} un départ qui n’existe pas pourra être annulée.`}
              </p>
            </fieldset>

            {bowPerDeparture ? (
              <fieldset className='grid gap-2'>
                <legend className='mb-1 font-medium'>Arc pour chaque départ</legend>
                {sortedDepartures.map((departure) => (
                  <div key={departure} className='flex items-center justify-between gap-3'>
                    <span>{nameOf(departure)}</span>
                    <Select
                      value={bowFor(departure)}
                      onValueChange={(value) => setBowByDeparture({ ...bowByDeparture, [departure]: value as BowType })}
                    >
                      <SelectTrigger aria-label={`Arc pour : ${nameOf(departure)}`} className='w-48'>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {BOW_TYPES.map((value) => (
                          <SelectItem key={value} value={value}>
                            {BOW_TYPE_LABELS[value]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
                <Button
                  type='button'
                  variant='link'
                  className='text-muted-foreground w-fit border-0 px-0'
                  onClick={() => setBowByDeparture(null)}
                >
                  Même arc pour tous les départs
                </Button>
              </fieldset>
            ) : (
              <div className='grid gap-1'>
                <ChoiceGroup
                  legend='Arc'
                  name='bow-type'
                  value={bowType}
                  onChange={(value) => setBowType(value as BowType)}
                  options={BOW_TYPES.map((value) => [value, BOW_TYPE_LABELS[value]])}
                />
                {departures.length >= 2 && (
                  <Button
                    type='button'
                    variant='link'
                    className='text-muted-foreground w-fit border-0 px-0'
                    onClick={() =>
                      setBowByDeparture(Object.fromEntries(departures.map((departure) => [departure, bowType])))
                    }
                  >
                    Un arc différent selon le départ ?
                  </Button>
                )}
              </div>
            )}

            {isExterieur && (
              <ChoiceGroup
                legend='Distances'
                name='distance'
                value={distance}
                onChange={(value) => setDistance(value as Distance)}
                options={DISTANCES.map((value) => [value, DISTANCE_LABELS[value]])}
              />
            )}

            <Label htmlFor='trispot' className='min-h-10 cursor-pointer'>
              <Checkbox id='trispot' checked={trispot} onCheckedChange={(checked) => setTrispot(checked === true)} />
              Je souhaite tirer sur trispot
            </Label>

            <Label htmlFor='carpool' className='min-h-10 cursor-pointer'>
              <Checkbox id='carpool' checked={carpool} onCheckedChange={(checked) => setCarpool(checked === true)} />
              Je suis intéressé(e) par un covoiturage depuis le club
            </Label>

            {!clubPays && (
              <div className='grid gap-2'>
                <Label htmlFor='payment-method'>Mode de paiement</Label>
                <Select value={paymentMethod} onValueChange={(value) => setPaymentMethod(value as PaymentMethod)}>
                  <SelectTrigger id='payment-method' className='w-full'>
                    <SelectValue placeholder='Choisir…' />
                  </SelectTrigger>
                  <SelectContent>
                    {PAYMENT_METHODS.filter((value) => value !== 'credit' || credit > 0).map((value) => (
                      <SelectItem key={value} value={value}>
                        {value === 'credit' ? `Avec mon avoir (${formatEuros(credit)})` : PAYMENT_METHOD_LABELS[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {paymentMethod === 'credit' && (
                  <p className='text-muted-foreground text-sm'>
                    Le prix de ce concours sera pris sur votre avoir, s'il suffit.
                  </p>
                )}
              </div>
            )}

            {/* Optional, rarely changed (both are remembered): out of the way, as asked 2026-11-14. */}
            <details className='group grid'>
              <summary className='hover:bg-muted -mx-1 flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-md px-1 font-medium [&::-webkit-details-marker]:hidden'>
                <ChevronRightIcon className='text-muted-foreground size-4.5 shrink-0 transition-transform group-open:rotate-90' />
                <span>
                  Informations supplémentaires <span className='text-muted-foreground font-normal'>(facultatives)</span>
                </span>
              </summary>
              <div className='grid gap-5 pt-3'>
                <div className='grid gap-2'>
                  <Label htmlFor='contact'>Téléphone ou e-mail</Label>
                  <Input
                    id='contact'
                    value={contact}
                    onChange={(event) => setContact(event.target.value)}
                    autoComplete='tel'
                    maxLength={200}
                  />
                </div>
                <div className='grid gap-2'>
                  <Label htmlFor='organizer-note'>Information pour les organisateurs</Label>
                  <Textarea
                    id='organizer-note'
                    value={organizerNote}
                    onChange={(event) => setNote(event.target.value)}
                    maxLength={MAX_ORGANIZER_NOTE_LENGTH}
                    rows={2}
                    aria-describedby='organizer-note-help'
                  />
                  <p id='organizer-note-help' className='text-muted-foreground text-sm'>
                    Par exemple un handicap, un fauteuil ou un besoin d'accompagnement. Elle est gardée pour vos
                    prochaines inscriptions ; seuls les responsables du club et les organisateurs la voient.
                  </p>
                </div>
              </div>
            </details>

            {message && (
              <p role='alert' className='rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900'>
                {message}
              </p>
            )}
            <DialogFooter>
              <Button type='button' variant='outline' onClick={onClose}>
                Annuler
              </Button>
              <Button type='submit' disabled={sending}>
                {sending ? 'Envoi…' : submitLabel}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** What the archer has to pay once registered: nothing (the club or the credit pays), or the amount and how. */
function PaymentSentence({
  created,
  paymentMethod,
}: {
  created: RegistrationCreatedResponse;
  paymentMethod: PaymentMethod | '';
}) {
  if (created.paymentStatus === 'nothing_due') {
    return <p>Le club prend en charge cette inscription : vous n'avez rien à régler.</p>;
  }
  if (created.creditUsed !== null) {
    return (
      <p>
        <strong>{formatEuros(created.creditUsed)}</strong> {created.creditUsed >= 2 ? 'ont été pris' : 'a été pris'} sur
        votre avoir pour ce concours : vous n'avez rien d'autre à régler.
      </p>
    );
  }
  return (
    <p>
      À régler au club
      {created.amountDue !== null && (
        <>
          {' '}
          pour ce concours : <strong>{formatEuros(created.amountDue)}</strong>,
        </>
      )}{' '}
      avant le {formatDay(created.paymentDeadline)}
      {paymentMethod && `, ${PAYMENT_METHOD_PHRASES[paymentMethod]}`}, en indiquant la référence{' '}
      <strong className='whitespace-nowrap'>{created.paymentReference}</strong>.
    </p>
  );
}

type ChoiceGroupProps = {
  legend: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: [value: string, label: string][];
};

/** Radio buttons whose whole row is clickable (40 px tall). */
function ChoiceGroup({ legend, name, value, onChange, options }: ChoiceGroupProps) {
  return (
    <fieldset className='grid gap-1'>
      <legend className='mb-1 font-medium'>{legend}</legend>
      <RadioGroup value={value} onValueChange={onChange} className='grid gap-0 sm:grid-cols-2'>
        {options.map(([optionValue, label]) => (
          <Label
            key={optionValue}
            htmlFor={`${name}-${optionValue}`}
            className='hover:bg-muted min-h-10 cursor-pointer rounded-md px-1 font-normal'
          >
            <RadioGroupItem id={`${name}-${optionValue}`} value={optionValue} />
            {label}
          </Label>
        ))}
      </RadioGroup>
    </fieldset>
  );
}
