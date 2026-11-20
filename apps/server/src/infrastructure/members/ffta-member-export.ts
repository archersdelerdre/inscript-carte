import type { MemberExportProblem, Sex } from '@inscript-carte/shared';
import { readSheet } from 'read-excel-file/node';

import type { ExportedMember } from '../../domain/archer.ts';

const LICENCE_NUMBER = /^\d{7}[A-Z]$/;
const SEX_BY_CIVILITY: Record<string, Sex> = { M: 'male', Mme: 'female', Mlle: 'female' };
const TEXT_DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/;

/** The export is refused as a whole. `detail` is a column title or a wrong value, never a name or a birth date. */
export class MemberExportError extends Error {
  readonly problem: MemberExportProblem;
  readonly line: number | null;
  readonly detail: string | null;

  constructor(problem: MemberExportProblem, message: string, line: number | null = null, detail: string | null = null) {
    super(line === null ? message : `Line ${line}: ${message}`);
    this.problem = problem;
    this.line = line;
    this.detail = detail;
  }
}

/** Reads the club member list exported from the FFTA extranet (first sheet of the .xlsx file, a path or its bytes). */
export async function readMemberExport(input: string | Buffer): Promise<ExportedMember[]> {
  let rows: (readonly unknown[])[];
  try {
    rows = await readSheet(input);
  } catch {
    throw new MemberExportError('unreadable', 'The file is not an Excel (.xlsx) file.');
  }
  return parseMemberRows(rows);
}

/**
 * Only the fields the app needs are kept: the export also has addresses, phones, e-mails and legal guardians, which
 * are left out on purpose. It has no state column: every member in the file is active.
 * Fails on the first unexpected value, with its line number, rather than importing a half-wrong member list.
 * Rows are `unknown`: every value is checked here (the library types date cells as `typeof Date`, not `Date`).
 */
export function parseMemberRows(rows: readonly (readonly unknown[])[]): ExportedMember[] {
  const [header, ...lines] = rows;
  if (!header) throw new MemberExportError('empty', 'The member export is empty.');

  // Exact titles: "Nom" also starts "Nom structure" and "Nom du responsable légal".
  const column = (title: string) => {
    const index = header.findIndex((cell) => typeof cell === 'string' && cell.trim() === title);
    if (index === -1) {
      throw new MemberExportError('missing_column', `Column "${title}" not found in the member export.`, null, title);
    }
    return index;
  };
  const columns = {
    licence: column('Code adhérent'),
    civility: column('Civilité'),
    lastName: column('Nom'),
    firstName: column('Prénom'),
    birthDate: column('DDN'),
  };

  const archers: ExportedMember[] = [];
  const seen = new Set<string>();
  lines.forEach((row, index) => {
    if (row.every((cell) => cell === null)) return;
    const line = index + 2;
    const cell = (columnIndex: number) => row[columnIndex] ?? null;

    const licenceNumber = String(cell(columns.licence) ?? '')
      .trim()
      .toUpperCase();
    if (!LICENCE_NUMBER.test(licenceNumber)) {
      throw new MemberExportError('invalid_licence', `invalid licence number "${licenceNumber}".`, line, licenceNumber);
    }
    if (seen.has(licenceNumber)) {
      throw new MemberExportError(
        'duplicate_licence',
        `licence number ${licenceNumber} appears twice.`,
        line,
        licenceNumber,
      );
    }
    seen.add(licenceNumber);

    // Upper case, like the former export: a re-import does not see every member as renamed.
    const fullName = `${String(cell(columns.lastName) ?? '')} ${String(cell(columns.firstName) ?? '')}`
      .trim()
      .replace(/\s+/g, ' ')
      .toLocaleUpperCase('fr');
    if (!fullName) throw new MemberExportError('missing_name', 'missing name.', line);

    const civility = String(cell(columns.civility) ?? '').trim();
    const sex = SEX_BY_CIVILITY[civility];
    if (!sex) throw new MemberExportError('unknown_sex', `unknown sex "${civility}".`, line, civility);

    const birthDate = isoDate(cell(columns.birthDate));
    if (!birthDate) throw new MemberExportError('invalid_birth_date', 'missing or invalid birth date.', line);

    archers.push({ licenceNumber, fullName, sex, birthDate, isActive: true });
  });

  if (archers.length === 0) throw new MemberExportError('no_members', 'The member export has no members.');
  return archers;
}

/** The export writes "dd/mm/yyyy" text; a date cell is read at UTC midnight. `null` for a date that does not exist. */
function isoDate(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const match = TEXT_DATE.exec(String(value ?? '').trim());
  if (!match) return null;
  const [, day, month, year] = match;
  const iso = `${year}-${month}-${day}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}
