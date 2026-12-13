#!/usr/bin/env node
/**
 * scripts/deploy-bundle-once.mjs — replace the live .next with ONE verified bundle, once.
 *
 * Why this exists
 *   The Plesk scheduled task (250) is a reusable deploy hook and is intentionally disabled
 *   after the incident. Re-enabling it means a stored command that any later click can run
 *   again. The supported host shell that has Node 20 on PATH is the Node.js console
 *   (`npm explore next -- node …`), and it strips quotes, so a long shell one-liner with
 *   `'…'`/`"…"` literals cannot be pasted there. This script takes only bare words, so it can
 *   be started from that console and executed exactly once:
 *
 *     explore next -- node /var/www/vhosts/nongkatistore.com/httpdocs/tmp/nk-deploy/deploy-bundle-once.mjs \
 *       --root=/var/www/vhosts/nongkatistore.com/httpdocs \
 *       --url=https://raw.githubusercontent.com/NatOhm/nong-kati-site/<artifact-commit>/deploy-bundle.tar.gz?cb=$$ \
 *       --sha256=<artifact sha256> --build-id=<BUILD_ID> --build-number=<n> --git-sha=<source sha>
 *
 *   It does not schedule anything, does not touch task 250, and does not need `curl`, `tar`,
 *   `sha256sum` or `grep` on the host: download (fetch), hashing (node:crypto), gunzip
 *   (node:zlib) and the tar reader are all inside Node.
 *
 * What it refuses to do
 *   · deploy bytes whose SHA-256 is not the approved one (gate 1);
 *   · deploy a bundle whose BUILD_ID / BUILD_NUMBER / GIT_SHA stamps are not the approved
 *     ones (gates 2–4) — checked AFTER extraction and BEFORE anything in the docroot moves;
 *   · swap when the current `.next` is missing, because then there is nothing to preserve in
 *     `.next.old` (`--allow-missing-next` exists for a first install, not for a release);
 *   · write outside `--root` (absolute paths and `..` in the tar are refused).
 *
 * Order of the swap is the documented one: non-.next entries are copied in first, then the
 * old `.next` is renamed to `.next.old`, then the staged `.next` is renamed into place, then
 * `extract-check.txt` and `tmp/restart.txt` are written. `.next.old` therefore always holds
 * the previous build until the next deploy.
 *
 * Usage
 *   node scripts/deploy-bundle-once.mjs --root=<docroot> --sha256=… --build-id=… \
 *     --build-number=… --git-sha=… (--url=<https url> | --bundle=<local file>)
 *
 *   --dry-run               verify and stage only; nothing in the docroot is replaced
 *   --allow-missing-next    permit a swap with no existing .next (first install only)
 *   --keep-stage            keep .next-stage after success (default: removed)
 *
 * Exit: 0 deployed (or dry-run verified) · 1 verification failed · 2 usage/host problem.
 * The docroot is unchanged on every non-zero exit.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const argv = process.argv.slice(2);
const arg = (name) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : '';
};
const has = (name) => argv.includes(`--${name}`);

const MAX_BYTES = 64 * 1024 * 1024;
const MAX_UNPACKED = 512 * 1024 * 1024;

const log = (message) => console.log(`· ${message}`);
const die = (message) => {
  console.error(`✖ deploy-once: ${message}`);
  process.exit(2);
};
const fail = (message) => {
  console.error(`✖ deploy-once: ${message}`);
  process.exit(1);
};

if (has('help') || argv.includes('-h')) {
  console.log(
    [
      'deploy-bundle-once — verify one bundle and swap it into the docroot',
      '',
      '  --root=<docroot>        required, e.g. /var/www/vhosts/nongkatistore.com/httpdocs',
      '  --sha256=<hex>          required, the approved artifact checksum',
      '  --build-id=<id>         required, the approved .next/BUILD_ID',
      '  --build-number=<n>      required, the approved .next/BUILD_NUMBER',
      '  --git-sha=<sha>         required, the approved .next/GIT_SHA',
      '  --url=<https url>       download the bundle',
      '  --bundle=<local file>   read the bundle from disk instead (offline rehearsal)',
      '  --dry-run               verify and stage only',
      '  --allow-missing-next    first install only',
      '  --keep-stage            keep .next-stage after success',
      '',
      'Exit: 0 deployed · 1 verification failed · 2 usage/host problem',
    ].join('\n'),
  );
  process.exit(0);
}

const ROOT = arg('root');
const URL_ARG = arg('url');
const BUNDLE = arg('bundle');
const EXPECT_SHA = arg('sha256').toLowerCase();
const EXPECT_BUILD_ID = arg('build-id');
const EXPECT_BUILD_NUMBER = arg('build-number');
const EXPECT_GIT_SHA = arg('git-sha').toLowerCase();
const DRY_RUN = has('dry-run');
const ALLOW_MISSING_NEXT = has('allow-missing-next');
const KEEP_STAGE = has('keep-stage');

if (!ROOT) die('--root=<docroot> is required.');
if (!URL_ARG && !BUNDLE) die('pass --url=<https url> or --bundle=<local file>.');
if (!/^[a-f0-9]{64}$/.test(EXPECT_SHA)) die('--sha256 must be 64 hex characters.');
if (!EXPECT_BUILD_ID) die('--build-id is required.');
if (!/^\d+$/.test(EXPECT_BUILD_NUMBER)) die('--build-number must be a number.');
if (!/^[a-f0-9]{40}$/.test(EXPECT_GIT_SHA)) die('--git-sha must be a 40-character source sha.');
if (!fs.existsSync(ROOT) || !fs.statSync(ROOT).isDirectory()) die(`--root does not exist: ${ROOT}`);

const root = path.resolve(ROOT);
const stage = path.join(root, '.next-stage');
const nextDir = path.join(root, '.next');
const oldDir = path.join(root, '.next.old');

const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');

async function load() {
  if (BUNDLE) {
    log(`reading ${BUNDLE}`);
    const stat = fs.statSync(BUNDLE);
    if (stat.size > MAX_BYTES) die(`bundle is ${stat.size} bytes — larger than the ${MAX_BYTES} limit`);
    return fs.readFileSync(BUNDLE);
  }
  log(`downloading ${URL_ARG}`);
  let res;
  try {
    res = await fetch(URL_ARG, {
      redirect: 'follow',
      signal: AbortSignal.timeout(180_000),
      headers: { 'cache-control': 'no-cache', pragma: 'no-cache' },
    });
  } catch (error) {
    die(`download failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!res.ok) die(`download failed: HTTP ${res.status}`);
  const declared = Number(res.headers.get('content-length') || 0);
  if (declared > MAX_BYTES) die(`download is ${declared} bytes — larger than the ${MAX_BYTES} limit`);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > MAX_BYTES) die(`download is ${buffer.length} bytes — larger than the ${MAX_BYTES} limit`);
  log(`downloaded ${buffer.length} bytes`);
  return buffer;
}

/** Minimal ustar/GNU/PAX reader: names, files, dirs, symlinks. Enough for a Next bundle. */
function untar(buffer) {
  const entries = [];
  let offset = 0;
  let longName = null;
  let longLink = null;
  const field = (header, from, length) => {
    const slice = header.subarray(from, from + length);
    const end = slice.indexOf(0);
    return slice.subarray(0, end === -1 ? slice.length : end).toString('utf8');
  };
  while (offset + 512 <= buffer.length) {
    const header = buffer.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    const name = field(header, 0, 100);
    const mode = parseInt(field(header, 100, 8).trim() || '644', 8);
    const size = parseInt(field(header, 124, 12).trim() || '0', 8);
    const type = String.fromCharCode(header[156] || 48);
    const linkname = field(header, 157, 100);
    const prefix = field(header, 345, 155);
    const dataStart = offset + 512;
    const data = buffer.subarray(dataStart, dataStart + size);
    if (dataStart + size > buffer.length) fail('the tar is truncated (a file runs past the end of the archive)');

    if (type === 'L') longName = field(data, 0, data.length);
    else if (type === 'K') longLink = field(data, 0, data.length);
    else if (type === 'x' || type === 'X') {
      const text = data.toString('utf8');
      const named = /(?:^|\n)\d+ path=([^\n]+)/.exec(text);
      const linked = /(?:^|\n)\d+ linkpath=([^\n]+)/.exec(text);
      if (named) longName = named[1];
      if (linked) longLink = linked[1];
    } else {
      const full = longName || (prefix ? `${prefix}/${name}` : name);
      entries.push({ path: full, type, mode, data, linkname: longLink || linkname });
      longName = null;
      longLink = null;
    }
    offset = dataStart + Math.ceil(size / 512) * 512;
  }
  return entries;
}

