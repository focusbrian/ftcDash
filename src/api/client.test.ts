import { afterEach, describe, expect, it, vi } from 'vitest';
import { gql } from './client';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function waitingFetch(): typeof fetch {
  return (_input, init) => new Promise((_resolve, reject) => {
    const signal = init?.signal;
    const fail = () => reject(new DOMException('Aborted', 'AbortError'));
    if (signal?.aborted) fail();
    else signal?.addEventListener('abort', fail, { once: true });
  });
}

describe('gql', () => {
  it('reports an upstream timeout instead of loading indefinitely', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', waitingFetch());
    const result = gql('{ __typename }');
    const assertion = expect(result).rejects.toThrow('FTC Scout did not respond within 20 seconds');
    await vi.advanceTimersByTimeAsync(20_000);
    await assertion;
  });

  it('preserves caller cancellation', async () => {
    vi.stubGlobal('fetch', waitingFetch());
    const controller = new AbortController();
    const result = gql('{ __typename }', {}, controller.signal);
    controller.abort();
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('returns data and reports GraphQL errors', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { value: 42 } })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ errors: [{ message: 'Unavailable' }] }))));
    await expect(gql('{ value }')).resolves.toEqual({ value: 42 });
    await expect(gql('{ value }')).rejects.toThrow('Unavailable');
  });
});
