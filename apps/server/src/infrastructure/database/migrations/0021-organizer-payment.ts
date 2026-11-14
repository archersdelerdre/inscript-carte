import type { Knex } from 'knex';

/**
 * The club paid the organizer for this départ (asked by Loïc, 2026-11-14): the day, and the admin who ticked it.
 * Plain added columns (no foreign key: Knex would copy the table for one on SQLite). A later copy of `registrations`
 * (to change a CHECK) must carry them along.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('registrations', (table) => {
    table.date('organizer_paid_on');
    table.text('organizer_paid_by');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('registrations', (table) => {
    table.dropColumn('organizer_paid_by');
    table.dropColumn('organizer_paid_on');
  });
}
