import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@supabase/supabase-js';
import { createContext, useContext } from 'react';
import { createLocalStudioRepository } from './local-studio-repository';
import type { StudioRepository } from './studio-repository';
import { createSupabaseStudioRepository } from './supabase-studio-repository';

const env = import.meta.env as Record<string, string | undefined>;

export function createStudioRepository(): StudioRepository {
  const url = env.VITE_SUPABASE_URL;
  const anonKey = env.VITE_SUPABASE_ANON_KEY;
  if (env.VITE_DATA_MODE !== 'supabase' || !url || !anonKey) return createLocalStudioRepository();
  const demo =
    env.VITE_DEMO_EMAIL && env.VITE_DEMO_PASSWORD
      ? { email: env.VITE_DEMO_EMAIL, password: env.VITE_DEMO_PASSWORD }
      : null;
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- supabase-js infers an untyped schema until database types are generated with `supabase gen types`
  const client: SupabaseClient = createClient(url, anonKey);
  return createSupabaseStudioRepository(client, demo);
}

export const StudioRepositoryContext = createContext<StudioRepository | null>(null);

export function useStudioRepository(): StudioRepository {
  const repository = useContext(StudioRepositoryContext);
  if (!repository)
    throw new Error('useStudioRepository must be used inside StudioRepositoryContext');
  return repository;
}
