#!/usr/bin/env node
/**
 * Make seeded NPC service affiliations public.
 *
 * NPCs are synthetic, curated personas. Their service is part of the profile
 * we authored (for example "Polícia Civil" or "US Air Force") and must match
 * what the Discover card and the expanded profile show. Member privacy
 * settings are untouched: only `is_npc = true` rows are changed.
 *
 *   node scripts/npc-service-visibility.mjs             # dry run
 *   node scripts/npc-service-visibility.mjs --apply     # backup + update
 *   node scripts/npc-service-visibility.mjs --rollback backups/<file>.json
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

async function request(pathname, options = {}) {
  const res = await fetch(`${REST}${pathname}`, { ...options, headers: { ...HEADERS, ...(options.headers || {}) } });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`${options.method || 'GET'} ${pathname} -> ${res.status} ${body.slice(0, 300)}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

async function allNpcs() {
  const rows = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const page = await request(
      `/profiles?select=id,name,service,privacy&is_npc=eq.true&order=id&limit=${pageSize}&offset=${offset}`
    );
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows;
}

async function patchPrivacy(id, privacy) {
  await request(`/profiles?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ privacy }),
  });
}

async function rollback(file) {
  if (!file || !fs.existsSync(file)) {
    console.error('--rollback needs a backup file written by --apply.');
    process.exit(1);
  }
  const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rows = Array.isArray(backup.rows) ? backup.rows : [];
  console.log(`Restoring ${rows.length} NPC privacy records from ${file}...`);
  let done = 0;
  for (const row of rows) {
    await patchPrivacy(row.id, row.oldPrivacy);
    done++;
    process.stdout.write(`\rrestored ${done}/${rows.length}`);
  }
  console.log(`\nRestored ${done} NPC privacy records.`);
}

async function main() {
  if (rollbackIndex >= 0) {
    await rollback(rollbackFile);
    return;
  }

  const rows = await allNpcs();
  const changes = rows
    .filter((row) => row.privacy?.serviceVisibility !== 'public')
    .map((row) => ({
      id: row.id,
      name: row.name,
      service: row.service || null,
      oldPrivacy: row.privacy || {},
      newPrivacy: { ...(row.privacy || {}), serviceVisibility: 'public' },
    }));

  console.log(`NPC profiles: ${rows.length}`);
  console.log(`Need public service: ${changes.length}`);
  if (apply && changes.length) {
    const dir = path.join(root, 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = path.join(dir, `npc-service-visibility-${stamp}.json`);
    fs.writeFileSync(file, JSON.stringify({ createdAt: new Date().toISOString(), rows: changes }, null, 2));
    console.log(`Backup: ${path.relative(root, file)}`);

    let done = 0;
    for (const change of changes) {
      await patchPrivacy(change.id, change.newPrivacy);
      done++;
      process.stdout.write(`\rupdated ${done}/${changes.length}`);
    }
    console.log(`\nUpdated ${done} NPC profiles.`);

    const after = await allNpcs();
    const remaining = after.filter((row) => row.privacy?.serviceVisibility !== 'public').length;
    console.log(`Remaining NPCs without public service: ${remaining}`);
    if (remaining) process.exitCode = 1;
    return;
  }

  const sample = changes.slice(0, 8).map((row) => ({ name: row.name, service: row.service, old: row.oldPrivacy.serviceVisibility }));
  if (sample.length) console.log(JSON.stringify(sample, null, 2));
  if (!apply && changes.length) console.log('Dry run only. Re-run with --apply to write.');
  else if (!changes.length) console.log('Every NPC already has public service.');
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
