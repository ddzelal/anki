import {
  fsrs,
  generatorParameters,
  createEmptyCard,
  Rating,
  State,
  type FSRS,
  type Grade,
  type Card as FsrsCard,
} from 'ts-fsrs';

/**
 * FSRS raspoređivač.
 *
 * Parametri se čitaju iz `anki_settings`, NE iz ts-fsrs default-a. Default-i su bili
 * uzrok najveće produkcijske greške: `maximum_interval` = 36500 dana (100 godina) i
 * `enable_fuzz` = false. Sa njima "Lako" na novoj kartici daje 8 dana, pa 66, pa 397 —
 * reč nestane studentu na više od godinu dana i deck mu se isprazni.
 */

export interface SchedulerOptions {
  requestRetention: number;
  maximumInterval: number;
}

/** Red iz anki_reviews -> ts-fsrs Card. */
export type ReviewState = {
  due: Date;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number; // pozicija u koracima učenja (MORA se čuvati da kartica diplomira)
  reps: number;
  lapses: number;
  state: number;
  last_review: Date | null;
};

const schedulers = new Map<string, FSRS>();

/** Raspoređivač za date parametre (memoizovan — pravljenje nije besplatno). */
export function getScheduler(opts: SchedulerOptions): FSRS {
  const key = `${opts.requestRetention}|${opts.maximumInterval}`;
  let s = schedulers.get(key);
  if (!s) {
    s = fsrs(
      generatorParameters({
        request_retention: opts.requestRetention,
        maximum_interval: opts.maximumInterval,
        // fuzz razbacuje kartice oko tačnog datuma da ne padnu sve istog dana
        enable_fuzz: true,
      }),
    );
    schedulers.set(key, s);
  }
  return s;
}

export function reviewToFsrsCard(r: ReviewState | null, now: Date): FsrsCard {
  if (!r) return createEmptyCard(now);
  return {
    due: r.due,
    stability: r.stability,
    difficulty: r.difficulty,
    elapsed_days: r.elapsed_days,
    scheduled_days: r.scheduled_days,
    learning_steps: r.learning_steps,
    reps: r.reps,
    lapses: r.lapses,
    state: r.state as State,
    last_review: r.last_review ?? undefined,
  } as FsrsCard;
}

/** Mapiranje UI ocene -> ts-fsrs Grade. */
export const RATING: Record<'again' | 'hard' | 'good' | 'easy', Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

/** Koliko minuta od `now` do sledećeg termina, za svaku od četiri ocene. */
export interface IntervalPreview {
  again: number;
  hard: number;
  good: number;
  easy: number;
}

/**
 * Pregled sva četiri ishoda BEZ menjanja stanja kartice — ide na dugmiće u /study
 * da student vidi posledicu pre klika. Ovo je najjači pojedinačni popravak protiv
 * navike da se stalno pritiska "Lako".
 */
export function previewIntervals(
  current: ReviewState | null,
  opts: SchedulerOptions,
  now = new Date(),
): IntervalPreview {
  const card = reviewToFsrsCard(current, now);
  const preview = getScheduler(opts).repeat(card, now);
  const minutes = (grade: Grade) =>
    Math.max(0, Math.round((preview[grade].card.due.getTime() - now.getTime()) / 60000));
  return {
    again: minutes(Rating.Again),
    hard: minutes(Rating.Hard),
    good: minutes(Rating.Good),
    easy: minutes(Rating.Easy),
  };
}

/** Izračunaj sledeće stanje kartice za datu ocenu. */
export function schedule(
  current: ReviewState | null,
  rating: Grade,
  opts: SchedulerOptions,
  now = new Date(),
): ReviewState {
  const card = reviewToFsrsCard(current, now);
  const next = getScheduler(opts).next(card, now, rating).card;
  return {
    due: next.due,
    stability: next.stability,
    difficulty: next.difficulty,
    elapsed_days: next.elapsed_days,
    scheduled_days: next.scheduled_days,
    learning_steps: next.learning_steps,
    reps: next.reps,
    lapses: next.lapses,
    state: next.state,
    last_review: next.last_review ?? now,
  };
}
