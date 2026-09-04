import jwt from 'jsonwebtoken';

/**
 * Trajni session kolačić (potpisan LTI_KEY-om) koji se postavi pri LTI launch-u.
 * Nosi identitet -> app radi na refresh bez oslanjanja na ltik u URL-u.
 *
 * Grupe se NE čuvaju ovde — one žive u `anki_user_groups` i osvežavaju se pri svakom
 * launch-u. Ranije su bile u kolačiću pa je student koji je dodat u grupu morao da
 * čeka istek kolačića da bi to imalo efekta.
 */
export const SESSION_COOKIE = 'anki_session';

export interface Session {
  sub: string; // Moodle user id (stabilan)
  name: string | null;
  courseId: string | null; // kurs iz kog je pokrenut poslednji launch
  isAdmin: boolean;
}

const SECRET = () => process.env.LTI_KEY ?? '';

export function signSession(s: Session): string {
  return jwt.sign(s, SECRET(), { expiresIn: '365d' });
}

export function verifySession(token: string | undefined | null): Session | null {
  if (!token) return null;
  try {
    const p = jwt.verify(token, SECRET()) as Partial<Session>;
    if (!p.sub) return null;
    return {
      sub: String(p.sub),
      name: p.name ?? null,
      courseId: p.courseId ? String(p.courseId) : null,
      isAdmin: !!p.isAdmin,
    };
  } catch {
    return null;
  }
}