/** Refuse anything that would land outside the docroot. */
function safePath(entryPath) {
  const normalised = entryPath.replace(/\\/g, '/').replace(/\/+$/, '');
  if (!normalised) return '';
  if (normalised.startsWith('/') || /^[A-Za-z]:/.test(normalised)) fail(`tar contains an absolute path: ${entryPath}`);
  const parts = normalised.split('/');
  if (parts.includes('..')) fail(`tar contains a parent path: ${entryPath}`);
  return parts.join('/');
}

function writeEntries(entries, target) {
  fs.mkdirSync(target, { recursive: true });
  let files = 0;
  const skipped = [];
  for (const entry of entries) {
    const relative = safePath(entry.path);
    if (!relative) continue;
    const destination = path.join(target, relative);
    const directory = entry.type === '5' || relative.endsWith('/');
    if (directory) {
      fs.mkdirSync(destination, { recursive: true });
      continue;
    }
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    if (entry.type === '0' || entry.type === '\u0000' || entry.type === '7') {
      fs.writeFileSync(destination, entry.data, { mode: entry.mode & 0o777 || 0o644 });
      files += 1;
    } else if (entry.type === '2') {
      fs.symlinkSync(entry.linkname, destination);
      skipped.push(`symlink ${relative} → ${entry.linkname}`);
    } else if (entry.type === '1') {
      const source = path.join(target, safePath(entry.linkname));
      if (fs.existsSync(source)) fs.copyFileSync(source, destination);
      else skipped.push(`hardlink ${relative} (target missing)`);
    } else {
      skipped.push(`${entry.type} ${relative}`);
    }
  }
  return { files, skipped };
}

