/**
 * Sigurnosna provera pre puštanja u produkciju.
 *
 * Dokazuje glavno obećanje novog modela: **nijedan student ne može da izgubi iz
 * vidokruga reč na kojoj je već radio** — čak ni ako se režim prebaci na "po grupama"
 * PRE nego što je raspored podešen (tj. kad nijedna lekcija nije otvorena nikome).
 *
 * To je tačno scenario koji je i izazvao prijavljeni bag, pa se ovde eksplicitno testira.
 *
 * Pokretanje:
 *   pnpm tsx --env-file=.env.local scripts/verify-visibility.ts
 */
import { pool } from '../lib/db';
import { visibleWords } from '../lib/access';
import { buildStudy } from '../lib/cards';
import { getSettings } from '../lib/settings';

async function main() {
  const settings = await getSettings(true);

  const { rows: studenti } = await pool.query(
    `select u.id, u.display_name, count(r.card_key)::int napredak
     from public.anki_users u
     join public.anki_reviews r on r.user_id = u.id
     group by u.id, u.display_name
     order by napredak desc`,
  );

  console.log(`Provera za ${studenti.length} studenata koji imaju napredak.\n`);

  let palo = 0;
  let bezSadrzajaZaDanas = 0;
  const primeri: string[] = [];

  for (const s of studenti) {
    const id = Number(s.id);

    // najstroži mogući scenario: filtriranje po grupama uključeno, raspored prazan
    const vidljive = await visibleWords(id, { isAdmin: false, mode: 'groups' });
    const kljucevi = new Set(vidljive.map((w) => w.key));

    const { rows: napredak } = await pool.query(
      `select card_key from public.anki_reviews where user_id = $1`,
      [id],
    );
    const izgubljene = napredak.filter((r) => !kljucevi.has(String(r.card_key)));

    if (izgubljene.length > 0) {
      palo++;
      if (primeri.length < 5) {
        primeri.push(`${s.display_name}: ${izgubljene.length} od ${napredak.length} reči bi nestalo`);
      }
      continue;
    }

    const study = await buildStudy(id, vidljive, settings);
    if (study.stats.due === 0 && study.stats.aheadAvailable === 0) bezSadrzajaZaDanas++;
  }

  console.log('=== REZULTAT ===');
  if (palo === 0) {
    console.log(`✅ Svih ${studenti.length} studenata zadržava SVAKU reč na kojoj je radio,`);
    console.log('   čak i u najstrožem režimu sa praznim rasporedom.');
  } else {
    console.log(`❌ ${palo} studenata bi izgubilo reči iz vidokruga:`);
    for (const p of primeri) console.log(`   ${p}`);
    process.exitCode = 1;
  }

  console.log(`\nStudenata koji trenutno nemaju ništa za danas (ni "vežbaj još"): ${bezSadrzajaZaDanas}`);
  console.log('(to je normalno — znači da su sve odradili i čekaju sledeći termin)');

  await pool.end();
}

main().catch((e) => {
  console.error('Greška:', e);
  process.exit(1);
});
