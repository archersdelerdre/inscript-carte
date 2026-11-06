import { DISCIPLINE_LABELS, type CompetitionDto } from '@inscript-carte/shared';
import {
  CalendarCheckIcon,
  CalendarXIcon,
  ExternalLinkIcon,
  FileTextIcon,
  HourglassIcon,
  InfoIcon,
  LocateFixedIcon,
  MapPinIcon,
  UsersIcon,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatDateRange, formatDay, splitDay, todayInParis } from '@/lib/dates';
import { useRegistrationActions } from '@/registrations/registration-actions';

import { FOAM_TARGETS_BADGE, PARA_TIR_BADGE } from './badges';
import { DISCIPLINE_COLORS } from './disciplines';
import { rhythmBadgeClass } from './rhythms';

type CardProps = {
  competition: CompetitionDto;
  onShowOnMap: () => void;
};

/** List card, laid out like a real-estate listing: a date block in the discipline color stands in for the photo. */
export function CompetitionCard({ competition, onShowOnMap }: CardProps) {
  const start = splitDay(competition.startDate);

  return (
    <Card className='flex-row gap-0 py-0 transition-shadow hover:shadow-md'>
      <div
        className='flex w-20 shrink-0 flex-col items-center justify-center gap-1 p-2 text-center text-white'
        style={{ backgroundColor: DISCIPLINE_COLORS[competition.discipline] }}
      >
        <span className='text-3xl leading-none font-semibold'>{start.day}</span>
        <span className='text-sm uppercase'>{start.month}</span>
        {competition.endDate !== competition.startDate && (
          <span className='text-sm'>au {formatDay(competition.endDate)}</span>
        )}
      </div>
      <div className='flex min-w-0 flex-1 flex-col gap-2 p-3.5'>
        <div className='grid gap-0.5'>
          <Heading competition={competition} />
          <p className='text-muted-foreground text-sm'>
            {DISCIPLINE_LABELS[competition.discipline]}
            {competition.organizerClub && ` · ${competition.organizerClub}`}
          </p>
        </div>
        <Place competition={competition} onShowOnMap={onShowOnMap} />
        <Deadline competition={competition} />
        <div className='flex flex-wrap items-center gap-x-5'>
          <Links competition={competition} />
        </div>
        <Actions competition={competition} />
      </div>
    </Card>
  );
}

/** Compact version for map popups, where the town is already the popup title. */
export function CompetitionPopupItem({ competition }: { competition: CompetitionDto }) {
  return (
    <div
      className='flex flex-col gap-1.5 border-l-4 py-0.5 pl-3'
      style={{ borderLeftColor: DISCIPLINE_COLORS[competition.discipline] }}
    >
      <Heading competition={competition} />
      <p>{formatDateRange(competition.startDate, competition.endDate)}</p>
      <p className='text-muted-foreground'>
        {DISCIPLINE_LABELS[competition.discipline]}
        {competition.organizerClub && ` · ${competition.organizerClub}`}
      </p>
      <Deadline competition={competition} />
      <div className='flex flex-wrap gap-x-5'>
        <Links competition={competition} />
      </div>
      <Actions competition={competition} />
    </div>
  );
}

