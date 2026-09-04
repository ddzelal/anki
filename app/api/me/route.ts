import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/api';
import { getUserGroups } from '@/lib/access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/me — ko je prijavljen. Vraća 401 bez sesije (UI tada prikaže
 * "uđi kroz Moodle"). Dijagnostika o grupama ide samo administratoru.
 */
export async function GET() {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: 'Nisi prijavljen', nijePrijavljen: true }, { status: 401 });
  }

  return NextResponse.json({
    name: user.name,
    isAdmin: user.isAdmin,
    dev: user.isDev,
    courseId: user.courseId,
    grupe: user.isAdmin ? await getUserGroups(user.userId) : undefined,
  });
}
