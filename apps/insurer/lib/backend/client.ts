/**
 * The insurer portal's connection to the backend. `NEXT_PUBLIC_API_URL` set:
 * the real server; unset: the in-browser mock, unchanged (FRONTEND-API §1).
 * Read as the literal `process.env.NEXT_PUBLIC_API_URL`, the only form Next
 * inlines into the client bundle.
 */

import { apiUrlFrom, createConsoleBackend } from '@doctoli/api-client';

export const API_URL = apiUrlFrom(process.env.NEXT_PUBLIC_API_URL);

export const USE_BACKEND = API_URL !== undefined;

export const backend = createConsoleBackend('insurer', API_URL ?? 'http://localhost:3000');
