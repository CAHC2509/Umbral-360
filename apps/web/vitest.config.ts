import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

const EXCLUDE = ['e2e/**', 'node_modules/**', 'dist/**'];

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      projects: [
        {
          extends: true,
          test: { name: '@umbral/web', include: ['src/**/*.test.ts'], exclude: EXCLUDE },
        },
        {
          extends: true,
          test: {
            name: '@umbral/web:dom',
            include: ['src/**/*.test.tsx'],
            exclude: EXCLUDE,
            environment: 'jsdom',
          },
        },
      ],
    },
  }),
);
