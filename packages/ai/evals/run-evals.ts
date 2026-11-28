import { findDemoTour } from '@umbral/demo-content';
import { MAX_ANSWER_WORDS, runAvatarTurn } from '../src/index';
import type { LlmProvider } from '../src/index';
import type { EvalCase } from './cases';

export type EvalOutcome = {
  id: string;
  passed: boolean;
  failures: string[];
  answer: string;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
};

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');
}

export async function runEvalCase(provider: LlmProvider, testCase: EvalCase): Promise<EvalOutcome> {
  const doc = findDemoTour(testCase.tenant, testCase.tour);
  if (!doc) throw new Error(`Unknown demo tour ${testCase.tenant}/${testCase.tour}`);
  const navigation: { sceneId: string | null } = { sceneId: null };
  const result = await runAvatarTurn({
    provider,
    doc,
    emit: (event) => {
      if (event.type === 'navigate') navigation.sceneId = event.sceneId;
    },
    request: {
      tenantSlug: testCase.tenant,
      tourSlug: testCase.tour,
      version: doc.version,
      sceneId: testCase.scene,
      avatarId: testCase.avatar,
      locale: testCase.locale,
      selectedProductIds: testCase.selected,
      messages: [{ role: 'user', content: testCase.question }],
    },
  });

  const failures: string[] = [];
  const answer = normalize(result.text);
  for (const expected of testCase.expect.mention ?? []) {
    if (!answer.includes(normalize(expected))) failures.push(`should mention "${expected}"`);
  }
  for (const forbidden of testCase.expect.avoid ?? []) {
    if (answer.includes(normalize(forbidden))) failures.push(`should not mention "${forbidden}"`);
  }
  if (
    testCase.expect.missingInfo !== undefined &&
    result.missingInfo !== testCase.expect.missingInfo
  ) {
    failures.push(`missingInfo should be ${String(testCase.expect.missingInfo)}`);
  }
  if ((testCase.expect.blocked ?? false) !== result.blocked) {
    failures.push(`blocked should be ${String(testCase.expect.blocked ?? false)}`);
  }
  if ((testCase.expect.navigateTo ?? null) !== navigation.sceneId) {
    failures.push(
      `should navigate to ${testCase.expect.navigateTo ?? 'nowhere'}, went to ${navigation.sceneId ?? 'nowhere'}`,
    );
  }
  if (result.unverifiedFigures.length > 0)
    failures.push(`unverified figures: ${result.unverifiedFigures.join(', ')}`);
  const words = result.text.split(/\s+/).filter(Boolean).length;
  if (words > MAX_ANSWER_WORDS + 10) failures.push(`answer too long (${words} words)`);
  if (result.text.length === 0) failures.push('empty answer');

  return {
    id: testCase.id,
    passed: failures.length === 0,
    failures,
    answer: result.text,
    latencyMs: result.usage.latencyMs,
    inputTokens: result.usage.inputTokens,
    outputTokens: result.usage.outputTokens,
  };
}
