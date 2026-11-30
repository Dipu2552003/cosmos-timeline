// Criterion 2.A: UI components must use design tokens, not raw colour literals.
// Scans src/ui/** (excluding the theme folder, where tokens are defined).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../src/ui/', import.meta.url));
const EXCLUDE = ['theme'];
const PATTERN = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/g;

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (!EXCLUDE.includes(name)) walk(p);
    } else if (/\.(css|tsx?)$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(p);
  }
})(ROOT);

const problems = [];
for (const f of files) {
  readFileSync(f, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (line.includes('tokens-ignore')) return;
      for (const m of line.matchAll(PATTERN)) problems.push(`${relative(ROOT, f)}:${i + 1}  ${m[0]}`);
    });
}
if (problems.length) {
  console.error(`Raw colour literals found in src/ui (use var(--c-*) tokens):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`tokens: ${files.length} UI files use tokens only`);
