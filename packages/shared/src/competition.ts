import { DISCIPLINE_LABELS, type Discipline } from './discipline.ts';

export const COMPETITION_STATUSES = ['scheduled', 'postponed', 'cancelled'] as const;
export type CompetitionStatus = (typeof COMPETITION_STATUSES)[number];

/** "Concours" is masculine. */
export const COMPETITION_STATUS_LABELS: Record<CompetitionStatus, string> = {
  scheduled: 'Prévu',
  postponed: 'Reporté',
  cancelled: 'Annulé',
};

/**
 * Words that only say the kind of shooting, the distance or filler. A title made of nothing else ("Concours Salle",
 * "Tir A 18 M", "Tir à l'Arc en Extérieur") says nothing to tell competitions apart. Complete it when a new generic
 * title shows up.
 */
const GENERIC_TITLE_WORDS = new Set(
  'concours tir tirs a l arc en de du la le salle exterieur exterieurs 18 18m m metre metres 2 x 2x18 2x18m fita federal nature campagne 3d'.split(
    ' ',
  ),
);

/** In "Salle 18m à Carquefou"; `autres` and `loisirs` are not a kind of shooting to name. */
const KIND_LABELS: Record<Discipline, string> = {
  ...DISCIPLINE_LABELS,
  autres: 'Concours',
  loisirs: 'Concours loisirs',
};

/**
 * The name shown for a competition (asked 2026-11-06): the FFTA title, unless it is only generic words, then built
 * from the discipline and the town ("Concours Salle" in Carquefou → "Salle 18m à Carquefou"). The FFTA title stays
 * in the database, the edit modal and the organizer's file.
 */
export function competitionName(title: string, discipline: Discipline, town: string): string {
  const words = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (words.some((word) => !GENERIC_TITLE_WORDS.has(word))) return title;
  const place = townName(town);
  const kind = KIND_LABELS[discipline];
  // « au Mans », « aux Sables-d'Olonne », « à La Baule ».
  if (place.startsWith('Le ')) return `${kind} au ${place.slice(3)}`;
  if (place.startsWith('Les ')) return `${kind} aux ${place.slice(4)}`;
  return `${kind} à ${place}`;
}

const SMALL_TOWN_WORDS = new Set([
  'de',
  'des',
  'du',
  'la',
  'le',
  'les',
  'sur',
  'sous',
  'en',
  'et',
  'aux',
  'au',
  'l',
  'd',
]);

/** "SAINT-JULIEN-DE-CONCELLES" → "Saint-Julien-de-Concelles": FFTA towns come in capitals. */
function townName(town: string): string {
  return town
    .toLowerCase()
    .split(/([ '’-])/)
    .map((part, index) =>
      index > 0 && SMALL_TOWN_WORDS.has(part) ? part : part.charAt(0).toUpperCase() + part.slice(1),
    )
    .join('');
}
