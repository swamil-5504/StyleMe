#!/usr/bin/env node
/**
 * Reviews dependency changes in a PR: compares package.json and package-lock.json with the base branch,
 * lists what was added, removed or changed in the job summary, and
 *
 *   FAILS on  - a dependency installed from outside the npm registry (git, http, file, tarball URLs)
 *             - a lockfile entry without an integrity hash
 *   WARNS on  - newly added packages that run install scripts (they execute code on `npm install`)
 *             - major-version bumps of direct dependencies
 *
 * Usage: node scripts/ci/dependency-changes.mjs <base-ref>     e.g. origin/main
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';

const base = process.argv[2] ?? 'origin/main';

function readAt(ref, file) {
  try {
    return JSON.parse(execFileSync('git', ['show', `${ref}:${file}`], { encoding: 'utf8', maxBuffer: 1 << 28 }));
  } catch {
    return null;
  }
}

const headPkg = JSON.parse(readFileSync('package.json', 'utf8'));
const headLock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const basePkg = readAt(base, 'package.json') ?? {};
const baseLock = readAt(base, 'package-lock.json') ?? { packages: {} };

const directDeps = (pkg) => ({ ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) });
const major = (v) =>
  Number(
    String(v)
      .replace(/^[^\d]*/, '')
      .split('.')[0],
  );

const errors = [];
const warnings = [];
const rows = [];

// Direct dependencies (package.json)
const before = directDeps(basePkg);
const after = directDeps(headPkg);
for (const name of new Set([...Object.keys(before), ...Object.keys(after)])) {
  const a = before[name];
  const b = after[name];
  if (a === b) continue;
  rows.push(`| \`${name}\` | ${a ?? '—'} | ${b ?? 'removed'} |`);
  if (b && /^(git|http|https|file|github:|[\w-]+\/[\w-]+$)/.test(b)) {
    errors.push(`${name}: "${b}" does not come from the npm registry`);
  }
  if (a && b && Number.isFinite(major(a)) && Number.isFinite(major(b)) && major(a) !== major(b)) {
    warnings.push(`${name}: major version change ${a} → ${b}. Check its changelog for breaking changes`);
  }
}

// Every installed package (package-lock.json)
const basePackages = baseLock.packages ?? {};
let added = 0;
for (const [path, meta] of Object.entries(headLock.packages ?? {})) {
  if (path === '' || meta.link) continue;
  const name = path.replace(/^.*node_modules\//, '');
  if (meta.resolved && !meta.resolved.startsWith('https://registry.npmjs.org/')) {
    errors.push(`${name}@${meta.version}: resolved from ${meta.resolved}`);
  }
  if (!meta.integrity) errors.push(`${name}@${meta.version}: no integrity hash in package-lock.json`);
  if (!basePackages[path]) {
    added += 1;
    if (meta.hasInstallScript) warnings.push(`${name}@${meta.version} (new) runs an install script`);
  }
}

const summary = [
  '### Dependency changes',
  '',
  rows.length ? '| package | before | after |\n|---|---|---|\n' + rows.join('\n') : 'No direct dependency changes.',
  '',
  `Packages newly added to the lockfile (incl. transitive): **${added}**`,
  '',
  ...warnings.map((w) => `- ⚠️ ${w}`),
  ...errors.map((e) => `- ❌ ${e}`),
].join('\n');

console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
for (const w of warnings) console.log(`::warning::${w}`);
for (const e of errors) console.log(`::error::${e}`);
process.exit(errors.length ? 1 : 0);
