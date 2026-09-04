import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { resolveUser, type ResolvedUser } from './identity';
import { SESSION_COOKIE } from './session';

/**
 * Zajednički omotač za API rute: identitet iz kolačića, 401 ako ga nema,
 * 403 za admin rute, i jedinstven oblik greške `{ error }` koji klijent već očekuje.
 */

export function greska(poruka: string, status = 500) {
  return NextResponse.json({ error: poruka }, { status });
}

export async function currentUser(): Promise<ResolvedUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return resolveUser(token);
}

type Handler<T> = (user: ResolvedUser, req: Request) => Promise<T>;

/** Ruta koja traži prijavljenog korisnika. */
export function withUser<T>(handler: Handler<T>) {
  return async (req: Request) => {
    try {
      const user = await currentUser();
      if (!user) {
        return NextResponse.json(
          { error: 'Nisi prijavljen', nijePrijavljen: true },
          { status: 401 },
        );
      }
      return NextResponse.json(await handler(user, req));
    } catch (e) {
      return greska(e instanceof Error ? e.message : 'Greška');
    }
  };
}

/** Ruta koja traži administratora sadržaja. */
export function withAdmin<T>(handler: Handler<T>) {
  return async (req: Request) => {
    try {
      const user = await currentUser();
      if (!user) {
        return NextResponse.json(
          { error: 'Nisi prijavljen', nijePrijavljen: true },
          { status: 401 },
        );
      }
      if (!user.isAdmin) return greska('Nemaš dozvolu za ovu akciju', 403);
      return NextResponse.json(await handler(user, req));
    } catch (e) {
      return greska(e instanceof Error ? e.message : 'Greška');
    }
  };
}

/** Sigurno čitanje JSON tela. */
export async function telo<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new Error('Neispravan JSON');
  }
}
