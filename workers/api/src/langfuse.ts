import type { UsageEvent, UsageSink } from './usage';

export type LangfuseConfig = { publicKey: string; secretKey: string; host: string };

export function createLangfuseUsageSink(
  config: LangfuseConfig,
  fetchImpl: typeof fetch = fetch,
): UsageSink {
  const endpoint = `${config.host.replace(/\/$/, '')}/api/public/ingestion`;
  const authorization = `Basic ${btoa(`${config.publicKey}:${config.secretKey}`)}`;

  return {
    async record(event: UsageEvent) {
      const end = new Date();
      const start = new Date(end.getTime() - event.latencyMs);
      const traceId = crypto.randomUUID();
      const metadata = {
        tenantId: event.tenantId,
        tourId: event.tourId,
        missingInfo: event.missingInfo,
        firstTokenMs: event.firstTokenMs,
      };
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { authorization, 'content-type': 'application/json' },
        body: JSON.stringify({
          batch: [
            {
              id: crypto.randomUUID(),
              type: 'trace-create',
              timestamp: end.toISOString(),
              body: {
                id: traceId,
                name: `avatar-${event.kind}`,
                metadata,
                tags: [event.tenantId, event.provider],
              },
            },
            {
              id: crypto.randomUUID(),
              type: 'generation-create',
              timestamp: end.toISOString(),
              body: {
                id: crypto.randomUUID(),
                traceId,
                name: event.kind,
                model: event.model,
                startTime: start.toISOString(),
                endTime: end.toISOString(),
                usage: {
                  input: event.inputUnits,
                  output: event.outputUnits,
                  unit: event.kind === 'chat' ? 'TOKENS' : 'CHARACTERS',
                },
                costDetails: { total: event.costUsd },
                metadata: { ...metadata, provider: event.provider },
              },
            },
          ],
        }),
      });
      if (!response.ok) console.error(`Langfuse ingestion failed with ${response.status}`);
    },
  };
}
