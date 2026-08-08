export interface RecordedCall {
  readonly init: RequestInit | undefined;
  readonly url: string;
}

export interface FetchFixture {
  readonly calls: RecordedCall[];
  readonly fetch: typeof fetch;
}

export function jsonResponse(
  body: unknown,
  status = 200,
  headers: HeadersInit = {},
): Response {
  return new Response(JSON.stringify(body), {
    headers: {
      'content-type': 'application/json',
      ...Object.fromEntries(new Headers(headers)),
    },
    status,
  });
}

export function sseResponse(chunks: readonly string[], status = 200): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });

  return new Response(body, {
    headers: { 'content-type': 'text/event-stream' },
    status,
  });
}

export function fetchFixture(...responses: Response[]): FetchFixture {
  const calls: RecordedCall[] = [];
  let responseIndex = 0;
  const fixtureFetch = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    calls.push({
      init,
      url: input instanceof Request ? input.url : String(input),
    });
    const response = responses[responseIndex];
    responseIndex += 1;
    if (!response)
      throw new Error(`No fixture response for request ${responseIndex}`);
    return response;
  }) as typeof fetch;

  return { calls, fetch: fixtureFetch };
}

export function headerFrom(call: RecordedCall, name: string): string | null {
  return new Headers(call.init?.headers).get(name);
}
