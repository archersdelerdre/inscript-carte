import { describe, expect, test } from 'bun:test';

import { parseMemberRows } from './ffta-member-export.ts';

// Made-up members, laid out like the FFTA extranet export ("Nom structure" comes before "Nom" on purpose).
const HEADER = [
  'Nom structure',
  'Code adhérent',
  'Civilité',
  'Nom',
  'Prénom',
  'DDN',
  'Adresse',
  'Nom du responsable légal',
];
const row = (licence: string, civility: string, lastName: string, firstName: string, birth: unknown) => [
  'ARCHERS DE NULLE PART',
  licence,
  civility,
  lastName,
  firstName,
  birth,
  '1 rue Imaginaire',
  'TUTEUR FICTIF',
];
const member = (licence = '0123456A') => row(licence, 'M', 'DUPONT', 'Jean', '12/05/1980');

describe('parseMemberRows', () => {
  test('keeps licence, upper-case name, sex and birth date; every member is active; drops the rest', () => {
    const archers = parseMemberRows([
      HEADER,
      row(' 0123456a ', 'M', 'LE  GALL', 'Raphaêl', '12/05/1980'),
      row('7654321B', 'Mme', 'MARTIN', 'Claire Anne', '31/01/2012'),
      row('1234567C', 'Mlle', 'DURAND', 'Lou', new Date('2010-02-28T00:00:00Z')),
    ]);

    expect(archers).toEqual([
      { licenceNumber: '0123456A', fullName: 'LE GALL RAPHAÊL', sex: 'male', birthDate: '1980-05-12', isActive: true },
      {
        licenceNumber: '7654321B',
        fullName: 'MARTIN CLAIRE ANNE',
        sex: 'female',
        birthDate: '2012-01-31',
        isActive: true,
      },
      { licenceNumber: '1234567C', fullName: 'DURAND LOU', sex: 'female', birthDate: '2010-02-28', isActive: true },
    ]);
  });

  test('skips empty rows', () => {
    expect(parseMemberRows([HEADER, member(), HEADER.map(() => null)])).toHaveLength(1);
  });

  test('refuses a file that is not the member export, or has no members', () => {
    expect(() =>
      parseMemberRows([
        HEADER.filter((title) => title !== 'Code adhérent'),
        ['ARCHERS DE NULLE PART', 'M', 'DUPONT', 'Jean', '12/05/1980', null, null],
      ]),
    ).toThrow(expect.objectContaining({ problem: 'missing_column', detail: 'Code adhérent' }));
    expect(() => parseMemberRows([HEADER])).toThrow(/no members/);
  });

  test('refuses bad rows with their line number instead of importing a half-wrong list', () => {
    expect(() => parseMemberRows([HEADER, member('123456A')])).toThrow(/Line 2: invalid licence number/);
    expect(() => parseMemberRows([HEADER, member(), member()])).toThrow(
      /Line 3: licence number 0123456A appears twice/,
    );
    expect(() => parseMemberRows([HEADER, row('0123456A', 'M', '', ' ', '12/05/1980')])).toThrow(
      expect.objectContaining({ problem: 'missing_name', line: 2 }),
    );
    expect(() => parseMemberRows([HEADER, row('0123456A', 'Dr', 'DUPONT', 'Jean', '12/05/1980')])).toThrow(
      expect.objectContaining({ problem: 'unknown_sex', line: 2, detail: 'Dr' }),
    );
    for (const birth of ['31/02/2000', '2000-05-12', '1/5/2000', null]) {
      expect(() => parseMemberRows([HEADER, row('0123456A', 'M', 'DUPONT', 'Jean', birth)])).toThrow(
        expect.objectContaining({ problem: 'invalid_birth_date', line: 2 }),
      );
    }
  });
});
