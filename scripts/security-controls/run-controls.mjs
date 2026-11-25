/**
 * Control harness for detect-credential-examples.mjs.
 *
 * Proves the detector is right, not merely silent:
 *   - every synthetic positive is caught at the exact path:line
 *   - no emitted byte contains any synthetic credential value
 *   - the clean placeholder fixture exits 0 with no findings
 *
 *   node security-workstream/controls/run-controls.mjs
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const detector = path.join(here, '..', 'detect-credential-examples.mjs');

const EXPECTED = [
  ['positives/case-01-nongmail.txt', 2, 'non-Gmail identity + password, one line'],
  ['positives/case-02-multiline.md', 3, 'identity and password on separate lines'],
  ['positives/case-03-decoy.md', 3, 'placeholder-word decoy above a real-looking pair'],
  ['positives/case-04-fenced.md', 6, 'docs fenced block'],
  ['positives/case-05-template.ts', 1, 'template string with \\n escapes'],
  ['positives/case-06-placeholder-wording-with-pair.md', 1, 'placeholder wording AND a pair on the same line'],
];

/** Values that must never appear in the detector's output. */
const SENTINELS = [
  'Q7w-sunset-42', 'kati-mailbox.org', 'M9#cobalt', 'streambox-mail.net',
  'R4$indigo', 'dramabox-mail.org', 'K3y-lantern-88', 'postbox-mail.com',
  'T8!amber-key', 'bingemail.net', 'V2$marigold', 'mailhaven.org',
];

const run = (target) => {
  try {
    const out = execFileSync(process.execPath, [detector, target, '--json'], { encoding: 'utf8' });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status ?? 1, out: String(e.stdout ?? '') };
  }
};

let failures = 0;
const check = (ok, label, detail = '') => {
  console.log(`${ok ? '✔' : '✖'} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
};

// ── positives (scan the parent so paths are reported as positives/…) ──────────
const pos = run(here);
let parsed = { findings: [] };
try {
  parsed = JSON.parse(pos.out);
} catch {
  check(false, 'positives: detector emitted parseable JSON', pos.out.slice(0, 120));
}
const at = new Set((parsed.findings ?? []).map((f) => `${f.rel}:${f.line}`));

for (const [rel, line, label] of EXPECTED) {
  check(at.has(`${rel}:${line}`), `caught ${rel}:${line}`, label);
}
check(pos.code === 1, 'positives exit code is 1', `got ${pos.code}`);
check(
  (parsed.findings ?? []).every((f) => !f.informational),
  'no positive is mislabelled informational',
);

for (const s of SENTINELS) {
  check(!pos.out.includes(s), `output never contains ${s.slice(0, 2)}… (sentinel redacted in this log)`);
}

// ── clean ────────────────────────────────────────────────────────────────────
const clean = run(path.join(here, 'clean'));
let cleanParsed = { findings: [] };
try {
  cleanParsed = JSON.parse(clean.out);
} catch {
  check(false, 'clean: detector emitted parseable JSON', clean.out.slice(0, 120));
}
check(clean.code === 0, 'clean fixture exit code is 0', `got ${clean.code}`);
check((cleanParsed.findings ?? []).length === 0, 'clean fixture yields no findings', JSON.stringify(cleanParsed.findings ?? []));

// ── value-level placeholder judgement ────────────────────────────────────────
check(
  at.has('positives/case-06-placeholder-wording-with-pair.md:1'),
  'a line carrying placeholder wording still fires when it also carries a real pair',
);

console.log(`\n${failures === 0 ? 'ALL CONTROLS PASS' : `${failures} CONTROL(S) FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
