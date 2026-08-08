import { describe, expect, it } from 'vitest';

import { createFalconeClient, type LlmStreamEvent } from '../index.js';
import { fetchFixture, jsonResponse, sseResponse } from './test-fixtures.js';

describe('Story S1 / FR-PROV-01/06: current provider read and llm.complete', () => {
  it('reads only the safe current-provider fields and invokes non-streaming completion', async () => {
    const fixture = fetchFixture(
      jsonResponse({
        allowedModels: ['gpt-allowed'],
        defaultModel: 'gpt-allowed',
        endpoint: 'https://provider.example.test/v1/chat/completions',
        providerType: 'openai',
        secretRef: { name: 'BYOK_LLM_KEY' },
        workspaceId: 'wrk_a',
      }),
      jsonResponse({
        content: 'Hello',
        model: 'gpt-allowed',
        usage: { completionTokens: 1, promptTokens: 2, totalTokens: 3 },
      }),
    );
    const client = createFalconeClient({
      apiBaseUrl: 'https://falcone.example.test',
      fetch: fixture.fetch,
      getAccessToken: () => 'access-token',
      issuer: 'https://identity.example.test/realms/ten_a',
      workspaceId: 'wrk_a',
    });

    const provider = await client.llm.getCurrentProvider();
    const completion = await client.llm.complete({
      messages: [{ content: 'Say hello', role: 'user' }],
      model: 'gpt-allowed',
    });

    expect(provider).toEqual({
      allowedModels: ['gpt-allowed'],
      defaultModel: 'gpt-allowed',
      endpointLabel: 'https://provider.example.test/v1/chat/completions',
      type: 'openai',
    });
    expect(JSON.stringify(provider)).not.toContain('BYOK_LLM_KEY');
    expect(completion.content).toBe('Hello');
    expect(fixture.calls.map((call) => call.url)).toEqual([
      'https://falcone.example.test/v1/workspaces/wrk_a/llm-provider',
      'https://falcone.example.test/v1/workspaces/wrk_a/llm/completions',
    ]);
  });

  it('exposes streaming completion as typed delta and usage events', async () => {
    const fixture = fetchFixture(
      sseResponse([
        'data: {"type":"delta","content":"Hel"}\n\n',
        'data: {"type":"delta","content":"lo"}\n\ndata: {"type":"usage","usage":{"promptTokens":2,"completionTokens":1,"totalTokens":3},"model":"gpt-allowed"}\n\n',
      ]),
    );
    const client = createFalconeClient({
      apiBaseUrl: 'https://falcone.example.test',
      fetch: fixture.fetch,
      getAccessToken: () => 'access-token',
      issuer: 'https://identity.example.test/realms/ten_a',
      workspaceId: 'wrk_a',
    });
    const events: LlmStreamEvent[] = [];

    for await (const event of client.llm.completeStream({
      model: 'gpt-allowed',
      prompt: 'Say hello',
    })) {
      events.push(event);
    }

    expect(events).toEqual([
      { content: 'Hel', type: 'delta' },
      { content: 'lo', type: 'delta' },
      {
        model: 'gpt-allowed',
        type: 'usage',
        usage: { completionTokens: 1, promptTokens: 2, totalTokens: 3 },
      },
    ]);
    expect(JSON.parse(String(fixture.calls[0]?.init?.body))).toMatchObject({
      stream: true,
    });
  });
});
