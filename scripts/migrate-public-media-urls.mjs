#!/usr/bin/env node
/**
 * Move public profile-photo URLs from the R2 development host to the custom
 * media host WITHOUT copying or deleting any objects. The custom domain points
 * at the same bucket, so this only rewrites the stored URL prefix.
 *
 *   node scripts/migrate-public-media-urls.mjs              # dry run + verify
 *   node scripts/migrate-public-media-urls.mjs --apply      # backup + rewrite
 *   node scripts/migrate-public-media-urls.mjs --rollback backups/<file>.json
 *
 * Only `profiles.photos` values on the old public R2 host are changed. Private
 * chat/verification media are stored as object keys and are intentionally not
 * rewritten to the public media domain.
 *
 * Every new URL is checked with an HTTP request before any row is written. A
 * JSON backup of every changed row is written before the first update.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseEnv(file) {
  const values = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  return values;
}

const env = parseEnv(path.join(root, '.env'));

const SUPABASE_URL = (env.SUPABASE_URL || '').trim().replace(/\/$/, '');
const SERVICE_KEY = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('.env needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const REST = `${SUPABASE_URL}/rest/v1`;
const HEADERS = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
};

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const rollbackIndex = args.indexOf('--rollback');
const rollbackFile = rollbackIndex >= 0 ? args[rollbackIndex + 1] : '';
const fromArg = args.find((arg) => arg.startsWith('--from='));
const toArg = args.find((arg) => arg.startsWith('--to='));

const OLD_BASE = (fromArg ? fromArg.slice('--from='.length) : 'https://pub-90fd040b0f2f472da193086253476916.r2.dev')
  .trim()
  .replace(/\/$/, '');
const NEW_BASE = (toArg ? toArg.slice('--to='.length) : 'https://media.wassaadating.com')
  .trim()
  .replace(/\/$/, '');

if (!/^https:\/\//i.test(OLD_BASE) || !/^https:\/\//i.test(NEW_BASE)) {
  console.error('Both --from and --to must be HTTPS origins.');
  process.exit(1);
}
if (OLD_BASE === NEW_BASE) {
  console.error('--from and --to are the same origin.');
  process.exit(1);
}

function isOldPublicUrl(value) {
  return typeof value === 'string' && value.startsWith(`${OLD_BASE}/`);
}

function rewriteUrl(value) {
  if (!isOldPublicUrl(value)) return value;
  return `${NEW_BASE}${value.slice(OLD_BASE.length)}`;
}

function isAlreadyNew(value) {
  return typeof value === 'string' && value.startsWith(`${NEW_BASE}/`);
}

async function rest(pathname, options = {}) {
  const res = await fetch(`${REST}${pathname}`, {
    ...options,
    headers: { ...HEADERS, ...(options.headers || {}) },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`REST ${options.method || 'GET'} ${pathname} failed (${res.status}): ${body.slice(0, 300)}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

async function allProfiles() {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await rest(`/profiles?select=id,name,is_npc,photos&order=id&offset=${offset}&limit=1000`);
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return rows;
}

async function probe(url, attempts = 3) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      let res = await fetch(url, { method: 'HEAD', redirect: 'follow' });
      if (res.status === 405) {
        res = await fetch(url, { headers: { Range: 'bytes=0-0' }, redirect: 'follow' });
      }
      if (res.status === 200 || res.status === 206) {
        return { ok: true, status: res.status, bytes: res.headers.get('content-length') || '?' };
      }
      if (attempt === attempts) return { ok: false, status: res.status };
    } catch (error) {
      if (attempt === attempts) return { ok: false, status: `error: ${error.message}` };
    }
  }
  return { ok: false, status: 'unknown' };
}

async function verifyUrls(urls) {
  let index = 0;
  const failures = [];
  const workers = Array.from({ length: 20 }, async () => {
    while (true) {
      const current = index++;
      if (current >= urls.length) return;
      const url = urls[current];
      const result = await probe(url);
      if (!result.ok) failures.push({ url, ...result });
    }
  });
  await Promise.all(workers);
  return failures;
}

function summarize(rows) {
  let changedRows = 0;
  let changedRefs = 0;
  let alreadyNew = 0;
  let untouched = 0;
  const unique = new Set();
  const changes = [];

  for (const row of rows) {
    const photos = Array.isArray(row.photos) ? row.photos : [];
    const next = photos.map(rewriteUrl);
    const refs = photos.filter(isOldPublicUrl).length;
    for (const photo of photos) {
      if (isOldPublicUrl(photo)) unique.add(photo);
      else if (isAlreadyNew(photo)) alreadyNew++;
      else untouched++;
    }
    if (refs > 0) {
      changedRows++;
      changedRefs += refs;
      changes.push({ id: row.id, name: row.name, is_npc: row.is_npc, before: photos, after: next });
    }
  }

  return { changedRows, changedRefs, alreadyNew, untouched, unique, changes };
}

function backupPath() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  return path.join(root, 'backups', `public-media-urls-${stamp}.json`);
}

async function applyChanges(summary) {
  fs.mkdirSync(path.join(root, 'backups'), { recursive: true });
  const file = backupPath();
  const backup = {
    createdAt: new Date().toISOString(),
    oldBase: OLD_BASE,
    newBase: NEW_BASE,
    profiles: summary.changes,
  };
  fs.writeFileSync(file, `${JSON.stringify(backup, null, 2)}\n`, { mode: 0o600 });
  console.log(`\nBackup written: ${path.relative(root, file)} (${summary.changes.length} profiles)`);

  let done = 0;
  for (const change of summary.changes) {
    await rest(`/profiles?id=eq.${encodeURIComponent(change.id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ photos: change.after }),
    });
    done++;
    if (done % 50 === 0) console.log(`  updated ${done}/${summary.changes.length}`);
  }
  console.log(`Updated ${done} profiles. Backup: ${path.relative(root, file)}`);
  return file;
}

async function rollback(file) {
  const backup = JSON.parse(fs.readFileSync(path.resolve(root, file), 'utf8'));
  if (!Array.isArray(backup.profiles)) throw new Error('Backup does not contain a profiles array.');
  console.log(`Rolling back ${backup.profiles.length} profiles from ${file}`);
  for (const row of backup.profiles) {
    await rest(`/profiles?id=eq.${encodeURIComponent(row.id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ photos: row.before }),
    });
  }
  console.log('Rollback complete.');
}

if (rollbackFile) {
  await rollback(rollbackFile);
  process.exit(0);
}

console.log(`Old public base: ${OLD_BASE}`);
console.log(`New public base: ${NEW_BASE}`);
console.log(apply ? 'Mode: APPLY' : 'Mode: DRY RUN (no writes)');

const rows = await allProfiles();
const summary = summarize(rows);
console.log(`Profiles scanned: ${rows.length}`);
console.log(`Profiles to change: ${summary.changedRows}`);
console.log(`URL references to change: ${summary.changedRefs}`);
console.log(`Unique URLs to verify: ${summary.unique.size}`);
console.log(`Already on new base: ${summary.alreadyNew}`);
console.log(`Other/local values left alone: ${summary.untouched}`);

if (!summary.changedRows) {
  console.log('Nothing to migrate.');
  process.exit(0);
}

console.log('\nVerifying every new URL before writing...');
const failures = await verifyUrls([...summary.unique].map(rewriteUrl));
if (failures.length) {
  console.error(`\n${failures.length} URL(s) failed verification. Nothing was written.`);
  console.error(JSON.stringify(failures.slice(0, 20), null, 2));
  process.exit(1);
}
console.log('All new URLs returned HTTP 200/206.');

if (!apply) {
  console.log('\nDry run passed. Re-run with --apply to write the URL changes.');
  process.exit(0);
}

const backup = await applyChanges(summary);

console.log('\nRe-scanning to confirm no old URLs remain...');
const after = await allProfiles();
const oldLeft = after.reduce((count, row) => count + (Array.isArray(row.photos) ? row.photos.filter(isOldPublicUrl).length : 0), 0);
if (oldLeft) {
  console.error(`${oldLeft} old URL reference(s) remain. Roll back with:`);
  console.error(`  node scripts/migrate-public-media-urls.mjs --rollback ${path.relative(root, backup)}`);
  process.exit(1);
}
console.log('Migration verified: 0 old public URLs remain in profiles.photos.');
console.log(`Rollback command: node scripts/migrate-public-media-urls.mjs --rollback ${path.relative(root, backup)}`);
