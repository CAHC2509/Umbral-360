import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: ['packages/*', 'workers/*', 'apps/*', 'tools/*', 'supabase'],
  },
});
