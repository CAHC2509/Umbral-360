export type ProductEvent =
  | { name: 'tour_opened'; tenant: string; tour: string; version: number }
  | { name: 'guide_chosen'; tenant: string; avatar: string }
  | { name: 'product_selected'; tenant: string; product: string; selectedCount: number }
  | { name: 'scene_changed'; tenant: string; scene: string }
  | {
      name: 'question_answered';
      tenant: string;
      latencyMs: number;
      firstTokenMs: number;
      missingInfo: boolean;
      provider: string;
      voice: boolean;
    }
  | { name: 'tour_published'; tenant: string; version: number };

type Sink = { capture: (name: string, properties: Record<string, unknown>) => void };

const env = import.meta.env as Record<string, string | undefined>;
let sink: Sink | null = null;
let started = false;

export function initObservability(): void {
  if (started) return;
  started = true;
  const sentryDsn = env.VITE_SENTRY_DSN;
  const posthogKey = env.VITE_POSTHOG_KEY;

  if (sentryDsn) {
    void import('@sentry/react').then((Sentry) => {
      Sentry.init({
        dsn: sentryDsn,
        environment: env.MODE ?? 'production',
        tracesSampleRate: 0.1,
      });
    });
  }

  if (posthogKey) {
    void import('posthog-js').then(({ default: posthog }) => {
      posthog.init(posthogKey, {
        api_host: env.VITE_POSTHOG_HOST ?? 'https://us.i.posthog.com',
        person_profiles: 'identified_only',
        capture_pageview: 'history_change',
        autocapture: false,
        disable_session_recording: true,
      });
      sink = { capture: (name, properties) => posthog.capture(name, properties) };
    });
  }
}

export function track(event: ProductEvent): void {
  const { name, ...properties } = event;
  sink?.capture(name, properties);
}
