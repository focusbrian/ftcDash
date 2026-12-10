import { useEffect, useState } from 'react';
import { sharedAssetsUrl, type AssetStore } from '../lib/assets';
import { parseBackup } from '../lib/backup';

export type SharedAssetsStatus = 'loading' | 'ready' | 'empty' | 'failed';

export interface SharedAssetsState {
  assets: AssetStore;
  status: SharedAssetsStatus;
}

const EMPTY: AssetStore = {};
const LOADING: SharedAssetsState = { assets: EMPTY, status: 'loading' };

/** A host proxy can drop the first request after a deploy, so one miss is not conclusive. */
const ATTEMPTS = 3;
const RETRY_DELAY_MS = 400;

/** One fetch per page load, shared by every caller. Cleared on failure so a later caller retries. */
let pending: Promise<AssetStore> | null = null;

async function fetchOnce(): Promise<AssetStore> {
  // Each attempt asks for a fresh stamped URL, so no cache can answer it with an older library.
  const response = await fetch(sharedAssetsUrl(import.meta.env.BASE_URL), { cache: 'no-cache' });
  if (!response.ok) throw new Error(`shared-assets.json returned ${response.status}`);
  // The file is written in the same envelope as a backup, so the reader accepts both shapes.
  return parseBackup(await response.text());
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchSharedAssets(): Promise<AssetStore> {
  let lastError: unknown;
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    try {
      return await fetchOnce();
    } catch (error) {
      lastError = error;
      if (attempt < ATTEMPTS - 1) await wait(RETRY_DELAY_MS * 2 ** attempt);
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('shared-assets.json could not be loaded');
}

/**
 * The logos and robot photos committed with the site. They are the default everywhere; anything the
 * visitor uploads in this browser takes precedence.
 */
export function useSharedAssets(): SharedAssetsState {
  const [state, setState] = useState<SharedAssetsState>(LOADING);

  useEffect(() => {
    let cancelled = false;
    pending ??= fetchSharedAssets();
    pending.catch(() => {
      // Let the next mount try again rather than leaving the page without images for good.
      pending = null;
    });

    pending
      .then((assets) => {
        if (cancelled) return;
        setState(
          Object.keys(assets).length > 0
            ? { assets, status: 'ready' }
            : { assets: EMPTY, status: 'empty' },
        );
      })
      .catch(() => {
        if (!cancelled) setState({ assets: EMPTY, status: 'failed' });
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
