import type { Knex } from 'knex';

/**
 * What the archer wants every organizer to know (asked by Loïc, 2026-11-14: a handicap, a wheelchair…). Written in the
 * registration form or by an admin, never touched by the member import; it goes in the organizer's Excel file.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('archers', (table) => {
    table.text('organizer_note');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('archers', (table) => {
    table.dropColumn('organizer_note');
  });
}
