import { pool } from './db';
import type { Word } from './content';
import { getActiveWords } from './content';

/**
 * Ko koju reč vidi.
 *
 * Pravilo (i najvažniji red u celom sistemu):
 *
 *     vidljivo = (lekcije otvorene za neku moju grupu, čiji je datum otvaranja stigao)
 *                ∪ (sve na čemu već imam napredak)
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
         exists (
           select 1
           from public.anki_access a
           join public.anki_user_groups ug
             on ug.course_id = a.course_id and ug.group_id = a.group_id
           where ug.user_id = $1
             and a.lesson_id = w.lesson_id
             and (a.open_from is null
                  or a.open_from <= (now() at time zone '${TZ}')::date)
         )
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
     where w.arhivirana = false
       and exists (
         select 1 from public.anki_access a
         join public.anki_user_groups ug
           on ug.course_id = a.course_id and ug.group_id = a.group_id
         where ug.user_id = $1 and a.lesson_id = w.lesson_id
           and (a.open_from is null or a.open_from <= (now() at time zone '${TZ}')::date)
       )`,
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

/** Otvori lekciju grupi. `openFrom = null` -> odmah. */
export async function setAccess(input: {
  courseId: string;
  courseName?: string | null;
  groupId: string;
  groupName?: string | null;
  lessonId: number;
  openFrom?: string | null;
}): Promise<void> {
  await pool.query(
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
}

/**
 * Postavi TAČNO ove lekcije kao otvorene za grupu — sve ostalo se zatvara.
 * Jedan poziv umesto šesnaest, pa admin panel može da radi "otvoreno do lekcije N"
 * jednim potezom. Datumi već postavljenih lekcija se čuvaju.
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

/** Zatvori lekciju za grupu. Napredak studenata ostaje vidljiv (pravilo "∪ već započeto"). */
export async function removeAccess(
  courseId: string,
  groupId: string,
  lessonId: number,
): Promise<void> {
  await pool.query(
    `delete from public.anki_access
     where course_id = $1 and group_id = $2 and lesson_id = $3`,
    [courseId, groupId, lessonId],
  );
}
