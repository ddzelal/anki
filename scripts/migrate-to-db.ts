/**
 * Prebacuje sadržaj iz Google Sheet-a u bazu i pravi nove tabele.
 * Posle ovoga aplikacija NE čita Sheet u runtime-u.
 *
 * Pokretanje:
 *   pnpm tsx --env-file=.env.local scripts/migrate-to-db.ts            # dry-run (samo prikaz)
 *   pnpm tsx --env-file=.env.local scripts/migrate-to-db.ts --apply    # stvarno upisuje
 *
 * Idempotentno — ponovno pokretanje ne duplira reči (upsert po card_key).
 *
 * SIGURNOSNA PROVERA: svih 239 `card_key` koje studenti već imaju u `anki_reviews`
 * MORA postojati među uvezenim rečima. Ako ijedan fali -> rollback, jer bi to značilo
 * da bi nekom studentu napredak postao siroče.
 */
import { pool } from '../lib/db';
import { fetchCardsFromSheet } from '../lib/sheets';
import { DEFAULTS } from '../lib/settings';

const APPLY = process.argv.includes('--apply');

const DDL = `
create table if not exists public.anki_lessons (
  id bigserial primary key,
  naziv text not null unique,
  redosled int not null default 0,
  created_at timestamptz default now()
);

create table if not exists public.anki_words (
  id bigserial primary key,
  lesson_id bigint not null references public.anki_lessons(id) on delete restrict,
  front text not null,
  back text not null,
  card_key text not null unique,
  redosled int not null default 0,
  arhivirana boolean not null default false,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists anki_words_lesson_idx on public.anki_words (lesson_id, redosled);

create table if not exists public.anki_access (
  id bigserial primary key,
  course_id text not null,
  course_name text,
  group_id text not null,
  group_name text,
  lesson_id bigint not null references public.anki_lessons(id) on delete cascade,
  open_from date,
  created_at timestamptz default now(),
  unique (course_id, group_id, lesson_id)
);

create table if not exists public.anki_user_groups (
  user_id bigint not null references public.anki_users(id) on delete cascade,
  course_id text not null,
  course_name text,
  group_id text not null,
  group_name text,
  seen_at timestamptz not null default now(),
  primary key (user_id, course_id, group_id)
);

create table if not exists public.anki_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz default now()
);

-- za "Poništi" poslednju ocenu: pamti stanje kartice PRE ocene
alter table public.anki_review_log add column if not exists prev_state jsonb;

-- RLS uključen bez policy-ja: tabele su nedostupne preko javnog PostgREST API-ja.
-- Server im pristupa direktnom Postgres konekcijom (pooler), koja zaobilazi RLS.
alter table public.anki_lessons     enable row level security;
alter table public.anki_words       enable row level security;
alter table public.anki_access      enable row level security;
alter table public.anki_user_groups enable row level security;
alter table public.anki_settings    enable row level security;
`;

