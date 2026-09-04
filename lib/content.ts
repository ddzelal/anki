import { pool } from './db';
import { cardKey } from './cardkey';

/**
 * Sadržaj (lekcije + reči) živi u bazi i uređuje se kroz admin panel.
 * Google Sheet se više NE čita u runtime-u — ostao je samo `scripts/import-sheet.ts`
 * za jednokratni uvoz i povremeni bulk-unos.
 *
 * VAŽNO: `card_key` se računa SAMO pri kreiranju reči i posle se ne menja.
 * Zbog toga admin sme da ispravi tipfeler ili doda harekete, a napredak studenata
 * (`anki_reviews.card_key`) preživi izmenu. Ranije se ključ računao na svako čitanje,
 * pa je svaka izmena teksta tiho resetovala napredak.
 */

export interface Lesson {
  id: number;
  naziv: string;
  redosled: number;
  brojReci?: number;
}

export interface Word {
  id: number;
  lessonId: number;
  lesson: string;
  front: string;
  back: string;
  key: string;
  redosled: number;
  arhivirana: boolean;
}

interface WordRow {
  id: string | number;
  lesson_id: string | number;
  lesson: string;
  front: string;
  back: string;
  card_key: string;
  redosled: number;
  arhivirana: boolean;
}

function toWord(r: WordRow): Word {
  return {
    id: Number(r.id),
    lessonId: Number(r.lesson_id),
    lesson: r.lesson,
    front: r.front,
    back: r.back,
    key: r.card_key,
    redosled: r.redosled,
    arhivirana: r.arhivirana,
  };
}

const SELECT_WORDS = `
  select w.id, w.lesson_id, l.naziv as lesson, w.front, w.back,
         w.card_key, w.redosled, w.arhivirana
  from public.anki_words w
  join public.anki_lessons l on l.id = w.lesson_id`;

const ORDER_WORDS = ` order by l.redosled, l.naziv, w.redosled, w.id`;

/** Sve aktivne (nearhivirane) reči, u redosledu lekcija pa redosledu unutar lekcije. */
export async function getActiveWords(): Promise<Word[]> {
  const { rows } = await pool.query(`${SELECT_WORDS} where w.arhivirana = false${ORDER_WORDS}`);
  return (rows as WordRow[]).map(toWord);
}

/** Sve reči uključujući arhivirane — za admin panel. */
export async function getAllWords(lessonId?: number): Promise<Word[]> {
  const where = lessonId ? ` where w.lesson_id = $1` : '';
  const { rows } = await pool.query(
    `${SELECT_WORDS}${where}${ORDER_WORDS}`,
    lessonId ? [lessonId] : [],
  );
  return (rows as WordRow[]).map(toWord);
}

export async function getLessons(): Promise<Lesson[]> {
  const { rows } = await pool.query(
    `select l.id, l.naziv, l.redosled,
            count(w.id) filter (where w.arhivirana = false)::int as broj_reci
     from public.anki_lessons l
     left join public.anki_words w on w.lesson_id = l.id
     group by l.id, l.naziv, l.redosled
     order by l.redosled, l.naziv`,
  );
  return rows.map((r) => ({
    id: Number(r.id),
    naziv: String(r.naziv),
    redosled: Number(r.redosled),
    brojReci: Number(r.broj_reci),
  }));
}

/* ────────────────────────────── admin CRUD ────────────────────────────── */

export async function createLesson(naziv: string, redosled?: number): Promise<Lesson> {
  const ime = naziv.trim();
  if (!ime) throw new Error('Naziv lekcije ne sme biti prazan');
  const { rows } = await pool.query(
    `insert into public.anki_lessons (naziv, redosled)
     values ($1, coalesce($2, (select coalesce(max(redosled), 0) + 1 from public.anki_lessons)))
     on conflict (naziv) do update set naziv = excluded.naziv
     returning id, naziv, redosled`,
    [ime, redosled ?? null],
  );
  const r = rows[0];
  return { id: Number(r.id), naziv: String(r.naziv), redosled: Number(r.redosled) };
}

export async function renameLesson(id: number, naziv: string, redosled?: number): Promise<void> {
  const ime = naziv.trim();
  if (!ime) throw new Error('Naziv lekcije ne sme biti prazan');
  await pool.query(
    `update public.anki_lessons
     set naziv = $2, redosled = coalesce($3, redosled)
     where id = $1`,
    [id, ime, redosled ?? null],
  );
}

