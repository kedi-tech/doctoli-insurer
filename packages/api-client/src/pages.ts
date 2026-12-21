import type { HttpClient, Query } from './http';

/** The server refuses a larger `limit` with a 400 (`zPagination`). */
export const MAX_PAGE_SIZE = 200;

/**
 * Reads a `{ total, items }` list page by page, up to `max` rows.
 *
 * A row created between two requests shifts the pages and shows up twice, so
 * rows are kept once per `id`.
 */
export async function getAllPages(
  http: Pick<HttpClient, 'get'>,
  path: string,
  { max, query }: { max: number; query?: Query },
): Promise<unknown[]> {
  const rows: unknown[] = [];
  const seen = new Set<unknown>();

  for (let offset = 0; offset < max; offset += MAX_PAGE_SIZE) {
    const limit = Math.min(MAX_PAGE_SIZE, max - offset);
    const page = await http.get<{ total: number; items: unknown[] }>(path, { query: { ...query, limit, offset } });
    for (const row of page.items) {
      const id = (row as { id?: unknown } | null)?.id;
      if (id !== undefined && seen.has(id)) continue;
      seen.add(id);
      rows.push(row);
    }
    if (page.items.length < limit || offset + limit >= page.total) break;
  }
  return rows;
}
