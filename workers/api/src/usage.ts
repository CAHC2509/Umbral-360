export type UsageEvent = {
  tenantId: string;
  tourId: string;
  kind: 'chat' | 'stt' | 'tts';
  provider: string;
  model: string;
  inputUnits: number;
  outputUnits: number;
  latencyMs: number;
  firstTokenMs: number | null;
  costUsd: number;
  missingInfo: boolean;
};

export type UsageSink = { record(event: UsageEvent): Promise<void> };

export function createMemoryUsageSink(): UsageSink & { events: UsageEvent[] } {
  const events: UsageEvent[] = [];
  return {
    events,
    record(event) {
      events.push(event);
      return Promise.resolve();
    },
  };
}

export function createConsoleUsageSink(): UsageSink {
  return {
    record(event) {
      console.log(JSON.stringify({ type: 'usage', ...event }));
      return Promise.resolve();
    },
  };
}

export function createSupabaseUsageSink(
  url: string,
  serviceRoleKey: string,
  fetchImpl: typeof fetch = fetch,
): UsageSink {
  return {
    async record(event) {
      const response = await fetchImpl(`${url.replace(/\/$/, '')}/rest/v1/usage_events`, {
        method: 'POST',
        headers: {
          apikey: serviceRoleKey,
          authorization: `Bearer ${serviceRoleKey}`,
          'content-type': 'application/json',
          prefer: 'return=minimal',
        },
        body: JSON.stringify({
          tenant_id: event.tenantId,
          tour_id: event.tourId,
          kind: event.kind,
          provider: event.provider,
          model: event.model,
          input_units: event.inputUnits,
          output_units: event.outputUnits,
          latency_ms: event.latencyMs,
          first_token_ms: event.firstTokenMs,
          cost_usd: event.costUsd,
          missing_info: event.missingInfo,
        }),
      });
      if (!response.ok) console.error(`usage_events insert failed with ${response.status}`);
    },
  };
}

export function combineUsageSinks(...sinks: UsageSink[]): UsageSink {
  return {
    async record(event) {
      await Promise.allSettled(sinks.map((sink) => sink.record(event)));
    },
  };
}
