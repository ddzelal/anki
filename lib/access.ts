import { pool } from './db';
import type { Word } from './content';
import { getActiveWords } from './content';

/**
 * Ko koju reč vidi.
 *
 * Pravilo (i najvažniji red u celom sistemu):
 *
 *     vidljivo = (ono što je otvoreno nekoj mojoj grupi, čiji je datum otvaranja stigao)
 *                ∪ (sve na čemu već imam napredak)
 *
 * „Otvoreno grupi" ima dva nivoa, i finiji nadjačava grublji:
 *
 *     red u anki_word_access  ->  ta reč, bez obzira na lekciju (allowed true/false)
 *     nema reda               ->  reč prati svoju lekciju iz anki_access
 *
 * Zato lekcija znači „cela lekcija, uključujući i reči koje tek dodam", a skup redova
 * po reči znači „tačno ove reči". Dva režima se ne mešaju: lekcija koja ima izuzetke
 * nema red u anki_access (vidi setLessonWords).
 *
 * Onaj `∪` je zaštita: šta god admin promenio — grupu, datum, režim — student nastavlja
 * da ponavlja ono što je učio. Bez njega je svaka izmena pristupa studentu izgledala
 * kao da mu se napredak resetovao, što je i bio prijavljeni bag.
 *
 * Grupe se čitaju iz `anki_user_groups` (unija preko SVIH kurseva u kojima je student),
 * a ne iz session kolačića — student upisan u "kompletan kurs" i u module vidi sve što
 * mu je otvoreno, bez obzira iz kog kursa je pokrenuo aplikaciju.
 */

const TZ = 'Europe/Belgrade';

/**
 * „Reč w je otvorena bar jednoj grupi korisnika $1."
 *
 * Ocenjuje se po grupi, ne globalno: ako grupa A izuzme reč a grupa B je otvori,
 * student koji je u obe je vidi. Izuzetak (`anki_word_access`) nadjačava lekciju,
 * jer je finiji; kad izuzetka nema, reč prati svoju lekciju.
 */
const OTVORENO_GRUPI = `exists (
           select 1
           from public.anki_user_groups ug
           left join public.anki_word_access wa
             on wa.course_id = ug.course_id
            and wa.group_id = ug.group_id
            and wa.word_id = w.id
           where ug.user_id = $1
             and coalesce(wa.allowed, exists (
               select 1 from public.anki_access a
               where a.course_id = ug.course_id
                 and a.group_id = ug.group_id
                 and a.lesson_id = w.lesson_id
                 and (a.open_from is null
                      or a.open_from <= (now() at time zone '${TZ}')::date)
             ))
         )`;

export interface UserGroup {
  courseId: string;
  courseName: string | null;
  groupId: string;
  groupName: string | null;
}

