/**
 * Doda `anki_word_access` — pristup na nivou POJEDINAČNE reči po grupi.
 *
 * Do sada je pristup bio samo po lekciji. Google Sheet je imao finiju kontrolu
 * (kvačica po reči po grupi) i ona nam i dalje treba: nekad grupa treba samo deo
 * lekcije. Lekcija ostaje brzi potez, a ovo je izuzetak koji je nadjačava.
 *
 * Pokretanje:
 *   pnpm tsx --env-file=.env.local scripts/add-word-access.ts          # samo prikaže
 *   pnpm tsx --env-file=.env.local scripts/add-word-access.ts --apply
 */
import { pool } from '../lib/db';

const DDL = `
create table if not exists public.anki_word_access (
  id bigserial primary key,
  course_id text not null,
  group_id text not null,
  word_id bigint not null references public.anki_words(id) on delete cascade,
  allowed boolean not null,
  created_at timestamptz default now(),
  unique (course_id, group_id, word_id)
);

create index if not exists anki_word_access_word_idx
  on public.anki_word_access (word_id);

-- RLS uključen bez policy-ja, kao i ostale anki_ tabele: nedostupna preko javnog
-- PostgREST-a, a server joj prilazi direktnom konekcijom koja RLS zaobilazi.
alter table public.anki_word_access enable row level security;
`;

async function main() {
  const apply = process.argv.includes('--apply');

  const { rows: postoji } = await pool.query(
    `select to_regclass('public.anki_word_access') as t`,
  );
  if (postoji[0].t) {
    const { rows } = await pool.query(
      `select count(*)::int n from public.anki_word_access`,
    );
    console.log(`Tabela anki_word_access već postoji (${rows[0].n} izuzetaka). Nema šta da se radi.`);
    await pool.end();
    return;
  }

  console.log('Kreira se tabela public.anki_word_access:');
  console.log('  (course_id, group_id, word_id) unique, allowed boolean');
  console.log('  allowed = true  -> reč je otvorena grupi i kad lekcija nije');
  console.log('  allowed = false -> reč je izuzeta iako je lekcija otvorena');
  console.log('  nema reda       -> reč prati svoju lekciju (i nove reči se same uključe)');

  if (!apply) {
    console.log('\nDry-run. Pokreni sa --apply da se stvarno kreira.');
    await pool.end();
    return;
  }

  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(DDL);
    await client.query('commit');
    console.log('\nGotovo — tabela kreirana.');
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }

  await pool.end();
}

main().catch((e) => {
  console.error('Greška:', e);
  process.exit(1);
});
