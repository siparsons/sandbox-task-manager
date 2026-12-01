export interface ImportRow {
  row: number;
  name: string;
  email: string;
  phone: string;
  organisation: string;
  errors: string[];
}
export interface ColumnMapping {
  name: number;
  email: number;
  phone: number;
  organisation: number;
}
export function suggestMapping(headers: string[]): ColumnMapping {
  const find = (pattern: RegExp) =>
    headers.findIndex((header) => pattern.test(header.trim().toLowerCase()));
  return {
    name: find(/^(name|full.?name|contact.?name|worker.?name)$/),
    email: find(/email/),
    phone: find(/phone|mobile|telephone/),
    organisation: find(/organisation|organization|company|employer/),
  };
}
export function validateImport(
  rows: unknown[][],
  mapping: ColumnMapping,
): ImportRow[] {
  const seen = new Set<string>();
  return rows
    .map((cells, index) => {
      const value = (column: number) =>
        column < 0 ? "" : String(cells[column] ?? "").trim();
      const row: ImportRow = {
        row: index + 2,
        name: value(mapping.name),
        email: value(mapping.email).toLowerCase(),
        phone: value(mapping.phone),
        organisation: value(mapping.organisation),
        errors: [],
      };
      if (!row.name) row.errors.push("Name is missing");
      if (!row.email && !row.phone)
        row.errors.push("Add an email address or phone number");
      if (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email))
        row.errors.push("Email address is invalid");
      if (row.phone && !/^[+\d\s().-]{7,25}$/.test(row.phone))
        row.errors.push("Phone number is invalid");
      const key = `${row.name.toLowerCase()}|${row.email}|${row.phone.replace(/\D/g, "")}`;
      if (seen.has(key)) row.errors.push("Duplicate row in this file");
      seen.add(key);
      return row;
    })
    .filter((row) => row.name || row.email || row.phone);
}