const readText = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : '');

async function main() {
  // Gate 1 — the approved bytes.
  const bundle = await load();
  const actualSha = sha256(bundle);
  if (actualSha !== EXPECT_SHA) {
    fail(`SHA-256 mismatch: got ${actualSha}, expected ${EXPECT_SHA}. Nothing was changed.`);
  }
  log(`sha256 ok · ${actualSha} · ${bundle.length} bytes`);

  // Gates 2–4 need an extracted tree; unpack into the docroot's stage dir only after gate 1.
  let unpacked;
  try {
    unpacked = zlib.gunzipSync(bundle, { maxOutputLength: MAX_UNPACKED });
  } catch (error) {
    fail(`gunzip failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  log(`gzip ok · ${unpacked.length} bytes unpacked`);

  const entries = untar(unpacked);
  if (entries.length < 50) fail(`only ${entries.length} entries in the tar — this is not a Next bundle`);

  fs.rmSync(stage, { recursive: true, force: true });
  const { files, skipped } = writeEntries(entries, stage);
  log(`extracted ${files} files in ${entries.length} entries`);
  for (const note of skipped) log(`skipped ${note}`);

  const failed = [];
  const buildId = readText(path.join(stage, '.next/BUILD_ID'));
  const buildNumber = readText(path.join(stage, '.next/BUILD_NUMBER'));
  const gitSha = readText(path.join(stage, '.next/GIT_SHA'));
  const version = readText(path.join(stage, '.next/VERSION'));

  if (buildId !== EXPECT_BUILD_ID) failed.push(`BUILD_ID is "${buildId}", expected "${EXPECT_BUILD_ID}"`);
  if (buildNumber !== EXPECT_BUILD_NUMBER) failed.push(`BUILD_NUMBER is "${buildNumber}", expected "${EXPECT_BUILD_NUMBER}"`);
  if (gitSha !== EXPECT_GIT_SHA && !gitSha.startsWith(`${EXPECT_GIT_SHA}-`)) {
    failed.push(`GIT_SHA is "${gitSha}", expected "${EXPECT_GIT_SHA}"`);
  }
  log(`stamps · BUILD_ID ${buildId} · BUILD_NUMBER ${buildNumber} · git ${gitSha} · version ${version}`);

  for (const required of ['server.js', 'package.json', 'next.config.js', 'prisma/schema.prisma', 'public']) {
    if (!fs.existsSync(path.join(stage, required))) failed.push(`required file missing: ${required}`);
  }
  if (!version) failed.push('required file missing: .next/VERSION');

  if (failed.length > 0) {
    for (const line of failed) console.error(`✖ ${line}`);
    fail('bundle does not match the approved identity. Nothing was changed; .next-stage is kept for inspection.');
  }

  // Identity of what is being replaced, so the log proves the rollback source.
  const currentBuildId = readText(path.join(nextDir, 'BUILD_ID'));
  const currentGitSha = readText(path.join(nextDir, 'GIT_SHA'));
  if (!fs.existsSync(nextDir)) {
    if (!ALLOW_MISSING_NEXT) fail('there is no .next to preserve in .next.old — refusing to swap');
  } else {
    log(`replacing BUILD_ID ${currentBuildId || '(none)'} · git ${currentGitSha || '(none)'} → ${buildId}`);
  }

  const summary = {
    result: DRY_RUN ? 'verified' : 'deployed',
    root,
    sha256: actualSha,
    bytes: bundle.length,
    buildId,
    buildNumber,
    gitSha,
    version,
    files,
    replaced: { buildId: currentBuildId || null, gitSha: currentGitSha || null },
    stage: DRY_RUN ? stage : null,
    at: new Date().toISOString(),
  };

  if (DRY_RUN) {
    console.log(JSON.stringify(summary, null, 2));
    log('dry run: the docroot was not changed; .next-stage holds the verified tree');
    return;
  }

  // Copy every top-level entry except .next, then swap .next last.
  for (const name of fs.readdirSync(stage)) {
    if (name === '.next') continue;
    fs.cpSync(path.join(stage, name), path.join(root, name), { recursive: true, force: true });
  }
  fs.rmSync(oldDir, { recursive: true, force: true });
  fs.renameSync(nextDir, oldDir);
  fs.renameSync(path.join(stage, '.next'), nextDir);
  fs.mkdirSync(path.join(root, 'tmp'), { recursive: true });
  fs.writeFileSync(path.join(root, 'extract-check.txt'), `${buildId}\n${gitSha}\n`);
  fs.writeFileSync(path.join(root, 'tmp/restart.txt'), `${new Date().toISOString()}\n`);
  if (!KEEP_STAGE) fs.rmSync(stage, { recursive: true, force: true });

  const oldBuildId = readText(path.join(oldDir, 'BUILD_ID'));
  summary.rollback = { buildId: oldBuildId || null };

  // Prove the docroot now serves the approved stamps, not the staged copies.
  if (readText(path.join(nextDir, 'BUILD_ID')) !== buildId) fail('the swap did not land: .next/BUILD_ID does not read back');
  if (oldBuildId !== currentBuildId) fail(`.next.old reads "${oldBuildId}", expected "${currentBuildId}"`);

  console.log(JSON.stringify(summary, null, 2));
  log(`done · .next is ${buildId} · .next.old is ${oldBuildId || '(none)'} · restart signalled via tmp/restart.txt`);
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
