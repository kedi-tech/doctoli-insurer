'use client';

import { FileImage } from 'lucide-react';
import { useEffect, useState } from 'react';

import { backend } from '@/lib/backend/client';

/** Marks a prescription image served by the backend rather than a demo placeholder. */
export const BACKEND_IMAGE_PREFIX = 'backend:';

const TILE =
  'border-border text-muted-foreground text-label-md bg-surface-container flex h-40 w-32 flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-2 text-center';

/**
 * One prescription page. On the mock it is a placeholder; against the server
 * the image is fetched with the bearer token (an <img src> cannot send it) and
 * shown from a blob URL that is released when the tile goes away.
 */
export function PrescriptionImage({ uri }: { uri: string }) {
  const path = uri.startsWith(BACKEND_IMAGE_PREFIX) ? uri.slice(BACKEND_IMAGE_PREFIX.length) : undefined;
  const [state, setState] = useState<{ path: string; url?: string; failed?: boolean }>();

  useEffect(() => {
    if (!path) return;
    let url: string | undefined;
    let cancelled = false;
    backend.http
      .get<Response>(path, { raw: true })
      .then((response) => response.blob())
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setState({ path, url });
      })
      .catch(() => {
        if (!cancelled) setState({ path, failed: true });
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);

  if (!path) {
    return (
      <li className={TILE}>
        <FileImage className="size-6" aria-hidden />
        Image de l&apos;ordonnance (démo)
      </li>
    );
  }

  const current = state?.path === path ? state : undefined;
  if (current?.url) {
    return (
      <li>
        <a href={current.url} target="_blank" rel="noreferrer">
          {/* A blob URL from an authenticated fetch: next/image cannot load it. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={current.url} alt="Ordonnance" className="border-border h-40 w-32 rounded-lg border object-cover" />
        </a>
      </li>
    );
  }
  return (
    <li className={TILE}>
      <FileImage className="size-6" aria-hidden />
      {current?.failed ? 'Aucune image d’ordonnance' : 'Chargement…'}
    </li>
  );
}
