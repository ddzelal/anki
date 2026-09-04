import { pool } from './db';
import { verifySession } from './session';
import { isAdminSub } from './admin';

export interface ResolvedUser {
  userId: number;
  sub: string;
  name: string | null;
  courseId: string | null;
  isDev: boolean;
  isAdmin: boolean;
}

const DEV_SUB = 'dev-local';

/** Upiši/nađi korisnika po Moodle `sub` i vrati njegov interni id. */
export async function ensureUser(sub: string, name: string | null): Promise<number> {
  const { rows } = await pool.query(
    `insert into public.anki_users (moodle_sub, display_name)
     values ($1, $2)
     on conflict (moodle_sub)
     do update set display_name = coalesce(excluded.display_name, public.anki_users.display_name)
     returning id`,
    [sub, name],
  );
  return rows[0].id as number;
}

/**
 * Identitet iz session kolačića (postavljen pri LTI launch-u).
 *
 * Bez važećeg kolačića vraća `null` u produkciji — pozivalac tada vraća 401, a UI
 * kaže "nisi prijavljen, uđi kroz Moodle". Ranije je fallback bio zajednički nalog
 * `dev-local`, pa je svako ko otvori URL direktno upadao u tuđi napredak.
 *
 * U razvoju (`NODE_ENV !== 'production'`) fallback ostaje, radi lokalnog rada.
 */
export async function resolveUser(
  sessionToken: string | undefined | null,
): Promise<ResolvedUser | null> {
  const session = verifySession(sessionToken);

  if (!session && process.env.NODE_ENV === 'production') return null;

  const sub = session?.sub ?? DEV_SUB;
  const name = session?.name ?? (session ? null : 'Dev (lokalno)');

  const { rows } = await pool.query(
    `insert into public.anki_users (moodle_sub, display_name)
     values ($1, $2)
     on conflict (moodle_sub)
     do update set display_name = coalesce(excluded.display_name, public.anki_users.display_name)
     returning id, display_name`,
    [sub, name],
  );

  return {
    userId: rows[0].id as number,
    sub,
    name: (rows[0].display_name as string | null) ?? name,
    courseId: session?.courseId ?? null,
    isDev: !session,
    // Admin je isključivo lista iz ADMIN_MOODLE_IDS. Lokalni dev korisnik je admin
    // samo van produkcije, da se panel može otvoriti bez Moodle-a.
    isAdmin: session ? isAdminSub(session.sub) : process.env.NODE_ENV !== 'production',
  };
}

/** Kao `resolveUser`, ali baca 401-friendly grešku umesto null. */
export class NotAuthenticated extends Error {
  constructor() {
    super('Nisi prijavljen');
    this.name = 'NotAuthenticated';
  }
}

export async function requireUser(
  sessionToken: string | undefined | null,
): Promise<ResolvedUser> {
  const user = await resolveUser(sessionToken);
  if (!user) throw new NotAuthenticated();
  return user;
}
