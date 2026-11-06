import type { Knex } from 'knex';

/**
 * No refunds any more (decided 2026-11-06): a paid départ that ends is kept as credit. « À rembourser » and
 * « Remboursé » leave the list; « Remboursé » becomes « Rien à payer » (the money is back with the archer). Départs
 * still « À rembourser » must be settled in the panel first (refunded, or kept as credit with their amount): the
 * migration stops rather than guess an amount. SQLite cannot change a CHECK constraint, so the table is copied.
 */
const STATUSES = ['to_pay', 'paid', 'nothing_due', 'credited'];
const OLD_STATUSES = ['to_pay', 'paid', 'nothing_due', 'to_refund', 'refunded', 'credited'];
const COLUMNS = [
  'id',
  'competition_ffta_id',
  'archer_licence_number',
  'departure',
  'bow_type',
  'category',
  'trispot',
  'distance',
  'contact',
  'status',
  'payment_method',
  'payment_reference',
  'club_note',
  'cancelled_at',
  'updated_by',
  'created_at',
  'updated_at',
  'carpool',
  'credit_cents',
].join(', ');

async function rebuild(knex: Knex, paymentStatuses: string[], paymentStatusSql: string): Promise<void> {
  await knex.schema.createTable('registrations_new', (table) => {
    table.increments('id');
    table.text('competition_ffta_id').notNullable().references('ffta_id').inTable('competitions').onDelete('RESTRICT');
    table
      .text('archer_licence_number')
      .notNullable()
      .references('licence_number')
      .inTable('archers')
      .onDelete('RESTRICT');
    table.integer('departure').notNullable().checkPositive();
    table.enu('bow_type', ['classique', 'poulies', 'arc_nu', 'chasse', 'longbow']).notNullable();
    table.text('category');
    table.boolean('trispot').notNullable().defaultTo(false);
    table.enu('distance', ['nationales', 'internationales']);
    table.text('contact');
    table
      .enu('status', ['received', 'sent_to_organizer', 'confirmed', 'full', 'cancelled'])
      .notNullable()
      .defaultTo('received');
    table.enu('payment_status', paymentStatuses).notNullable().defaultTo('to_pay');
    table.enu('payment_method', ['cash', 'cheque', 'transfer', 'credit']);
    table.text('payment_reference').notNullable();
    table.text('club_note');
    table.timestamp('cancelled_at');
    table.text('updated_by').references('licence_number').inTable('archers').onDelete('RESTRICT');
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
    table.boolean('carpool').notNullable().defaultTo(false);
    table.integer('credit_cents').checkPositive();
  });
  await knex.raw(
    `insert into registrations_new (${COLUMNS}, payment_status)
     select ${COLUMNS}, ${paymentStatusSql} from registrations`,
  );
  await knex.schema.dropTable('registrations');
  await knex.schema.renameTable('registrations_new', 'registrations');
  await knex.schema.alterTable('registrations', (table) => {
    table.index(['archer_licence_number']);
    table.index(['payment_reference']);
    table.unique(['competition_ffta_id', 'archer_licence_number', 'departure'], {
      indexName: 'registrations_active_unique',
      predicate: knex.whereRaw("status <> 'cancelled'"),
    });
  });
}

export async function up(knex: Knex): Promise<void> {
  const toRefund: string[] = await knex('registrations')
    .where({ payment_status: 'to_refund' })
    .distinct()
    .pluck('payment_reference');
  if (toRefund.length > 0) {
    throw new Error(
      `Départs still « À rembourser » (references ${toRefund.join(', ')}): mark them « Remboursé » or « Gardé en ` +
        'avoir » in the panel with the previous version, then deploy again.',
    );
  }
  await rebuild(knex, STATUSES, "case payment_status when 'refunded' then 'nothing_due' else payment_status end");
}

export async function down(knex: Knex): Promise<void> {
  await rebuild(knex, OLD_STATUSES, 'payment_status');
}
