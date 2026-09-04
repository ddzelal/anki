import { pool } from './db';
import { schedule, previewIntervals, type ReviewState, type IntervalPreview } from './fsrs';
import type { Grade } from 'ts-fsrs';
import type { Word } from './content';
import {
  type Settings,
  newPerDay,
  requestRetention,
  maximumInterval,
  reviewAheadDays,
} from './settings';

const TZ = 'Europe/Belgrade';

/** Koliko kartica se servira u jednoj rundi. Klijent sam dovlači sledeću kad ovu potroši. */
const RUNDA = 60;

export interface DueCard {
  key: string;
  front: string;
  back: string;
  lesson: string;
  is_new: boolean;
  /** minuti do sledećeg termina za svaku ocenu — ide na dugmiće */
  intervals: IntervalPreview;
}

interface ReviewRow extends ReviewState {
  introduced_at: Date;
}

async function getUserReviews(userId: number): Promise<Map<string, ReviewRow>> {
  const { rows } = await pool.query(
    `select card_key, due, stability, difficulty, elapsed_days, scheduled_days,
            learning_steps, reps, lapses, state, last_review, introduced_at
     from public.anki_reviews where user_id = $1`,
    [userId],
  );
  const map = new Map<string, ReviewRow>();
  for (const r of rows) {
    map.set(r.card_key as string, {
      due: r.due as Date,
      stability: Number(r.stability),
      difficulty: Number(r.difficulty),
      elapsed_days: Number(r.elapsed_days),
      scheduled_days: Number(r.scheduled_days),
      learning_steps: Number(r.learning_steps),
      reps: Number(r.reps),
      lapses: Number(r.lapses),
      state: Number(r.state),
      last_review: (r.last_review as Date | null) ?? null,
      introduced_at: r.introduced_at as Date,
    });
  }
  return map;
}

function belgradeDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
}

