import { describe, expect, it } from 'vitest';

import { createFalconeClient, type FlowLifecycleEvent } from '../index.js';
import {
  fetchFixture,
  headerFrom,
  jsonResponse,
  sseResponse,
} from './test-fixtures.js';

describe('Story S1 / FR-RUN-02/03: flow execution and monitoring', () => {
  it('starts a flow and reads its status from the real execution routes', async () => {
    const fixture = fetchFixture(
      jsonResponse(
        {
          executionId: 'ten_a:wrk_a:generate:run-1',
          runId: 'run-1',
          status: 'Running',
          version: 3,
        },
        201,
      ),
      jsonResponse({
        closedAt: null,
        events: [],
        executionId: 'ten_a:wrk_a:generate:run-1',
        startedAt: '2026-08-08T00:00:00.000Z',
        status: 'Running',
        version: 3,
        workflowId: 'ten_a:wrk_a:generate:run-1',
      }),
    );
    const client = createFalconeClient({
      apiBaseUrl: 'https://falcone.example.test',
      fetch: fixture.fetch,
      getAccessToken: () => 'access-token',
      issuer: 'https://identity.example.test/realms/ten_a',
      workspaceId: 'wrk_a',
    });

    const started = await client.flows.start('generate', {
      input: { projectId: 'project-1' },
      version: 3,
    });
    const status = await client.flows.getStatus(
      'generate',
      started.executionId,
    );

    expect(status.status).toBe('Running');
    expect(fixture.calls[0]?.url).toBe(
      'https://falcone.example.test/v1/flows/workspaces/wrk_a/flows/generate/executions',
    );
    expect(fixture.calls[1]?.url).toBe(
      'https://falcone.example.test/v1/flows/workspaces/wrk_a/flows/generate/executions/ten_a%3Awrk_a%3Agenerate%3Arun-1',
    );
  });

  it('exposes the monitoring SSE stream as typed lifecycle events', async () => {
    const fixture = fetchFixture(
      sseResponse([
        'retry: 3000\n\nevent: node-status\nid: 1\ndata: {"type":"node-status","nodeId":"plan","status":"started","attemptNumber":1}\n',
        '\nevent: log-line\nid: 2\ndata: {"type":"log-line","nodeId":"plan","level":"info","message":"planning"}\n\n',
        'event: stream-end\ndata: {"type":"stream-end","status":"COMPLETED"}\n\n',
      ]),
    );
    const client = createFalconeClient({
      apiBaseUrl: 'https://falcone.example.test',
      fetch: fixture.fetch,
      getAccessToken: () => 'access-token',
      issuer: 'https://identity.example.test/realms/ten_a',
      workspaceId: 'wrk_a',
    });
    const events: FlowLifecycleEvent[] = [];

    for await (const event of client.flows.subscribe(
      'ten_a:wrk_a:generate:run-1',
      { lastEventId: '0' },
    )) {
      events.push(event);
    }

    expect(events).toEqual([
      {
        attemptNumber: 1,
        id: '1',
        nodeId: 'plan',
        status: 'started',
        type: 'node-status',
      },
      {
        id: '2',
        level: 'info',
        message: 'planning',
        nodeId: 'plan',
        type: 'log-line',
      },
      { status: 'COMPLETED', type: 'stream-end' },
    ]);
    expect(fixture.calls[0]?.url).toBe(
      'https://falcone.example.test/v1/flows/workspaces/wrk_a/executions/ten_a%3Awrk_a%3Agenerate%3Arun-1/events',
    );
    const streamCall = fixture.calls[0];
    if (!streamCall) throw new Error('Expected the flow monitoring request');
    expect(headerFrom(streamCall, 'last-event-id')).toBe('0');
  });
});

describe('Story S13 / FR-RUN-04 / RUN-018/020: flow cancellation', () => {
  it('requests cancellation through the real workspace-scoped Flow route with a bounded signal', async () => {
    const fixture = fetchFixture(
      jsonResponse({
        executionId: 'ten_a:wrk_a:generate:run-1',
        status: 'Canceled',
      }),
    );
    const client = createFalconeClient({
      apiBaseUrl: 'https://falcone.example.test',
      fetch: fixture.fetch,
      getAccessToken: () => 'access-token',
      issuer: 'https://identity.example.test/realms/ten_a',
      workspaceId: 'wrk_a',
    });
    const controller = new AbortController();

    const cancellation = await client.flows.cancel(
      'generate',
      'ten_a:wrk_a:generate:run-1',
      { signal: controller.signal },
    );

    expect(cancellation.status).toBe('Canceled');
    expect(fixture.calls[0]?.url).toBe(
      'https://falcone.example.test/v1/flows/workspaces/wrk_a/flows/generate/executions/ten_a%3Awrk_a%3Agenerate%3Arun-1/cancellations',
    );
    expect(fixture.calls[0]?.init?.method).toBe('POST');
    expect(fixture.calls[0]?.init?.signal).toBe(controller.signal);
  });
});
