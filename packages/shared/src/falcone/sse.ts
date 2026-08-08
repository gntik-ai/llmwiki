import { AppError, ErrorCategory } from '../errors.js';
import { appErrorFromUnknown, createCorrelationId } from './errors.js';

export interface SseFrame {
  readonly data: string;
  readonly event: string;
  readonly id?: string;
}

function parseBlock(block: string): SseFrame | undefined {
  let event = 'message';
  let id: string | undefined;
  const data: string[] = [];
  for (const rawLine of block.split(/\r?\n/)) {
    if (!rawLine || rawLine.startsWith(':')) continue;
    const separator = rawLine.indexOf(':');
    const field = separator === -1 ? rawLine : rawLine.slice(0, separator);
    const value =
      separator === -1 ? '' : rawLine.slice(separator + 1).replace(/^ /, '');
    if (field === 'event') event = value;
    else if (field === 'id') id = value;
    else if (field === 'data') data.push(value);
  }
  if (data.length === 0) return undefined;
  return { data: data.join('\n'), event, ...(id === undefined ? {} : { id }) };
}

export async function* parseSse(response: Response): AsyncGenerator<SseFrame> {
  if (!response.body) {
    throw new AppError({
      category: ErrorCategory.Internal,
      code: 'FALCONE_SSE_BODY_MISSING',
      correlationId:
        response.headers.get('x-correlation-id') ?? createCorrelationId(),
      message: 'Falcone returned an SSE response without a body',
    });
  }
  const decoder = new TextDecoder();
  const correlationId =
    response.headers.get('x-correlation-id') ?? createCorrelationId();
  let buffer = '';
  try {
    for await (const chunk of response.body) {
      buffer += decoder.decode(chunk, { stream: true });
      let separator = buffer.search(/\r?\n\r?\n/);
      while (separator !== -1) {
        const block = buffer.slice(0, separator);
        const boundary =
          buffer.slice(separator).match(/^\r?\n\r?\n/)?.[0].length ?? 2;
        buffer = buffer.slice(separator + boundary);
        const frame = parseBlock(block);
        if (frame) yield frame;
        separator = buffer.search(/\r?\n\r?\n/);
      }
    }
  } catch (error) {
    throw appErrorFromUnknown(error, correlationId, {
      code: 'FALCONE_SSE_TRANSPORT_ERROR',
      prefix: 'Falcone SSE stream failed',
    });
  }
  buffer += decoder.decode();
  const finalFrame = parseBlock(buffer);
  if (finalFrame) yield finalFrame;
}

export function parseSseData(
  frame: SseFrame,
  correlationId: string,
): Readonly<Record<string, unknown>> {
  try {
    const parsed: unknown = JSON.parse(frame.data);
    if (!parsed || typeof parsed !== 'object')
      throw new Error('expected an object');
    return parsed as Readonly<Record<string, unknown>>;
  } catch (error) {
    throw new AppError({
      category: ErrorCategory.Internal,
      cause: error,
      code: 'FALCONE_INVALID_SSE_DATA',
      correlationId,
      message: 'Falcone returned an invalid SSE data frame',
    });
  }
}
