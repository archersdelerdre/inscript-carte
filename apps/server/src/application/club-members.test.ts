import { afterEach, beforeEach, expect, test } from 'bun:test';

import type { Knex } from 'knex';

import type { ExportedMember } from '../domain/archer.ts';
import { createDatabase } from '../infrastructure/database/connection.ts';
import { SqliteAdminRepository } from '../infrastructure/database/sqlite-admin-repository.ts';
import { SqliteMemberListRepository } from '../infrastructure/database/sqlite-member-list-repository.ts';
import { ClubMembers } from './club-members.ts';

let database: Knex;
let memberList: ClubMembers;

beforeEach(async () => {
  database = createDatabase(':memory:');
  await database.migrate.latest();
  memberList = new ClubMembers(new SqliteMemberListRepository(database), new SqliteAdminRepository(database), {
    today: () => '2026-10-07',
    now: () => new Date('2026-10-07T10:00:00Z'),
  });
});

afterEach(() => database.destroy());

const archer = (licenceNumber: string, overrides: Partial<ExportedMember> = {}): ExportedMember => ({
  licenceNumber,
  fullName: `ARCHER ${licenceNumber}`,
  sex: 'female',
  birthDate: '1990-01-01',
  isActive: true,
  ...overrides,
});

const activeLicences = () =>
  database('archers').where({ is_active: true }).orderBy('licence_number').pluck('licence_number');

test('adds and updates members; those missing from the export are left as they are', async () => {
  await memberList.import([archer('0000001A'), archer('0000002B'), archer('0000003C')], null);

  const result = await memberList.import(
    [archer('0000001A'), archer('0000002B', { fullName: 'NEW NAME' }), archer('0000004D')],
    null,
  );

  expect(result).toEqual({ added: 1, updated: 1, unchanged: 1 });
  expect(await activeLicences()).toEqual(['0000001A', '0000002B', '0000003C', '0000004D']);
  const renamed = await database('archers').where({ licence_number: '0000002B' }).first();
  expect(renamed.full_name).toBe('NEW NAME');
});

test('follows the state given by the export: a member back in the file is active again', async () => {
  await memberList.import([archer('0000001A'), archer('0000002B')], null);
  await memberList.import([archer('0000001A'), archer('0000002B', { isActive: false })], null);
  expect(await activeLicences()).toEqual(['0000001A']);

  const result = await memberList.import([archer('0000001A'), archer('0000002B')], null);

  expect(result).toEqual({ added: 0, updated: 1, unchanged: 1 });
  expect(await activeLicences()).toEqual(['0000001A', '0000002B']);
});

test('keeps the "club pays" flag through imports; new members start without it', async () => {
  await memberList.import([archer('0000001A')], null);
  await database('archers').where({ licence_number: '0000001A' }).update({ club_pays_registrations: true });

  await memberList.import([archer('0000001A', { fullName: 'NEW NAME' }), archer('0000002B')], null);

  const flags = await database('archers')
    .orderBy('licence_number')
    .select('licence_number', 'full_name', 'club_pays_registrations');
  expect(flags).toEqual([
    { licence_number: '0000001A', full_name: 'NEW NAME', club_pays_registrations: 1 },
    { licence_number: '0000002B', full_name: 'ARCHER 0000002B', club_pays_registrations: 0 },
  ]);
});

test('remembers the last import and who made it', async () => {
  expect(await memberList.status()).toEqual({ lastImport: null, activeMemberCount: 0 });

  await memberList.import([archer('0000001A'), archer('0000002B')], null);
  await memberList.import([archer('0000001A')], '0000001A');

  expect(await memberList.status()).toEqual({
    lastImport: {
      importedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/),
      importedByName: 'ARCHER 0000001A',
      memberCount: 1,
      added: 0,
      updated: 0,
      unchanged: 1,
    },
    activeMemberCount: 2,
  });
});
