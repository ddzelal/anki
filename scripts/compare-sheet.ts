/**
 * Uporedi stari Google Sheet sa bazom, reč po reč.
 *
 * Služi za mir u glavi posle migracije: dokazuje da nijedna reč nije izgubljena i da se
 * tekst i lekcija poklapaju. Ništa ne menja — samo čita i ispisuje.
 *
 * Pokretanje:
 *   pnpm proveri-reci
 */
import { pool } from '../lib/db';
import { fetchCardsFromSheet } from '../lib/sheets';

function brojLekcije(naziv: string): number {
  const c = naziv.replace(/\D/g, '');
  return c ? parseInt(c, 10) : Number.MAX_SAFE_INTEGER;
}

async function main() {
  const sheet = await fetchCardsFromSheet();
  const { rows } = await pool.query(
    `select w.card_key, w.front, w.back, l.naziv as lekcija
     from public.anki_words w
     join public.anki_lessons l on l.id = w.lesson_id
     where w.arhivirana = false`,
  );

  const uBazi = new Map(rows.map((r) => [String(r.card_key), r]));
  const uSheetu = new Map<string, (typeof sheet)[number]>();
  const duplikati: string[] = [];
  for (const c of sheet) {
    if (uSheetu.has(c.key)) duplikati.push(`${c.front} / ${c.back}`);
    else uSheetu.set(c.key, c);
  }

  console.log('=== BROJANJE ===');
  console.log(`  Google Sheet: ${sheet.length} redova, ${uSheetu.size} jedinstvenih (duplikata: ${duplikati.length})`);
  console.log(`  Baza:         ${uBazi.size} aktivnih reči`);

  const fale = [...uSheetu.keys()].filter((k) => !uBazi.has(k));
  const viska = [...uBazi.keys()].filter((k) => !uSheetu.has(k));
  let razlikaTeksta = 0;
  for (const [k, c] of uSheetu) {
    const b = uBazi.get(k);
    if (!b) continue;
    if (String(b.front) !== c.front || String(b.back) !== c.back || String(b.lekcija) !== c.lesson) {
      if (razlikaTeksta < 5) {
        console.log(`    razlika: baza "${b.front}/${b.back}/${b.lekcija}" vs sheet "${c.front}/${c.back}/${c.lesson}"`);
      }
      razlikaTeksta++;
    }
  }

  console.log('\n=== POREĐENJE ===');
  console.log(`  ima u Sheet-u a nema u bazi: ${fale.length}`);
  for (const k of fale.slice(0, 10)) {
    const c = uSheetu.get(k)!;
    console.log(`     ${c.front}  →  ${c.back}   (${c.lesson})`);
  }
  console.log(`  ima u bazi a nema u Sheet-u: ${viska.length}  (očekivano ako je admin dodavao reči kroz panel)`);
  for (const k of viska.slice(0, 10)) {
    const b = uBazi.get(k)!;
    console.log(`     ${b.front}  →  ${b.back}   (${b.lekcija})`);
  }
  console.log(`  razlika u tekstu ili lekciji: ${razlikaTeksta}  (očekivano ako je admin ispravljao tekst)`);

  console.log('\n=== PO LEKCIJAMA ===');
  const s = new Map<string, number>();
  for (const c of uSheetu.values()) s.set(c.lesson, (s.get(c.lesson) ?? 0) + 1);
  const b = new Map<string, number>();
  for (const r of uBazi.values()) b.set(String(r.lekcija), (b.get(String(r.lekcija)) ?? 0) + 1);

  for (const l of [...new Set([...s.keys(), ...b.keys()])].sort((x, y) => brojLekcije(x) - brojLekcije(y))) {
    const a = s.get(l) ?? 0;
    const c = b.get(l) ?? 0;
    console.log(`  ${l.padEnd(12)} sheet ${String(a).padStart(4)}   baza ${String(c).padStart(4)}   ${a === c ? 'OK' : 'RAZLIKA'}`);
  }

  if (duplikati.length) {
    console.log('\n=== duplikati u Sheet-u (ista kartica upisana dvaput) ===');
    for (const d of duplikati) console.log('  ', d);
    console.log('  Uvezeni su jednom — ista kartica ne sme postojati dvaput.');
  }

  console.log(
    fale.length === 0
      ? '\nZaključak: nijedna reč iz Sheet-a ne nedostaje u bazi.'
      : `\nZaključak: ${fale.length} reči iz Sheet-a NEMA u bazi — proveri gore.`,
  );

  await pool.end();
}

main().catch((e) => {
  console.error('Greška:', e);
  process.exit(1);
});
