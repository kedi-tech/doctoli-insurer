import { describe, expect, it, vi } from 'vitest';

import { getAllPages, type HttpClient } from '../src';

function server(all: { id: string }[]) {
  const get = vi.fn(async (_path: string, options?: { query?: Record<string, unknown> }) => {
    const { limit, offset } = options!.query as { limit: number; offset: number };
    if (limit > 200) throw new Error('Too big: expected number to be <=200');
    return { total: all.length, items: all.slice(offset, offset + limit) };
  });
  return { get, http: { get } as unknown as Pick<HttpClient, 'get'> };
}
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `r${i}` }));

describe('getAllPages', () => {
  it('reads every page within the server limit', async () => {
    const { http, get } = server(rows(450));
    expect(await getAllPages(http, '/x', { max: 1000 })).toEqual(rows(450));
    expect(get).toHaveBeenCalledTimes(3);
  });

  it('makes one request when everything fits, even exactly', async () => {
    const { http, get } = server(rows(200));
    expect(await getAllPages(http, '/x', { max: 1000 })).toHaveLength(200);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('stops at max', async () => {
    const { http } = server(rows(900));
    expect(await getAllPages(http, '/x', { max: 500 })).toHaveLength(500);
  });

  it('keeps a row once when the pages shift', async () => {
    const pages = [rows(200), [{ id: 'r199' }, { id: 'r200' }]];
    const http = { get: async () => ({ total: 202, items: pages.shift()! }) } as unknown as Pick<HttpClient, 'get'>;
    expect(await getAllPages(http, '/x', { max: 1000 })).toEqual(rows(201));
  });
});
