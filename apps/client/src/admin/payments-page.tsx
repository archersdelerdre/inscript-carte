import {
  API_ROUTES,
  PAYMENT_METHOD_LABELS,
  type ArcherAmountsDueDto,
  type ListAmountsDueResponse,
} from '@inscript-carte/shared';
import { SearchIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { formatDateRange } from '@/lib/dates';
import { formatEuros } from '@/lib/euros';
import { matchesSearch } from '@/lib/search';
import { ERROR_MESSAGES } from '@/registrations/messages';

type Props = {
  /** Opens the competition's registrations, where the départs are marked paid. */
  onOpenCompetition: (competitionId: string) => void;
  onSessionExpired: () => void;
};

/**
 * What each archer still owes the club, every competition together (asked by Loïc, 2026-11-06): the biggest total
 * first. Read only: the payment is marked on the competition's page.
 */
export function PaymentsPage({ onOpenCompetition, onSessionExpired }: Props) {
  const [archers, setArchers] = useState<ArcherAmountsDueDto[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    void api<ListAmountsDueResponse>(API_ROUTES.adminAmountsDue).then((result) => {
      if (result.ok) return setArchers(result.data.archers);
      if (result.error === 'admin_sign_in_required') return onSessionExpired();
      setMessage(ERROR_MESSAGES[result.error]);
    });
  }, [onSessionExpired]);

  const shown = (archers ?? []).filter((archer) =>
    matchesSearch(
      query,
      `${archer.fullName} ${archer.licenceNumber} ${archer.competitions.map((c) => c.paymentReference).join(' ')}`,
    ),
  );
  const total = (archers ?? []).reduce((sum, archer) => sum + archer.total, 0);

  return (
    <main className='mx-auto grid w-full max-w-3xl content-start gap-4 p-4 md:p-8'>
      <header className='grid gap-1'>
        <h1 className='text-xl font-semibold tracking-tight'>Paiements</h1>
        {archers && archers.length > 0 && (
          <p>
            {archers.length > 1 ? `${archers.length} archers doivent` : '1 archer doit'}{' '}
            <strong>{formatEuros(Math.round(total * 100) / 100)}</strong> au club, tous concours confondus.
          </p>
        )}
      </header>

      {message && (
        <p role='alert' className='rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900'>
          {message}
        </p>
      )}
      {archers === null && !message && <p className='text-muted-foreground'>Chargement…</p>}
      {archers?.length === 0 && <p className='text-muted-foreground'>Aucun archer n'a de départ à payer.</p>}

      {archers && archers.length > 0 && (
        <>
          <div className='relative'>
            <SearchIcon className='text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4.5 -translate-y-1/2' />
            <Input
              type='search'
              aria-label='Chercher un archer'
              placeholder='Nom, licence ou référence'
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className='pl-10'
            />
          </div>
          {shown.length === 0 && <p className='text-muted-foreground'>Aucun archer ne correspond à cette recherche.</p>}
          <ul className='grid gap-4'>
            {shown.map((archer) => (
              <li key={archer.licenceNumber}>
                <ArcherCard archer={archer} onOpenCompetition={onOpenCompetition} />
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}

function ArcherCard({
  archer,
  onOpenCompetition,
}: {
  archer: ArcherAmountsDueDto;
  onOpenCompetition: (competitionId: string) => void;
}) {
  const unknown = archer.competitions.some(({ amount }) => amount === null);
  return (
    <section className='bg-card overflow-hidden rounded-xl border shadow-sm'>
      <header className='flex flex-wrap items-center gap-x-2 gap-y-1 border-b px-5 py-4'>
        <span className='text-lg leading-snug font-semibold'>{archer.fullName}</span>
        {archer.total > 0 && <Badge className='bg-amber-100 text-amber-900'>{formatEuros(archer.total)} à payer</Badge>}
        {unknown && <Badge className='bg-amber-100 text-amber-900'>Montant inconnu pour un concours</Badge>}
      </header>
      <ul className='bg-muted/40 divide-y'>
        {archer.competitions.map((due) => (
          <li
            key={due.paymentReference}
            className='flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3'
          >
            <div className='grid min-w-0 gap-0.5'>
              <a
                href={`/admin/inscriptions/${encodeURIComponent(due.competitionId)}`}
                className='font-medium underline-offset-4 hover:underline'
                onClick={(event) => {
                  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  onOpenCompetition(due.competitionId);
                }}
              >
                {due.title}
              </a>
              <span className='text-muted-foreground flex flex-wrap items-center gap-x-1.5 text-sm'>
                <span>{formatDateRange(due.startDate, due.endDate)}</span>
                <span aria-hidden>·</span>
                <span className='bg-background text-foreground rounded border px-1.5 font-mono font-semibold'>
                  {due.paymentReference}
                </span>
                <span>
                  {due.toPayCount} {due.toPayCount > 1 ? 'départs' : 'départ'}
                  {due.paymentMethod && ` · ${PAYMENT_METHOD_LABELS[due.paymentMethod]}`}
                </span>
              </span>
            </div>
            <span className='font-semibold whitespace-nowrap'>
              {due.amount === null ? 'Montant inconnu' : formatEuros(due.amount)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
