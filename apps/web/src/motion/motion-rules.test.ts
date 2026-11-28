import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '../../../..');
const SOURCES = ['apps/web/src', 'packages/ui/src'];

const FORBIDDEN: { pattern: RegExp; reason: string }[] = [
  {
    pattern: /\banimate-(?!spin\b)[a-z-]+/g,
    reason: 'use a motion-* class instead of a Tailwind animation',
  },
  {
    pattern: /\b(?:duration|delay)-(?:\d|\[)/g,
    reason: 'durations and delays come from motion tokens',
  },
  { pattern: /\bease-[a-z[]/g, reason: 'easing comes from motion tokens' },
  { pattern: /\btransition-all\b/g, reason: 'transition only the properties that change' },
  { pattern: /\[(?:animation|transition)[-:]/g, reason: 'no hand-written animation values' },
  { pattern: /\banimation(?:Delay|Duration|Name)?\s*:/g, reason: 'use stagger() for delays' },
];

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('motion rules', () => {
  it('animates only through the shared motion system', () => {
    const violations: string[] = [];
    for (const source of SOURCES) {
      for (const file of sourceFiles(join(ROOT, source))) {
        const lines = readFileSync(file, 'utf8').split('\n');
        lines.forEach((line, index) => {
          for (const { pattern, reason } of FORBIDDEN) {
            for (const match of line.matchAll(pattern)) {
              violations.push(`${relative(ROOT, file)}:${index + 1} "${match[0]}" → ${reason}`);
            }
          }
        });
      }
    }
    expect(violations).toEqual([]);
  });
});