/** The badges always on their own line under the title, never beside it: the same place on every card. */
function Heading({ competition }: { competition: CompetitionDto }) {
  const hasBadges =
    competition.hasParaTir || competition.hasFoamTargets || competition.rhythms.length > 0 || competition.isPostponed;
  return (
    <div className='grid gap-1.5'>
      <h3 className='leading-snug font-semibold'>{competition.title}</h3>
      {hasBadges && (
        <div className='flex flex-wrap items-center gap-1.5'>
          {competition.isPostponed && <Badge className='bg-red-700 text-white'>Reporté</Badge>}
          {competition.hasParaTir && <Badge className={PARA_TIR_BADGE}>Para-tir</Badge>}
          {competition.hasFoamTargets && <Badge className={FOAM_TARGETS_BADGE}>Cibles mousses</Badge>}
          {competition.rhythms.map((rhythm) => (
            <Badge key={rhythm} className={rhythmBadgeClass(rhythm)}>
              Rythme {rhythm}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}

function Place({ competition, onShowOnMap }: { competition: CompetitionDto; onShowOnMap: () => void }) {
  return (
    // Icon rows share one grid: 18 px icon + 8 px gap, so every text starts at the same place.
    <div className='flex min-w-0 items-center gap-2'>
      <MapPinIcon className='text-muted-foreground size-4.5 shrink-0' />
      <span className='truncate'>{competition.town}</span>
      {/* Negative margins keep the 40 px tap target without making the line taller. On phones the icon alone, so
          long town names stay readable (asked 2026-10-10); the words stay for screen readers and as a tooltip. */}
      <Button
        variant='link'
        className='-my-2 size-10 shrink-0 px-0 sm:w-auto sm:px-2'
        onClick={onShowOnMap}
        title='Voir sur la carte'
      >
        <LocateFixedIcon />
        <span className='sr-only sm:not-sr-only'>Voir sur la carte</span>
      </Button>
    </div>
  );
}

function Deadline({ competition }: { competition: CompetitionDto }) {
  // Made to stand out (asked by a member): the date shown may no longer be the right one.
  if (competition.isPostponed) {
    return (
      <p role='note' className='rounded-md border border-red-300 bg-red-50 px-3 py-2 font-semibold text-red-900'>
        Ce concours est reporté. Les inscriptions par le club reprendront quand la nouvelle date sera connue.
      </p>
    );
  }
  // One short line with an icon, in the same column as the town: the state is seen before it is read.
  if (competition.clubRegistrationDeadline < todayInParis()) {
    return (
      <>
        <p className='text-muted-foreground flex gap-2 text-sm'>
          <CalendarXIcon className='size-4.5 shrink-0' />
          Le club ne prend plus d'inscription : voyez directement avec l'organisateur.
        </p>
        {/* The organizer may still take registrations there (asked 2026-11-06). */}
        {competition.inscriptarcUrl && <InscriptarcLine url={competition.inscriptarcUrl} also={false} />}
      </>
    );
  }
  if (!competition.mandateUrl) {
    return (
      <p className='flex gap-2 text-sm text-amber-900'>
        <HourglassIcon className='size-4.5 shrink-0' />
        Le club prendra les inscriptions dès que le mandat sera publié.
      </p>
    );
  }
  return (
    <>
      <p className='flex gap-2 text-sm text-green-900'>
        <CalendarCheckIcon className='size-4.5 shrink-0' />
        <span>
          Inscription par le club jusqu'au{' '}
          <strong className='font-semibold whitespace-nowrap'>{formatDay(competition.clubRegistrationDeadline)}</strong>
        </span>
      </p>
      {competition.inscriptarcUrl && <InscriptarcLine url={competition.inscriptarcUrl} also />}
    </>
  );
}

/** One quiet line, never put forward (the user's choice): it wraps on phones, a cut line hid the link. */
function InscriptarcLine({ url, also }: { url: string; also: boolean }) {
  return (
    <p className='flex gap-2 text-sm text-sky-900'>
      <InfoIcon className='size-4.5 shrink-0' />
      <span>
        {also ? 'Inscription possible aussi sur ' : 'Inscription possible sur '}
        <a href={url} target='_blank' rel='noopener' className='font-medium underline'>
          Inscript'Arc
        </a>
      </span>
    </p>
  );
}

/** The count lives in the button (one archer on several départs counts once). */
function registrantsLabel(count: number): string {
  if (count === 0) return 'Aucun inscrit';
  return count > 1 ? `Voir les ${count} inscrits` : 'Voir 1 inscrit';
}

/** Bottom right of the card: the club registration actions. */
function Actions({ competition }: { competition: CompetitionDto }) {
  const { register, showRegistrants } = useRegistrationActions();
  // Same rule as the server: no registration before the mandate is out.
  const open =
    !competition.isPostponed &&
    competition.mandateUrl !== null &&
    competition.clubRegistrationDeadline >= todayInParis();
  const hasRegistrants = competition.clubArcherCount > 0;
  // Nothing to see and nothing to do: no buttons at all.
  if (!open && !hasRegistrants) return null;
  return (
    // Equal widths across the text column: both edges line up with the lines above.
    <div className='mt-1 flex gap-2 *:flex-1'>
      {/* Kept but disabled (ghost) when nobody is registered: a hidden button left an odd empty space. */}
      <Button
        variant={hasRegistrants ? 'outline' : 'ghost'}
        disabled={!hasRegistrants}
        onClick={() => showRegistrants(competition)}
      >
        <UsersIcon />
        {registrantsLabel(competition.clubArcherCount)}
      </Button>
      {open && <Button onClick={() => register(competition)}>S'inscrire</Button>}
    </div>
  );
}

function Links({ competition }: { competition: CompetitionDto }) {
  return (
    <>
      {competition.mandateUrl && (
        <Button variant='link' className='border-0 px-0' asChild>
          <a href={competition.mandateUrl} target='_blank' rel='noopener'>
            <FileTextIcon />
            Mandat (PDF)
          </a>
        </Button>
      )}
      <Button variant='link' className='text-muted-foreground border-0 px-0' asChild>
        <a href={`https://www.ffta.fr/epreuve/${competition.id}`} target='_blank' rel='noopener'>
          <ExternalLinkIcon />
          Détail FFTA
        </a>
      </Button>
    </>
  );
}
