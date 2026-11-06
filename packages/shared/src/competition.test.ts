import { expect, test } from 'bun:test';

import { competitionName } from './competition.ts';

test('a title made only of generic words is built from the discipline and the town', () => {
  expect(competitionName('Concours Salle', 'salle', 'CARQUEFOU')).toBe('Salle 18m à Carquefou');
  expect(competitionName('Tir A 18 Metres', 'salle', 'SAINT-JULIEN-DE-CONCELLES')).toBe(
    'Salle 18m à Saint-Julien-de-Concelles',
  );
  expect(competitionName("Tir à l'Arc en Extérieur", 'exterieur', 'LE MANS')).toBe('Extérieur au Mans');
  expect(competitionName('2 X 18 M', 'salle', "LES SABLES-D'OLONNE")).toBe("Salle 18m aux Sables-d'Olonne");
});

test('a title that says something more stays as the FFTA wrote it', () => {
  expect(competitionName('Trophée des Mixtes', 'salle', 'REZE')).toBe('Trophée des Mixtes');
  expect(competitionName('CONCOURS SALLE CARQUEFOU', 'salle', 'CARQUEFOU')).toBe('CONCOURS SALLE CARQUEFOU');
  expect(competitionName('Concours Jeunes', 'salle', 'REZE')).toBe('Concours Jeunes');
});
