import { parse } from "csv-parse/sync";

export function parseCsvBuffer(buffer: Buffer): Record<string, unknown>[] {
  const records = parse(buffer, {
    columns: true, 
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
    bom: true,
  });
  return records as Record<string, unknown>[];
}
