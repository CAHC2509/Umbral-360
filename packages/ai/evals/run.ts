import {
  createFallbackProvider,
  createGroqProvider,
  createLocalCatalogProvider,
  createWorkersAiProvider,
} from '../src/index';
import type { LlmProvider } from '../src/index';
import { EVAL_CASES } from './cases';
import { runEvalCase } from './run-evals';

function chooseProvider(): LlmProvider {
  const chain: LlmProvider[] = [];
  const groqKey = process.env.GROQ_API_KEY;
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const workersToken = process.env.CLOUDFLARE_API_TOKEN;
  if (groqKey) chain.push(createGroqProvider(groqKey));
  if (accountId && workersToken) chain.push(createWorkersAiProvider(accountId, workersToken));
  if (chain.length === 0) return createLocalCatalogProvider();
  return createFallbackProvider(chain);
}

const verbose = process.argv.includes('--verbose');
const provider = chooseProvider();
console.log(`Running ${EVAL_CASES.length} eval cases with ${provider.name} (${provider.model})\n`);

let passed = 0;
let latency = 0;
for (const testCase of EVAL_CASES) {
  const outcome = await runEvalCase(provider, testCase);
  latency += outcome.latencyMs;
  if (outcome.passed) passed++;
  console.log(`${outcome.passed ? 'PASS' : 'FAIL'}  ${outcome.id}  ${outcome.latencyMs} ms`);
  if (!outcome.passed) console.log(`      ${outcome.failures.join('; ')}`);
  if (verbose || !outcome.passed) console.log(`      → ${outcome.answer}\n`);
}

console.log(
  `\n${passed}/${EVAL_CASES.length} passed · average latency ${Math.round(latency / EVAL_CASES.length)} ms`,
);
process.exitCode = passed === EVAL_CASES.length ? 0 : 1;