function prevDay(s: string): string {
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

export interface Stats {
  total: number;
  learned: number;
  started: number;
  fresh: number;
  due: number; // ukupno dostupno SAD (ponavljanja + nove u okviru dnevnog limita)
  newPerDay: number;
  newToday: number;
  newLeft: number;
  streak: number;
  /** koliko je "slobodnih dana" iskorišćeno u tekućem nizu */
  streakOprost: number;
  /** kartice dospele u narednih N dana — za dugme "Vežbaj još" */
  aheadAvailable: number;
  aheadDays: number;
}

export interface LessonProgress {
  lesson: string;
  total: number;
  learned: number;
}

export interface StudyPayload {
  cards: DueCard[];
  stats: Stats;
  lessons: LessonProgress[];
  /** ima još kartica van ove runde -> klijent dovlači sledeću kad potroši */
  hasMore: boolean;
}

/**
 * Niz dana zaredom, sa OPROŠTAJEM: jedan propušten dan po sedam dana niza ne prekida niz.
 *
 * Ranije je preskočen dan obarao niz na nulu — pogodilo je 145 od 148 studenata i
 * bilo je glavni razlog zašto su prijavljivali da im se "sve resetovalo".
 */
async function computeStreak(userId: number): Promise<{ streak: number; oprost: number }> {
  const { rows } = await pool.query(
    `select distinct (reviewed_at at time zone '${TZ}')::date::text as d
     from public.anki_review_log where user_id = $1
     order by d desc limit 400`,
    [userId],
  );
  const set = new Set(rows.map((r: { d: string }) => r.d));
  const today = belgradeDate(new Date());

  let cursor = set.has(today) ? today : prevDay(today);
  if (!set.has(cursor)) return { streak: 0, oprost: 0 };

  let streak = 0;
  let oprost = 0;
  while (true) {
    if (set.has(cursor)) {
      streak++;
      cursor = prevDay(cursor);
      continue;
    }
    // propušten dan: oprosti ga ako u poslednjih 7 dana niza nismo već trošili oprost
    const smemoOprostiti = oprost < Math.max(1, Math.ceil(streak / 7));
    if (smemoOprostiti && set.has(prevDay(cursor))) {
      oprost++;
      cursor = prevDay(cursor);
      continue;
    }
    break;
  }
  return { streak, oprost };
}

/**
 * Sve za /study: red za učenje + statistika + napredak po lekciji.
 * `words` su već filtrirane kroz `visibleWords` (lib/access.ts).
 */
export async function buildStudy(
  userId: number,
  words: Word[],
  settings: Settings,
  opts: { ahead?: boolean } = {},
): Promise<StudyPayload> {
  const reviews = await getUserReviews(userId);
  const now = new Date();
  const today = belgradeDate(now);
  const limit = newPerDay(settings);
  const aheadDays = reviewAheadDays(settings);
  const sched = {
    requestRetention: requestRetention(settings),
    maximumInterval: maximumInterval(settings),
  };

  let newToday = 0;
  for (const r of reviews.values()) if (belgradeDate(r.introduced_at) === today) newToday++;
  const newLeft = Math.max(0, limit - newToday);

  const dueList: { word: Word; due: Date }[] = [];
  const aheadList: { word: Word; due: Date }[] = [];
  const newList: Word[] = [];
  let learned = 0;
  let started = 0;
  let fresh = 0;

  const aheadGranica = now.getTime() + aheadDays * 86400000;

  for (const word of words) {
    const r = reviews.get(word.key);
    if (r) {
      started++;
      if (r.state === 2) learned++;
      if (r.due.getTime() <= now.getTime()) dueList.push({ word, due: r.due });
      else if (r.due.getTime() <= aheadGranica) aheadList.push({ word, due: r.due });
    } else {
      fresh++;
      newList.push(word);
    }
  }

  dueList.sort((a, b) => a.due.getTime() - b.due.getTime());
  aheadList.sort((a, b) => a.due.getTime() - b.due.getTime());
  const newsToShow = newList.slice(0, newLeft);

  const izvor: { word: Word; is_new: boolean }[] = [
    ...dueList.map(({ word }) => ({ word, is_new: false })),
    ...newsToShow.map((word) => ({ word, is_new: true })),
  ];
  // "Vežbaj još" dodaje kartice iz bliske budućnosti tek kad je red za danas prazan
  if (opts.ahead && izvor.length === 0) {
    izvor.push(...aheadList.map(({ word }) => ({ word, is_new: false })));
  }

  const runda = izvor.slice(0, RUNDA);
  const cards: DueCard[] = runda.map(({ word, is_new }) => ({
    key: word.key,
    front: word.front,
    back: word.back,
    lesson: word.lesson,
    is_new,
    intervals: previewIntervals(reviews.get(word.key) ?? null, sched, now),
  }));

  const byLesson = new Map<string, { total: number; learned: number }>();
  for (const word of words) {
    const agg = byLesson.get(word.lesson) ?? { total: 0, learned: 0 };
    agg.total++;
    if (reviews.get(word.key)?.state === 2) agg.learned++;
    byLesson.set(word.lesson, agg);
  }
  const lessons: LessonProgress[] = [...byLesson.entries()].map(([lesson, v]) => ({
    lesson,
    total: v.total,
    learned: v.learned,
  }));

  const { streak, oprost } = await computeStreak(userId);
  const availableNew = Math.min(newLeft, fresh);

  return {
    cards,
    lessons,
    hasMore: izvor.length > runda.length,
    stats: {
      total: words.length,
      learned,
      started,
      fresh,
      due: dueList.length + availableNew,
      newPerDay: limit,
      newToday,
      newLeft,
      streak,
      streakOprost: oprost,
      aheadAvailable: aheadList.length,
      aheadDays,
    },
  };
}

/** Primeni ocenu (FSRS), upiši sledeći termin i loguj ocenu (za streak i "Poništi"). */
export async function submitReview(
  userId: number,
  key: string,
  rating: Grade,
  settings: Settings,
) {
  const sched = {
    requestRetention: requestRetention(settings),
    maximumInterval: maximumInterval(settings),
  };

  const client = await pool.connect();
  try {
    await client.query('begin');

    const cur = await client.query(
      `select due, stability, difficulty, elapsed_days, scheduled_days,
              learning_steps, reps, lapses, state, last_review
       from public.anki_reviews where user_id = $1 and card_key = $2
       for update`,
      [userId, key],
    );
    const current = (cur.rows[0] as ReviewState | undefined) ?? null;
    const next = schedule(current, rating, sched);

    await client.query(
      `insert into public.anki_reviews
         (user_id, card_key, due, stability, difficulty, elapsed_days,
          scheduled_days, learning_steps, reps, lapses, state, last_review)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       on conflict (user_id, card_key) do update set
         due = excluded.due, stability = excluded.stability,
         difficulty = excluded.difficulty, elapsed_days = excluded.elapsed_days,
         scheduled_days = excluded.scheduled_days, learning_steps = excluded.learning_steps,
         reps = excluded.reps, lapses = excluded.lapses, state = excluded.state,
         last_review = excluded.last_review`,
      [
        userId, key, next.due, next.stability, next.difficulty,
        next.elapsed_days, next.scheduled_days, next.learning_steps, next.reps, next.lapses,
        next.state, next.last_review,
      ],
    );

    // prev_state = null znači "pre ove ocene kartica nije postojala" -> Poništi je briše
    await client.query(
      `insert into public.anki_review_log (user_id, card_key, rating, prev_state)
       values ($1, $2, $3, $4)`,
      [userId, key, Number(rating), current ? JSON.stringify(current) : null],
    );

    await client.query('commit');
    return { due: next.due };
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Poništi poslednju ocenu: vrati karticu u stanje pre nje i obriši log red.
 * Radi samo u okviru poslednjih 10 minuta — da se ne briše istorija unazad.
 */
export async function undoLastReview(userId: number): Promise<{ key: string } | null> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const { rows } = await client.query(
      `select id, card_key, prev_state
       from public.anki_review_log
       where user_id = $1 and reviewed_at > now() - interval '10 minutes'
       order by reviewed_at desc limit 1
       for update`,
      [userId],
    );
    if (!rows.length) {
      await client.query('rollback');
      return null;
    }

    const { id, card_key: key, prev_state: prev } = rows[0];

    if (prev) {
      const p = typeof prev === 'string' ? JSON.parse(prev) : prev;
      await client.query(
        `update public.anki_reviews set
           due = $3, stability = $4, difficulty = $5, elapsed_days = $6,
           scheduled_days = $7, learning_steps = $8, reps = $9, lapses = $10,
           state = $11, last_review = $12
         where user_id = $1 and card_key = $2`,
        [
          userId, key, p.due, p.stability, p.difficulty, p.elapsed_days,
          p.scheduled_days, p.learning_steps, p.reps, p.lapses, p.state, p.last_review,
        ],
      );
    } else {
      await client.query(
        `delete from public.anki_reviews where user_id = $1 and card_key = $2`,
        [userId, key],
      );
    }

    await client.query(`delete from public.anki_review_log where id = $1`, [id]);
    await client.query('commit');
    return { key: String(key) };
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}