async function main() {
  console.log(APPLY ? '=== MIGRACIJA (--apply) ===\n' : '=== DRY-RUN (ništa se ne upisuje) ===\n');

  // 1) Šta je u Sheet-u
  const cards = await fetchCardsFromSheet();
  const jedinstvene = new Map<string, (typeof cards)[number]>();
  let duplikata = 0;
  for (const c of cards) {
    if (jedinstvene.has(c.key)) {
      duplikata++;
      continue;
    }
    jedinstvene.set(c.key, c);
  }
  const reci = [...jedinstvene.values()];

  const lekcije: string[] = [];
  for (const c of reci) if (!lekcije.includes(c.lesson)) lekcije.push(c.lesson);

  console.log(`Sheet: ${cards.length} redova -> ${reci.length} jedinstvenih reči (${duplikata} duplikata preskočeno)`);
  console.log(`Lekcija: ${lekcije.length} (${lekcije.join(', ')})\n`);

  // 2) Šta studenti već imaju
  const { rows: postojeci } = await pool.query(
    `select distinct card_key from public.anki_reviews`,
  );
  const kljuceviNapretka = new Set(postojeci.map((r) => String(r.card_key)));
  const kljuceviReci = new Set(reci.map((c) => c.key));
  const siroci = [...kljuceviNapretka].filter((k) => !kljuceviReci.has(k));

  console.log(`Napredak u bazi: ${kljuceviNapretka.size} različitih kartica`);
  if (siroci.length) {
    console.error(`\n❌ PREKID: ${siroci.length} kartica ima napredak, a nema ih u Sheet-u.`);
    console.error('   Te reči su verovatno izmenjene ili obrisane u Sheet-u. Migracija bi im');
    console.error('   osirotila napredak. Vrati ih u Sheet pa pokreni ponovo.');
    console.error('   Primeri ključeva:', siroci.slice(0, 5).join(', '));
    process.exit(1);
  }
  console.log(`✅ Svih ${kljuceviNapretka.size} kartica sa napretkom postoji u Sheet-u — napredak preživljava.\n`);

  // 3) Šta je već u bazi
  const vecPostoji = await pool.query(`select to_regclass('public.anki_words') as t`);
  const tabelaPostoji = Boolean(vecPostoji.rows[0].t);
  let vecUvezeno = 0;
  if (tabelaPostoji) {
    const { rows } = await pool.query(`select count(*)::int n from public.anki_words`);
    vecUvezeno = Number(rows[0].n);
  }
  console.log(`Tabela anki_words ${tabelaPostoji ? `postoji (${vecUvezeno} reči)` : 'ne postoji — biće kreirana'}`);
  console.log(`Podešavanja koja se seeduju: ${JSON.stringify(DEFAULTS)}\n`);

  if (!APPLY) {
    console.log('Dry-run gotov. Ništa nije promenjeno.');
    console.log('Za stvarni upis: pnpm tsx --env-file=.env.local scripts/migrate-to-db.ts --apply');
    await pool.end();
    return;
  }

  // 4) Upis
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(DDL);

    const lessonId = new Map<string, number>();
    for (const [i, naziv] of lekcije.entries()) {
      const { rows } = await client.query(
        `insert into public.anki_lessons (naziv, redosled) values ($1, $2)
         on conflict (naziv) do update set redosled = excluded.redosled
         returning id`,
        [naziv, i + 1],
      );
      lessonId.set(naziv, Number(rows[0].id));
    }

    let ubaceno = 0;
    let azurirano = 0;
    const brojacPoLekciji = new Map<string, number>();
    for (const c of reci) {
      const r = (brojacPoLekciji.get(c.lesson) ?? 0) + 1;
      brojacPoLekciji.set(c.lesson, r);
      const { rows } = await client.query(
        `insert into public.anki_words (lesson_id, front, back, card_key, redosled)
         values ($1, $2, $3, $4, $5)
         on conflict (card_key) do update
           set lesson_id = excluded.lesson_id,
               redosled = excluded.redosled,
               updated_at = now()
         returning (xmax = 0) as novo`,
        [lessonId.get(c.lesson), c.front, c.back, c.key, r],
      );
      if (rows[0].novo) ubaceno++;
      else azurirano++;
    }

    for (const [key, value] of Object.entries(DEFAULTS)) {
      await client.query(
        `insert into public.anki_settings (key, value) values ($1, $2)
         on conflict (key) do nothing`,
        [key, value],
      );
    }

    // 5) Verifikacija PRE commit-a
    const { rows: provera } = await client.query(
      `select count(*)::int n from public.anki_reviews r
       where not exists (select 1 from public.anki_words w where w.card_key = r.card_key)`,
    );
    const osiroceno = Number(provera[0].n);
    if (osiroceno > 0) {
      await client.query('rollback');
      console.error(`❌ ROLLBACK: ${osiroceno} redova napretka bi ostalo bez reči. Ništa nije upisano.`);
      process.exit(1);
    }

    await client.query('commit');
    console.log(`OK — lekcija: ${lekcije.length}, reči novih: ${ubaceno}, ažuriranih: ${azurirano}.`);
    console.log(`Verifikacija: 0 osirotelih redova napretka od ${kljuceviNapretka.size} kartica.`);
    console.log(`access_mode = '${DEFAULTS.access_mode}' — studenti i dalje vide sve dok admin ne podesi raspored.`);
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }

  await pool.end();
}

main().catch((e) => {
  console.error('Migracija greška:', e);
  process.exit(1);
});