/**
 * Nova reč. Ključ se izvodi iz front+back; ako takva reč već postoji (isti par),
 * vraća se postojeća umesto duplikata — deck ima homografe pa je par jedina bezbedna
 * mera jedinstvenosti.
 */
export async function createWord(input: {
  lessonId: number;
  front: string;
  back: string;
  redosled?: number;
}): Promise<Word> {
  const front = input.front.trim();
  const back = input.back.trim();
  if (!front || !back) throw new Error('Reč mora imati i prednju i zadnju stranu');

  const { rows } = await pool.query(
    `insert into public.anki_words (lesson_id, front, back, card_key, redosled)
     values ($1, $2, $3, $4,
             coalesce($5, (select coalesce(max(redosled), 0) + 1
                           from public.anki_words where lesson_id = $1)))
     on conflict (card_key) do update set lesson_id = public.anki_words.lesson_id
     returning id`,
    [input.lessonId, front, back, cardKey(front, back), input.redosled ?? null],
  );
  const id = Number(rows[0].id);
  const w = await getWord(id);
  if (!w) throw new Error('Reč nije sačuvana');
  return w;
}

export async function getWord(id: number): Promise<Word | null> {
  const { rows } = await pool.query(`${SELECT_WORDS} where w.id = $1`, [id]);
  return rows.length ? toWord(rows[0] as WordRow) : null;
}

/**
 * Izmena reči. `card_key` se NAMERNO ne dira — napredak studenata ostaje vezan
 * za istu karticu i posle ispravke teksta.
 */
export async function updateWord(
  id: number,
  patch: { front?: string; back?: string; lessonId?: number; redosled?: number; arhivirana?: boolean },
): Promise<void> {
  const front = patch.front?.trim();
  const back = patch.back?.trim();
  if (front === '' || back === '') throw new Error('Reč mora imati i prednju i zadnju stranu');

  await pool.query(
    `update public.anki_words set
       front = coalesce($2, front),
       back = coalesce($3, back),
       lesson_id = coalesce($4, lesson_id),
       redosled = coalesce($5, redosled),
       arhivirana = coalesce($6, arhivirana),
       updated_at = now()
     where id = $1`,
    [id, front ?? null, back ?? null, patch.lessonId ?? null, patch.redosled ?? null, patch.arhivirana ?? null],
  );
}

/**
 * Arhiviranje umesto brisanja — napredak u `anki_reviews` ostaje, a reč nestaje
 * iz opticaja. Pravo brisanje bi ostavilo siročiće i nepovratno pokvarilo statistiku.
 */
export async function archiveWord(id: number, arhivirana = true): Promise<void> {
  await pool.query(
    `update public.anki_words set arhivirana = $2, updated_at = now() where id = $1`,
    [id, arhivirana],
  );
}

/**
 * Bulk unos: red po red, `front<TAB>back` (ili više razmaka / tačka-zarez).
 * Vraća koliko je dodato i koliko je preskočeno kao duplikat.
 */
export async function bulkAddWords(
  lessonId: number,
  text: string,
): Promise<{ dodato: number; preskoceno: number; greske: string[] }> {
  const greske: string[] = [];
  let dodato = 0;
  let preskoceno = 0;

  const postojeci = new Set(
    (await pool.query(`select card_key from public.anki_words`)).rows.map((r) => String(r.card_key)),
  );

  const linije = text.split('\n').map((l) => l.trim()).filter(Boolean);
  for (const [i, linija] of linije.entries()) {
    const delovi = linija.split(/\t|;|\s{2,}/).map((d) => d.trim()).filter(Boolean);
    if (delovi.length < 2) {
      greske.push(`Red ${i + 1}: nedostaje prevod ("${linija.slice(0, 40)}")`);
      continue;
    }
    const front = delovi[0];
    const back = delovi.slice(1).join(' ');
    const key = cardKey(front, back);
    if (postojeci.has(key)) {
      preskoceno++;
      continue;
    }
    postojeci.add(key);
    await createWord({ lessonId, front, back });
    dodato++;
  }

  return { dodato, preskoceno, greske };
}