export interface AccessRule {
  id: number;
  courseId: string;
  courseName: string | null;
  groupId: string;
  groupName: string | null;
  lessonId: number;
  lesson: string;
  openFrom: string | null; // 'YYYY-MM-DD' ili null = otvoreno odmah
  otvorena: boolean; // da li je datum već stigao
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

/**
 * Reči vidljive jednom korisniku.
 * `mode = 'open'` ili admin -> sve nearhivirane reči.
 */
export async function visibleWords(
  userId: number,
  opts: { isAdmin: boolean; mode: 'open' | 'groups' },
): Promise<Word[]> {
  if (opts.isAdmin || opts.mode === 'open') return getActiveWords();

  const { rows } = await pool.query(
    `select w.id, w.lesson_id, l.naziv as lesson, w.front, w.back,
            w.card_key, w.redosled, w.arhivirana
     from public.anki_words w
     join public.anki_lessons l on l.id = w.lesson_id
     where w.arhivirana = false
       and (
         ${OTVORENO_GRUPI}
         or exists (
           select 1 from public.anki_reviews r
           where r.user_id = $1 and r.card_key = w.card_key
         )
       )
     order by l.redosled, l.naziv, w.redosled, w.id`,
    [userId],
  );
  return (rows as WordRow[]).map(toWord);
}

/** Koliko reči bi student video da NEMA zaštite "∪ već započeto" — za admin dijagnostiku. */
export async function openWordCount(userId: number): Promise<number> {
  const { rows } = await pool.query(
    `select count(*)::int n
     from public.anki_words w
     where w.arhivirana = false and ${OTVORENO_GRUPI}`,
    [userId],
  );
  return Number(rows[0]?.n ?? 0);
}

/* ─────────────────────────── članstvo u grupama ─────────────────────────── */

export async function getUserGroups(userId: number): Promise<UserGroup[]> {
  const { rows } = await pool.query(
    `select course_id, course_name, group_id, group_name
     from public.anki_user_groups where user_id = $1
     order by course_id, group_name`,
    [userId],
  );
  return rows.map((r) => ({
    courseId: String(r.course_id),
    courseName: r.course_name ? String(r.course_name) : null,
    groupId: String(r.group_id),
    groupName: r.group_name ? String(r.group_name) : null,
  }));
}

/**
 * Osveži članstvo studenta za JEDAN kurs (poziva se pri svakom LTI launch-u).
 * Briše se samo taj kurs — članstva iz drugih kurseva ostaju netaknuta.
 */
export async function syncUserGroups(
  userId: number,
  courseId: string,
  groups: { id: string | number; name: string }[],
  courseName?: string | null,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(
      `delete from public.anki_user_groups where user_id = $1 and course_id = $2`,
      [userId, courseId],
    );
    for (const g of groups) {
      await client.query(
        `insert into public.anki_user_groups (user_id, course_id, course_name, group_id, group_name)
         values ($1, $2, $3, $4, $5)
         on conflict (user_id, course_id, group_id)
         do update set group_name = excluded.group_name, seen_at = now()`,
        [userId, courseId, courseName ?? null, String(g.id), g.name],
      );
    }
    await client.query('commit');
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}

/* ──────────────────────────── admin: raspored ──────────────────────────── */

/** Obriši sve izuzetke po reči koje grupa ima unutar jedne lekcije. */
const DELETE_WORD_RULES = `
  delete from public.anki_word_access wa
  using public.anki_words w
  where w.id = wa.word_id
    and wa.course_id = $1 and wa.group_id = $2 and w.lesson_id = $3`;

/** Sve grupe koje sistem zna — iz rasporeda i iz viđenih launch-eva. */
export async function getKnownGroups(): Promise<UserGroup[]> {
  const { rows } = await pool.query(
    `select course_id, max(course_name) course_name, group_id, max(group_name) group_name
     from (
       select course_id, course_name, group_id, group_name from public.anki_user_groups
       union all
       select course_id, course_name, group_id, group_name from public.anki_access
     ) s
     group by course_id, group_id
     order by max(course_name) nulls last, course_id, max(group_name)`,
  );
  return rows.map((r) => ({
    courseId: String(r.course_id),
    courseName: r.course_name ? String(r.course_name) : null,
    groupId: String(r.group_id),
    groupName: r.group_name ? String(r.group_name) : null,
  }));
}

export async function getAccessRules(): Promise<AccessRule[]> {
  const { rows } = await pool.query(
    `select a.id, a.course_id, a.course_name, a.group_id, a.group_name,
            a.lesson_id, l.naziv as lesson, a.open_from::text as open_from,
            (a.open_from is null or a.open_from <= (now() at time zone '${TZ}')::date) as otvorena
     from public.anki_access a
     join public.anki_lessons l on l.id = a.lesson_id
     order by a.course_name nulls last, a.group_name, l.redosled, l.naziv`,
  );
  return rows.map((r) => ({
    id: Number(r.id),
    courseId: String(r.course_id),
    courseName: r.course_name ? String(r.course_name) : null,
    groupId: String(r.group_id),
    groupName: r.group_name ? String(r.group_name) : null,
    lessonId: Number(r.lesson_id),
    lesson: String(r.lesson),
    openFrom: r.open_from ? String(r.open_from) : null,
    otvorena: Boolean(r.otvorena),
  }));
}

/**
 * Otvori CELU lekciju grupi. `openFrom = null` -> odmah.
 *
 * Briše izuzetke po reči za tu lekciju: „cela lekcija" i „tačno ove reči" su dva
 * režima koja se ne smeju preklapati, inače se ne zna šta je admin poslednje hteo.
 */
export async function setAccess(input: {
  courseId: string;
  courseName?: string | null;
  groupId: string;
  groupName?: string | null;
  lessonId: number;
  openFrom?: string | null;
}): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(
      `insert into public.anki_access
         (course_id, course_name, group_id, group_name, lesson_id, open_from)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (course_id, group_id, lesson_id)
       do update set open_from = excluded.open_from,
                     course_name = coalesce(excluded.course_name, public.anki_access.course_name),
                     group_name = coalesce(excluded.group_name, public.anki_access.group_name)`,
      [
        input.courseId,
        input.courseName ?? null,
        input.groupId,
        input.groupName ?? null,
        input.lessonId,
        input.openFrom ?? null,
      ],
    );
    await client.query(DELETE_WORD_RULES, [input.courseId, input.groupId, input.lessonId]);
    await client.query('commit');
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Postavi TAČNO ove lekcije kao otvorene za grupu — sve ostalo se zatvara.
 * Jedan poziv umesto šesnaest, pa admin panel može da radi "otvoreno do lekcije N"
 * jednim potezom. Datumi već postavljenih lekcija se čuvaju.
 *
 * Ovo je grubi potez i namerno briše SVE izuzetke po reči koje grupa ima: posle njega
 * važi „cele lekcije 1..N". Ko je pažljivo birao reči, koristi setLessonWords.
 */
export async function setGroupLessons(input: {
  courseId: string;
  courseName?: string | null;
  groupId: string;
  groupName?: string | null;
  lessonIds: number[];
}): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(
      `delete from public.anki_access
       where course_id = $1 and group_id = $2
         and not (lesson_id = any($3::bigint[]))`,
      [input.courseId, input.groupId, input.lessonIds],
    );
    await client.query(
      `delete from public.anki_word_access where course_id = $1 and group_id = $2`,
      [input.courseId, input.groupId],
    );
    for (const lessonId of input.lessonIds) {
      await client.query(
        `insert into public.anki_access
           (course_id, course_name, group_id, group_name, lesson_id, open_from)
         values ($1, $2, $3, $4, $5, null)
         on conflict (course_id, group_id, lesson_id)
         do update set course_name = coalesce(excluded.course_name, public.anki_access.course_name),
                       group_name = coalesce(excluded.group_name, public.anki_access.group_name)`,
        [input.courseId, input.courseName ?? null, input.groupId, input.groupName ?? null, lessonId],
      );
    }
    await client.query('commit');
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Zatvori lekciju za grupu — i celu i pojedinačno izabrane reči iz nje.
 * Napredak studenata ostaje vidljiv (pravilo "∪ već započeto").
 */
export async function removeAccess(
  courseId: string,
  groupId: string,
  lessonId: number,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(
      `delete from public.anki_access
       where course_id = $1 and group_id = $2 and lesson_id = $3`,
      [courseId, groupId, lessonId],
    );
    await client.query(DELETE_WORD_RULES, [courseId, groupId, lessonId]);
    await client.query('commit');
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}

/* ─────────────────────── admin: raspored po pojedinačnoj reči ─────────────────────── */

export interface WordAccess {
  id: number;
  front: string;
  back: string;
  otvorena: boolean;
}

/** Reči jedne lekcije sa oznakom da li su otvorene baš toj grupi. */
export async function getLessonWords(
  courseId: string,
  groupId: string,
  lessonId: number,
): Promise<WordAccess[]> {
  const { rows } = await pool.query(
    `select w.id, w.front, w.back,
            coalesce(wa.allowed, a.lesson_id is not null) as otvorena
     from public.anki_words w
     left join public.anki_word_access wa
       on wa.course_id = $1 and wa.group_id = $2 and wa.word_id = w.id
     left join public.anki_access a
       on a.course_id = $1 and a.group_id = $2 and a.lesson_id = w.lesson_id
     where w.lesson_id = $3 and w.arhivirana = false
     order by w.redosled, w.id`,
    [courseId, groupId, lessonId],
  );
  return rows.map((r) => ({
    id: Number(r.id),
    front: String(r.front),
    back: String(r.back),
    otvorena: Boolean(r.otvorena),
  }));
}

export interface LessonSummary {
  lessonId: number;
  ukupno: number;
  otvoreno: number;
  /** 'cela' = prati lekciju · 'delimicno' = izabrane reči · 'zatvorena' = ništa */
  rezim: 'cela' | 'delimicno' | 'zatvorena';
}

/** Koliko je reči otvoreno grupi po svakoj lekciji — za prikaz "42 od 78". */
export async function getGroupWordSummary(
  courseId: string,
  groupId: string,
): Promise<LessonSummary[]> {
  const { rows } = await pool.query(
    `select w.lesson_id,
            count(*)::int as ukupno,
            count(*) filter (where coalesce(wa.allowed, a.lesson_id is not null))::int as otvoreno,
            count(wa.id)::int as izuzetaka
     from public.anki_words w
     left join public.anki_word_access wa
       on wa.course_id = $1 and wa.group_id = $2 and wa.word_id = w.id
     left join public.anki_access a
       on a.course_id = $1 and a.group_id = $2 and a.lesson_id = w.lesson_id
     where w.arhivirana = false
     group by w.lesson_id`,
    [courseId, groupId],
  );
  return rows.map((r) => {
    const otvoreno = Number(r.otvoreno);
    return {
      lessonId: Number(r.lesson_id),
      ukupno: Number(r.ukupno),
      otvoreno,
      rezim: Number(r.izuzetaka) > 0 ? 'delimicno' : otvoreno > 0 ? 'cela' : 'zatvorena',
    } as LessonSummary;
  });
}

/**
 * Postavi TAČNO ove reči lekcije kao otvorene grupi.
 *
 * Tri ishoda, da bi stanje uvek bilo jednoznačno:
 *   sve reči   -> red u anki_access (cela lekcija), bez izuzetaka; nove reči se same uključe
 *   nijedna    -> ni lekcija ni izuzeci; zatvoreno
 *   deo        -> bez reda u anki_access, izričit red za SVAKU reč lekcije
 *
 * Treći slučaj namerno ne ostavlja red za lekciju: admin je izabrao tačan spisak,
 * pa reč dodata sutra ne sme da mu se tiho uvuče u taj spisak.
 */
export async function setLessonWords(input: {
  courseId: string;
  courseName?: string | null;
  groupId: string;
  groupName?: string | null;
  lessonId: number;
  wordIds: number[];
}): Promise<{ otvoreno: number; ukupno: number; rezim: LessonSummary['rezim'] }> {
  const { rows: sve } = await pool.query(
    `select id from public.anki_words where lesson_id = $1 and arhivirana = false`,
    [input.lessonId],
  );
  const sviId = sve.map((r) => Number(r.id));
  const izabrani = new Set(input.wordIds.filter((id) => sviId.includes(id)));

  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(DELETE_WORD_RULES, [input.courseId, input.groupId, input.lessonId]);

    if (izabrani.size === sviId.length && sviId.length > 0) {
      await client.query(
        `insert into public.anki_access
           (course_id, course_name, group_id, group_name, lesson_id, open_from)
         values ($1, $2, $3, $4, $5, null)
         on conflict (course_id, group_id, lesson_id)
         do update set course_name = coalesce(excluded.course_name, public.anki_access.course_name),
                       group_name = coalesce(excluded.group_name, public.anki_access.group_name)`,
        [input.courseId, input.courseName ?? null, input.groupId, input.groupName ?? null, input.lessonId],
      );
    } else {
      await client.query(
        `delete from public.anki_access
         where course_id = $1 and group_id = $2 and lesson_id = $3`,
        [input.courseId, input.groupId, input.lessonId],
      );
      if (izabrani.size > 0) {
        await client.query(
          `insert into public.anki_word_access (course_id, group_id, word_id, allowed)
           select $1, $2, unnest($3::bigint[]), unnest($4::boolean[])
           on conflict (course_id, group_id, word_id)
           do update set allowed = excluded.allowed`,
          [input.courseId, input.groupId, sviId, sviId.map((id) => izabrani.has(id))],
        );
      }
    }
    await client.query('commit');
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }

  return {
    otvoreno: izabrani.size,
    ukupno: sviId.length,
    rezim:
      izabrani.size === 0
        ? 'zatvorena'
        : izabrani.size === sviId.length
          ? 'cela'
          : 'delimicno',
  };
}
