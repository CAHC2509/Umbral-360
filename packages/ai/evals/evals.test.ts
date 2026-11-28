import { describe, expect, it } from 'vitest';
import { createLocalCatalogProvider } from '../src/index';
import { EVAL_CASES } from './cases';
import { runEvalCase } from './run-evals';

describe('avatar evals with the local catalog provider', () => {
  const provider = createLocalCatalogProvider();

  it.each(EVAL_CASES.map((testCase) => [testCase.id, testCase] as const))(
    '%s',
    async (_, testCase) => {
      const outcome = await runEvalCase(provider, testCase);
      expect(outcome.failures, outcome.answer).toEqual([]);
    },
  );
});
