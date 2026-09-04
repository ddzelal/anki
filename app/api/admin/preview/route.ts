import { withAdmin } from '@/lib/api';
import { pool } from '@/lib/db';
import { visibleWords, getUserGroups, openWordCount } from '@/lib/access';
import { buildStudy } from '@/lib/cards';
import { getSettings, accessMode } from '@/lib/settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * "Ko šta vidi" — glavna dijagnostika. Bez nje se svaka prijava studenta rešava
 * pogađanjem; sa njom se odgovor dobija za deset sekundi.
 *
 * GET /api/admin/preview             -> spisak studenata + upozorenja
 * GET /api/admin/preview?userId=123  -> tačno šta taj student vidi danas
 */
export const GET = withAdmin(async (_user, req) => {
  const userId = new URL(req.url).searchParams.get('userId');
  const settings = await getSettings();
  const mode = accessMode(settings);

  if (userId) {
    const id = Number(userId);
    const { rows } = await pool.query(
      `select id, moodle_sub, display_name from public.anki_users where id = $1`,
      [id],
    );
    if (!rows.length) throw new Error('Student nije pronađen');

    const [grupe, words, otvoreno] = await Promise.all([
      getUserGroups(id),
      visibleWords(id, { isAdmin: false, mode }),
      openWordCount(id),
    ]);
    const study = await buildStudy(id, words, settings);

    return {
      student: {
        id,
        sub: String(rows[0].moodle_sub),
        ime: rows[0].display_name as string | null,
      },
      grupe,
      mode,
      vidljivoUkupno: words.length,
      otvorenoKrozGrupe: otvoreno,
      // razlika = reči koje vidi SAMO zato što je na njima već radio
      zadrzanoKrozNapredak: Math.max(0, words.length - otvoreno),
      zaDanas: study.stats.due,
      nauceno: study.stats.learned,
      lekcije: study.lessons,
    };
  }

  // spisak + upozorenja
  const { rows: studenti } = await pool.query(
    `select u.id, u.moodle_sub, u.display_name,
            count(distinct g.group_id)::int broj_grupa,
            count(distinct r.card_key)::int napredak,
            max(l.reviewed_at) poslednji_put
     from public.anki_users u
     left join public.anki_user_groups g on g.user_id = u.id
     left join public.anki_reviews r on r.user_id = u.id
     left join public.anki_review_log l on l.user_id = u.id
     group by u.id, u.moodle_sub, u.display_name
     order by max(l.reviewed_at) desc nulls last
     limit 500`,
  );

  const { rows: grupeBezSadrzaja } = await pool.query(
    `select ug.course_id, max(ug.course_name) course_name, ug.group_id,
            max(ug.group_name) group_name, count(distinct ug.user_id)::int studenata
     from public.anki_user_groups ug
     where not exists (
       select 1 from public.anki_access a
       where a.course_id = ug.course_id and a.group_id = ug.group_id
     )
     group by ug.course_id, ug.group_id
     order by studenata desc`,
  );

  const { rows: lekcijeBezReci } = await pool.query(
    `select l.id, l.naziv from public.anki_lessons l
     where not exists (
       select 1 from public.anki_words w where w.lesson_id = l.id and w.arhivirana = false
     ) order by l.redosled`,
  );

  return {
    mode,
    studenti: studenti.map((s) => ({
      id: Number(s.id),
      sub: String(s.moodle_sub),
      ime: s.display_name as string | null,
      brojGrupa: Number(s.broj_grupa),
      napredak: Number(s.napredak),
      poslednjiPut: s.poslednji_put,
    })),
    upozorenja: {
      bezGrupe: studenti.filter((s) => Number(s.broj_grupa) === 0).length,
      grupeBezSadrzaja: grupeBezSadrzaja.map((g) => ({
        courseId: String(g.course_id),
        courseName: g.course_name as string | null,
        groupId: String(g.group_id),
        groupName: g.group_name as string | null,
        studenata: Number(g.studenata),
      })),
      lekcijeBezReci: lekcijeBezReci.map((l) => ({
        id: Number(l.id),
        naziv: String(l.naziv),
      })),
    },
  };
});
