const ENDPOINT = 'https://api.ftcscout.org/graphql';
const REQUEST_TIMEOUT_MS = 20_000;

export class ApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

interface GraphQLResponse<T> {
  data?: T;
  errors?: { message: string }[];
}

export async function gql<T>(
  query: string,
  variables: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, { once: true });
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    let response: Response;
    try {
      response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables }),
        signal: controller.signal,
      });
    } catch (error) {
      if (timedOut && !signal?.aborted) {
        throw new ApiError('FTC Scout did not respond within 20 seconds. Please try again later.');
      }
      if (signal?.aborted) throw error;
      throw new ApiError('Could not reach api.ftcscout.org. Check your connection.');
    }

    if (!response.ok) {
      throw new ApiError(`FTC Scout API responded with HTTP ${response.status}.`);
    }

    let payload: GraphQLResponse<T>;
    try {
      payload = (await response.json()) as GraphQLResponse<T>;
    } catch (error) {
      if (timedOut && !signal?.aborted) {
        throw new ApiError('FTC Scout did not respond within 20 seconds. Please try again later.');
      }
      throw error;
    }
    if (payload.errors?.length) {
      throw new ApiError(payload.errors.map((e) => e.message).join('; '));
    }
    if (!payload.data) {
      throw new ApiError('FTC Scout API returned an empty response.');
    }
    return payload.data;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}
