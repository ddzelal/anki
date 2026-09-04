/**
 * Jednokratna popravka postojećih rasporeda.
 *
 * Do sada je `maximum_interval` bio ts-fsrs default = 36500 dana (100 godina), pa je
 * "Lako" gurao reči 60–240 dana unapred. Studentima su se kartice praznile i dobijali
 * su samo dnevnu kvotu novih reči — što je izgledalo kao da im se napredak resetovao.
 *
 * Skripta skraćuje svaki termin koji je dalji od `maximum_interval` iz `anki_settings`.
 * Ne dira ni jedno drugo polje FSRS stanja — samo `due` i `scheduled_days`.
 *
 * Pokretanje:
 *   pnpm tsx --env-file=.env.local scripts/recap-intervals.ts            # dry-run
 *   pnpm tsx --env-file=.env.local scripts/recap-intervals.ts --apply
 */
import { pool } from '../lib/db';
import { getSettings, maximumInterval } from '../lib/settings';

const APPLY = process.argv.includes('--apply');

async function main() {
  const settings = await getSettings(true);
  const max = maximumInterval(settings);

  console.log(APPLY ? '=== POPRAVKA (--apply) ===' : '=== DRY-RUN ===');
  console.log(`maximum_interval iz podešavanja: ${max} dana\n`);

  const { rows: pre } = await pool.query(
    `select count(*)::int ukupno,
            count(*) filter (where due > now() + ($1 || ' days')::interval)::int predugih,
            max(scheduled_days) najduzi
     from public.anki_reviews`,
    [max],
  );
  console.log(`Kartica ukupno: ${pre[0].ukupno}`);
  console.log(`Sa terminom preko ${max} dana: ${pre[0].predugih}`);
  console.log(`Najduži interval sada: ${pre[0].najduzi} dana\n`);

  if (pre[0].predugih === 0) {
    console.log('Nema šta da se skraćuje.');
    await pool.end();
    return;
  }

  const { rows: pogodjeni } = await pool.query(
    `select u.display_name, count(*)::int n
     from public.anki_reviews r join public.anki_users u on u.id = r.user_id
     where r.due > now() + ($1 || ' days')::interval
     group by 1 order by n desc limit 10`,
    [max],
  );
  console.log('Najviše pogođenih studenata:');
  for (const p of pogodjeni) console.log(`  ${p.display_name}: ${p.n} kartica se vraća u opticaj`);

  const { rows: raspored } = await pool.query(
    `select round(count(*)::numeric / $1, 1) prosek_dnevno
     from public.anki_reviews where due > now() + ($1 || ' days')::interval`,
    [max],
  );
  console.log(`\nDodatno opterećenje: ~${raspored[0].prosek_dnevno} kartica dnevno ukupno, raspoređeno preko ${max} dana.`);

  if (!APPLY) {
    console.log('\nDry-run gotov. Za stvarnu izmenu dodaj --apply');
    await pool.end();
    return;
  }

  // Termin se skraćuje na (poslednje ponavljanje + max), a ako toga nema, na (sada + max).
  const res = await pool.query(
    `update public.anki_reviews
     set due = least(due, coalesce(last_review, now()) + ($1 || ' days')::interval),
         scheduled_days = least(scheduled_days, $1::int)
     where due > now() + ($1 || ' days')::interval`,
    [max],
  );

  const { rows: posle } = await pool.query(
    `select max(scheduled_days) najduzi,
            count(*) filter (where due > now() + ($1 || ' days')::interval)::int jos_predugih
     from public.anki_reviews`,
    [max],
  );

  console.log(`\nOK — skraćeno ${res.rowCount} kartica.`);
  console.log(`Najduži interval sada: ${posle[0].najduzi} dana, preostalo predugih: ${posle[0].jos_predugih}.`);

  await pool.end();
}

main().catch((e) => {
  console.error('Greška:', e);
  process.exit(1);
});
