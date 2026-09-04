/**
 * Popuni `anki_user_groups` za SVE upisane studente, iz Moodle-a.
 *
 * Bez ovoga se tabela puni tek kad se student sam prijavi kroz Moodle, pa admin panel
 * na početku prikazuje "svi su bez grupe". Ovako Dzenis odmah vidi pravu sliku i može
 * da podesi raspored pre nego što uključi režim "po grupama".
 *
 * Bezbedno je pokretati koliko god puta — samo osvežava članstvo.
 * Studenti koji još nikad nisu ušli u aplikaciju se preskaču (nemaju red u `anki_users`);
 * njihovo članstvo se upiše pri prvom launch-u.
 *
 * Pokretanje:
 *   pnpm tsx --env-file=.env.local scripts/sync-groups.ts            # dry-run
 *   pnpm tsx --env-file=.env.local scripts/sync-groups.ts --apply
 */
import { pool } from '../lib/db';
import { fetchCourses, fetchEnrolledUsers } from '../lib/moodle';
import { syncUserGroups } from '../lib/access';

const APPLY = process.argv.includes('--apply');

async function main() {
  console.log(APPLY ? '=== SINHRONIZACIJA (--apply) ===\n' : '=== DRY-RUN ===\n');

  const kursevi = await fetchCourses();
  if (kursevi.length === 0) {
    console.error('Moodle nije vratio nijedan kurs — proveri MOODLE_WS_TOKEN i');
    console.error('da li je core_course_get_courses_by_field odobren u External service-u.');
    process.exit(1);
  }
  console.log(`Kurseva: ${kursevi.length}\n`);

  // Moodle sub -> naš user_id (samo za one koji su bar jednom ušli u app)
  const { rows } = await pool.query(`select id, moodle_sub from public.anki_users`);
  const poznati = new Map<string, number>(rows.map((r) => [String(r.moodle_sub), Number(r.id)]));

  let upisanih = 0;
  let preskocenih = 0;
  let bezGrupe = 0;

  for (const kurs of kursevi) {
    const korisnici = await fetchEnrolledUsers(String(kurs.id));
    if (korisnici.length === 0) continue;

    const saGrupom = korisnici.filter((u) => u.groups.length > 0);
    console.log(`kurs ${kurs.id} — ${kurs.fullname}`);
    console.log(`   upisanih: ${korisnici.length}, u nekoj grupi: ${saGrupom.length}`);

    for (const u of korisnici) {
      const userId = poznati.get(String(u.id));
      if (!userId) {
        preskocenih++;
        continue;
      }
      if (u.groups.length === 0) {
        bezGrupe++;
        continue;
      }
      if (APPLY) {
        await syncUserGroups(
          userId,
          String(kurs.id),
          u.groups.map((g) => ({ id: g.id, name: g.name })),
          kurs.fullname,
        );
      }
      upisanih++;
    }
  }

  console.log('\n=== REZULTAT ===');
  console.log(`  članstava ${APPLY ? 'upisano' : 'bi bilo upisano'}: ${upisanih}`);
  console.log(`  upisanih u kurs ali ni u jednoj grupi: ${bezGrupe}`);
  console.log(`  preskočeno (nikad nisu ušli u aplikaciju): ${preskocenih}`);

  if (APPLY) {
    const { rows: stanje } = await pool.query(
      `select count(distinct user_id)::int studenata, count(*)::int clanstava
       from public.anki_user_groups`,
    );
    console.log(`\n  u bazi sada: ${stanje[0].studenata} studenata, ${stanje[0].clanstava} članstava.`);
  } else {
    console.log('\nDry-run gotov. Za stvarni upis dodaj --apply');
  }

  await pool.end();
}

main().catch((e) => {
  console.error('Greška:', e);
  process.exit(1);
});
