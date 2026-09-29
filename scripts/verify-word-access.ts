/**
 * Regresioni test za pristup na nivou pojedinačne reči.
 *
 * Pravi privremenog testnog korisnika i testnu grupu, prođe kroz sve prelaze
 * (cela lekcija -> deo -> nazad), pa sve obriše. Nijedan pravi student se ne dira.
 *
 * Poslednje dve provere su najvažnije: dokazuju da ni izuzetak `allowed = false`
 * ne može studentu da oduzme reč na kojoj je već radio.
 *
 * Pokretanje:
 *   pnpm proveri-pristup
 */
import { pool } from '../lib/db';
import { visibleWords, setAccess, setLessonWords, getGroupWordSummary, getLessonWords, removeAccess, setGroupLessons } from '../lib/access';

const KURS = 'TEST-KURS-9999';
const GRUPA = 'TEST-GRUPA-9999';
const SUB = 'test-word-access-9999';

let pao = 0;
function proveri(opis: string, uslov: boolean, detalj = '') {
  console.log(`  ${uslov ? 'OK  ' : 'PALO'}  ${opis}${detalj ? '   (' + detalj + ')' : ''}`);
  if (!uslov) pao++;
}

async function main() {
  // testni korisnik
  const { rows: u } = await pool.query(
    `insert into public.anki_users (moodle_sub, display_name) values ($1, 'TEST') returning id`, [SUB]);
  const uid = Number(u[0].id);
  await pool.query(
    `insert into public.anki_user_groups (user_id, course_id, course_name, group_id, group_name)
     values ($1,$2,'Test kurs',$3,'Test grupa')`, [uid, KURS, GRUPA]);

  const { rows: lek } = await pool.query(
    `select l.id, l.naziv, count(w.id)::int n from public.anki_lessons l
     join public.anki_words w on w.lesson_id=l.id and w.arhivirana=false
     group by l.id, l.naziv order by l.redosled limit 2`);
  const [L1, L2] = lek.map((r: { id: unknown; naziv: unknown; n: unknown }) => ({ id: Number(r.id), naziv: String(r.naziv), n: Number(r.n) }));
  console.log(`Testne lekcije: ${L1.naziv} (${L1.n} reči), ${L2.naziv} (${L2.n} reči)\n`);

  const vidi = async () => (await visibleWords(uid, { isAdmin: false, mode: 'groups' })).length;

  console.log('1) Ništa nije otvoreno');
  proveri('vidi 0 reči', await vidi() === 0);

  console.log('\n2) Cela lekcija 1');
  await setAccess({ courseId: KURS, groupId: GRUPA, lessonId: L1.id, openFrom: null });
  proveri(`vidi ${L1.n}`, await vidi() === L1.n, String(await vidi()));
  let s = await getGroupWordSummary(KURS, GRUPA);
  proveri("režim je 'cela'", s.find(x=>x.lessonId===L1.id)?.rezim === 'cela');

  console.log('\n3) Samo 5 reči iz lekcije 1 (ono što je Sheet radio)');
  const reci = await getLessonWords(KURS, GRUPA, L1.id);
  proveri('sve reči su trenutno kvačirane', reci.every(r=>r.otvorena));
  const pet = reci.slice(0,5).map(r=>r.id);
  const rez = await setLessonWords({ courseId: KURS, groupId: GRUPA, lessonId: L1.id, wordIds: pet });
  proveri("vraćeni režim 'delimicno'", rez.rezim === 'delimicno');
  proveri('vidi tačno 5', await vidi() === 5, String(await vidi()));
  s = await getGroupWordSummary(KURS, GRUPA);
  const s1 = s.find(x=>x.lessonId===L1.id)!;
  proveri(`sažetak kaže 5 od ${L1.n}`, s1.otvoreno === 5 && s1.ukupno === L1.n, `${s1.otvoreno}/${s1.ukupno}`);
  const { rows: la } = await pool.query(`select count(*)::int n from public.anki_access where course_id=$1 and group_id=$2 and lesson_id=$3`, [KURS,GRUPA,L1.id]);
  proveri('lekcija više nema red u anki_access (izbor je tačan spisak)', la[0].n === 0);

  console.log('\n4) Delimična lekcija 1 + cela lekcija 2 istovremeno');
  await setAccess({ courseId: KURS, groupId: GRUPA, lessonId: L2.id, openFrom: null });
  proveri(`vidi ${5 + L2.n}`, await vidi() === 5 + L2.n, String(await vidi()));
  s = await getGroupWordSummary(KURS, GRUPA);
  proveri("lekcija 1 ostala 'delimicno'", s.find(x=>x.lessonId===L1.id)?.rezim === 'delimicno');
  proveri("lekcija 2 je 'cela'", s.find(x=>x.lessonId===L2.id)?.rezim === 'cela');

  console.log('\n5) Datum na budućnost sakriva delimično otvorene reči? (ne — lekcija 2 čeka)');
  await setAccess({ courseId: KURS, groupId: GRUPA, lessonId: L2.id, openFrom: '2099-01-01' });
  proveri(`vidi opet samo 5`, await vidi() === 5, String(await vidi()));

  console.log('\n6) Sve reči kvačirane = nazad na celu lekciju');
  await setLessonWords({ courseId: KURS, groupId: GRUPA, lessonId: L1.id, wordIds: reci.map(r=>r.id) });
  s = await getGroupWordSummary(KURS, GRUPA);
  proveri("režim opet 'cela'", s.find(x=>x.lessonId===L1.id)?.rezim === 'cela');
  const { rows: wa } = await pool.query(`select count(*)::int n from public.anki_word_access where course_id=$1 and group_id=$2`, [KURS,GRUPA]);
  proveri('nema zaostalih izuzetaka u bazi', wa[0].n === 0);

  console.log('\n7) Grubi potez „otvoreno do lekcije 1" briše izuzetke');
  await setLessonWords({ courseId: KURS, groupId: GRUPA, lessonId: L1.id, wordIds: pet });
  await setGroupLessons({ courseId: KURS, groupId: GRUPA, lessonIds: [L1.id] });
  proveri(`vidi celu lekciju 1 (${L1.n})`, await vidi() === L1.n, String(await vidi()));
  const { rows: wa2 } = await pool.query(`select count(*)::int n from public.anki_word_access where course_id=$1 and group_id=$2`, [KURS,GRUPA]);
  proveri('izuzeci obrisani', wa2[0].n === 0);

  console.log('\n8) Zatvaranje lekcije briše i izuzetke');
  await setLessonWords({ courseId: KURS, groupId: GRUPA, lessonId: L1.id, wordIds: pet });
  await removeAccess(KURS, GRUPA, L1.id);
  proveri('vidi 0', await vidi() === 0, String(await vidi()));

  console.log('\n9) ZAŠTITA: napredak se vidi i kad je sve zatvoreno');
  const { rows: k } = await pool.query(
    `select card_key from public.anki_words where arhivirana=false limit 3`);
  for (const r of k) {
    await pool.query(
      `insert into public.anki_reviews (user_id, card_key, state, due, stability, difficulty,
        elapsed_days, scheduled_days, reps, lapses, learning_steps, last_review)
       values ($1,$2,0,now(),0,0,0,0,1,0,0,now())`, [uid, r.card_key]);
  }
  proveri('vidi svoje 3 reči iako ništa nije otvoreno', await vidi() === 3, String(await vidi()));

  console.log('\n10) ZAŠTITA: izuzetak allowed=false NE oduzima započetu reč');
  await setAccess({ courseId: KURS, groupId: GRUPA, lessonId: L1.id, openFrom: null });
  await setLessonWords({ courseId: KURS, groupId: GRUPA, lessonId: L1.id, wordIds: [] });
  const { rows: mojiKljucevi } = await pool.query(`select card_key from public.anki_reviews where user_id=$1`, [uid]);
  const vidljive = await visibleWords(uid, { isAdmin: false, mode: 'groups' });
  const set = new Set(vidljive.map(w=>w.key));
  proveri('sve reči sa napretkom su i dalje vidljive',
    mojiKljucevi.every((r: { card_key: unknown })=>set.has(String(r.card_key))), `${vidljive.length} vidljivih`);

  // čišćenje
  await pool.query(`delete from public.anki_word_access where course_id=$1`, [KURS]);
  await pool.query(`delete from public.anki_access where course_id=$1`, [KURS]);
  await pool.query(`delete from public.anki_reviews where user_id=$1`, [uid]);
  await pool.query(`delete from public.anki_user_groups where user_id=$1`, [uid]);
  await pool.query(`delete from public.anki_users where id=$1`, [uid]);
  const { rows: ost } = await pool.query(
    `select (select count(*) from public.anki_users where moodle_sub=$1)::int u,
            (select count(*) from public.anki_access where course_id=$2)::int a,
            (select count(*) from public.anki_word_access where course_id=$2)::int w`, [SUB, KURS]);
  console.log(`\nČišćenje: users=${ost[0].u} access=${ost[0].a} word_access=${ost[0].w}`);

  console.log(pao === 0 ? '\n=== SVE PROŠLO ===' : `\n=== ${pao} PROVERA PALO ===`);
  await pool.end();
  process.exit(pao === 0 ? 0 : 1);
}
main().catch(async (e) => { console.error(e); process.exit(1); });
