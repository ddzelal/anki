import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { resolveUser } from '@/lib/identity';
import { SESSION_COOKIE } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Serverski zaštitni sloj za /admin.
 *
 * Ranije /admin nije imao NIKAKVU zaštitu — stranica se otvarala svakome ko zna URL,
 * a /study je samo skrivao link. Sada se pristup presreće pre renderovanja, a svaka
 * `/api/admin/*` ruta dodatno proverava `isAdmin` za sebe.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const user = await resolveUser(token);

  if (!user) redirect('/nije-prijavljen');
  if (!user.isAdmin) redirect('/study');

  return <>{children}</>;
}
