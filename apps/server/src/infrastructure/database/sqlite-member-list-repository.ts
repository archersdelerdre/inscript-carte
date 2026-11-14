import type { Knex } from 'knex';

import type { Archer } from '../../domain/archer.ts';
import type {
  MemberImport,
  MemberListRepository,
  MemberListSummary,
  MemberListSync,
  MemberChanges,
} from '../../domain/member-list.ts';
import { addCreditMove, creditCentsColumn } from './member-credit.ts';

type ArcherRow = {
  licence_number: string;
  full_name: string;
  sex: Archer['sex'];
  birth_date: string;
  is_active: 0 | 1;
  club_pays_registrations: 0 | 1;
  has_password: 0 | 1;
  credit_cents: number;
  organizer_note: string | null;
};

/** SQLite limits the number of values in one statement. */
const BATCH_SIZE = 200;

export class SqliteMemberListRepository implements MemberListRepository {
  readonly #database: Knex;

  constructor(database: Knex) {
    this.#database = database;
  }

  async sync(
    plan: (current: readonly Archer[]) => MemberListSync,
    importedBy: string | null,
  ): Promise<MemberListSummary> {
    return this.#database.transaction(async (transaction) => {
      const { toSave, memberCount, summary } = plan(await readArchers(transaction));

      for (let start = 0; start < toSave.length; start += BATCH_SIZE) {
        await transaction('archers')
          .insert(
            toSave.slice(start, start + BATCH_SIZE).map((archer) => ({
              licence_number: archer.licenceNumber,
              full_name: archer.fullName,
              sex: archer.sex,
              birth_date: archer.birthDate,
              is_active: archer.isActive,
              updated_at: transaction.fn.now(),
            })),
          )
          .onConflict('licence_number')
          .merge();
      }

      await transaction('member_imports').insert({ imported_by: importedBy, member_count: memberCount, ...summary });
      return summary;
    });
  }

  async lastImport(): Promise<MemberImport | null> {
    const row:
      | {
          imported_at: string;
          imported_by_name: string | null;
          member_count: number;
          added: number;
          updated: number;
          unchanged: number;
        }
      | undefined = await this.#database('member_imports')
      .leftJoin('archers', 'archers.licence_number', 'member_imports.imported_by')
      .orderBy('member_imports.id', 'desc')
      .first('member_imports.*', 'archers.full_name as imported_by_name');
    return row
      ? {
          importedAt: `${row.imported_at.replace(' ', 'T')}Z`,
          importedByName: row.imported_by_name,
          memberCount: row.member_count,
          added: row.added,
          updated: row.updated,
          unchanged: row.unchanged,
        }
      : null;
  }

  async countActive(): Promise<number> {
    const row = (await this.#database('archers').where({ is_active: true }).count({ count: '*' }).first()) as {
      count: number;
    };
    return Number(row.count);
  }

  async all(): Promise<Archer[]> {
    return readArchers(this.#database);
  }

  async update(licenceNumber: string, changes: MemberChanges, updatedBy: string): Promise<boolean> {
    return this.#database.transaction(async (transaction) => {
      const where = { licence_number: licenceNumber };
      const changed = await transaction('archers')
        .where(where)
        .update({
          ...(changes.isActive !== undefined && { is_active: changes.isActive }),
          ...(changes.clubPaysRegistrations !== undefined && {
            club_pays_registrations: changes.clubPaysRegistrations,
          }),
          ...(changes.organizerNote !== undefined && { organizer_note: changes.organizerNote }),
          updated_at: transaction.fn.now(),
        });
      if (changed === 0) return false;
      if (changes.clearCredit) {
        const row: { credit_cents: number } | undefined = await transaction('archers')
          .where(where)
          .first(creditCentsColumn(transaction));
        if (row && row.credit_cents !== 0) {
          await addCreditMove(transaction, {
            archerLicenceNumber: licenceNumber,
            amountCents: -row.credit_cents,
            createdBy: updatedBy,
          });
        }
      }
      return true;
    });
  }

  async removePassword(licenceNumber: string): Promise<boolean> {
    const changed = await this.#database('archers')
      .where({ licence_number: licenceNumber })
      .update({ password_hash: null, updated_at: this.#database.fn.now() });
    return changed > 0;
  }
}

async function readArchers(database: Knex | Knex.Transaction): Promise<Archer[]> {
  const rows: ArcherRow[] = await database('archers').select(
    'licence_number',
    'full_name',
    'sex',
    'birth_date',
    'is_active',
    'club_pays_registrations',
    database.raw('password_hash is not null as has_password'),
    creditCentsColumn(database),
    'organizer_note',
  );
  return rows.map((row) => ({
    licenceNumber: row.licence_number,
    fullName: row.full_name,
    sex: row.sex,
    birthDate: row.birth_date,
    isActive: row.is_active === 1,
    clubPaysRegistrations: row.club_pays_registrations === 1,
    hasPassword: row.has_password === 1,
    creditCents: row.credit_cents,
    organizerNote: row.organizer_note,
  }));
}
