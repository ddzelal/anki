/**
 * Moodle Web Services (REST).
 *
 * Zašto WS a ne LTI custom parametar: supstitucija `$Moodle.Person.userGroupIds` na
 * ovom Moodle-u vraća PRAZNO iako je student u grupi (potvrđeno na živom launch-u).
 * WS vraća grupe deterministički — sa ID-em I IMENOM.
 *
 * Potrebne funkcije u External service-u:
 *   core_group_get_course_user_groups   (identitet pri launch-u)
 *   core_group_get_course_groups        (admin: lista grupa u kursu)
 *   core_course_get_courses_by_field    (admin: lista kurseva)
 *   core_enrol_get_enrolled_users       (admin: ko je upisan)
 *   core_group_get_group_members        (admin: ko je u kojoj grupi)
 *
 * Token: MOODLE_WS_TOKEN, za korisnika sa `moodle/site:accessallgroups`.
 */

export interface MoodleGroup {
  id: number;
  name: string;
  courseId?: number;
}

export interface MoodleCourse {
  id: number;
  fullname: string;
  shortname: string;
}

export interface MoodleUser {
  id: number;
  fullname: string;
}

interface WsError {
  exception: string;
  errorcode?: string;
  message?: string;
}

function isWsError(d: unknown): d is WsError {
  return !!d && typeof d === 'object' && 'exception' in d;
}

/**
 * Jedan REST poziv. Nikad ne baca — Moodle ispad ne sme da obori launch ni admin panel;
 * umesto toga vraća `null` i loguje. Pozivaoci tretiraju `null` kao "nema podataka".
 */
async function ws<T>(
  wsfunction: string,
  params: Record<string, string | number | undefined>,
  timeoutMs = 8000,
): Promise<T | null> {
  const base = process.env.MOODLE_PLATFORM_URL;
  const token = process.env.MOODLE_WS_TOKEN;
  if (!base || !token) return null;

  const body = new URLSearchParams({
    wstoken: token,
    wsfunction,
    moodlewsrestformat: 'json',
  });
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') body.set(k, String(v));
  }

  try {
    const res = await fetch(`${base.replace(/\/$/, '')}/webservice/rest/server.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data: unknown = await res.json();
    if (isWsError(data)) {
      console.error(`[MOODLE_WS] ${wsfunction}:`, data.errorcode, data.message);
      return null;
    }
    return data as T;
  } catch (e) {
    console.error(`[MOODLE_WS] ${wsfunction} nije uspeo:`, e instanceof Error ? e.message : e);
    return null;
  }
}

/** Grupe u kojima je `userId` unutar kursa `courseId`. */
export async function fetchUserCourseGroups(
  courseId: string,
  userId: string,
): Promise<MoodleGroup[]> {
  if (!courseId || !userId) return [];
  const data = await ws<{ groups?: unknown[] }>('core_group_get_course_user_groups', {
    courseid: courseId,
    userid: userId,
  }, 4000);
  return normalizeGroups(data?.groups);
}

/** Sve grupe u kursu — za admin padajuće liste. */
export async function fetchCourseGroups(courseId: string): Promise<MoodleGroup[]> {
  if (!courseId) return [];
  const data = await ws<unknown[]>('core_group_get_course_groups', { courseid: courseId });
  return normalizeGroups(data);
}

/** Svi vidljivi kursevi. */
export async function fetchCourses(): Promise<MoodleCourse[]> {
  const data = await ws<{ courses?: unknown[] }>('core_course_get_courses_by_field', {});
  const list = Array.isArray(data?.courses) ? data.courses : [];
  return list
    .map((c) => c as { id?: unknown; fullname?: unknown; shortname?: unknown })
    .map((c) => ({
      id: Number(c.id),
      fullname: String(c.fullname ?? '').trim(),
      shortname: String(c.shortname ?? '').trim(),
    }))
    .filter((c) => Number.isFinite(c.id) && c.id > 1 && c.fullname.length > 0);
}

/** Upisani korisnici u kursu (sa njihovim grupama ako ih Moodle vrati). */
export async function fetchEnrolledUsers(
  courseId: string,
): Promise<{ id: number; fullname: string; groups: MoodleGroup[] }[]> {
  if (!courseId) return [];
  const data = await ws<unknown[]>('core_enrol_get_enrolled_users', { courseid: courseId });
  const list = Array.isArray(data) ? data : [];
  return list
    .map((u) => u as { id?: unknown; fullname?: unknown; groups?: unknown[] })
    .map((u) => ({
      id: Number(u.id),
      fullname: String(u.fullname ?? '').trim(),
      groups: normalizeGroups(u.groups),
    }))
    .filter((u) => Number.isFinite(u.id));
}

function normalizeGroups(raw: unknown): MoodleGroup[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((g) => g as { id?: unknown; name?: unknown; courseid?: unknown })
    .map((g) => ({
      id: Number(g.id),
      name: String(g.name ?? '').trim(),
      courseId: g.courseid === undefined ? undefined : Number(g.courseid),
    }))
    .filter((g) => Number.isFinite(g.id) && g.name.length > 0);
}

/**
 * Moodle course id iz LTI launch tokena, bez dodatnog custom parametra:
 *   1) custom.courseid (ako neko doda `courseid=$Context.id`)
 *   2) iz NRPS URL-a `.../CourseSection/<courseid>/bindings/...` (prisutan kad je NRPS ON)
 *   3) platformContext.context.id
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
export function courseIdFromToken(token: any): string {
  const pc = token?.platformContext ?? {};
  const custom = pc.custom ?? {};
  if (custom.courseid) return String(custom.courseid).trim();

  const nrps = String(
    custom.context_memberships_url ?? pc.namesRoles?.context_memberships_url ?? '',
  );
  const m = nrps.match(/\/CourseSection\/(\d+)\//);
  if (m) return m[1];

  if (pc.context?.id) return String(pc.context.id).trim();
  return '';
}

/** Ime kursa iz LTI tokena (ako ga platforma pošalje). */
export function courseNameFromToken(token: any): string | null {
  const ctx = token?.platformContext?.context ?? {};
  const ime = ctx.title ?? ctx.label ?? null;
  return ime ? String(ime).trim() : null;
}
