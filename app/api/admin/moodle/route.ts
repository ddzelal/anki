import { withAdmin } from '@/lib/api';
import { fetchCourses, fetchCourseGroups } from '@/lib/moodle';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/moodle            -> lista kurseva
 * GET /api/admin/moodle?courseId=2 -> grupe u tom kursu
 *
 * Padajuće liste se pune odavde umesto da se imena kucaju rukom — tako neusklađenost
 * imena (npr. `2026_jun` u tabeli vs `jun-2026` u Moodle-u) više nije moguća.
 */
export const GET = withAdmin(async (_user, req) => {
  const courseId = new URL(req.url).searchParams.get('courseId');

  if (courseId) {
    const grupe = await fetchCourseGroups(courseId);
    return { grupe, wsRadi: grupe.length > 0 };
  }

  const kursevi = await fetchCourses();
  return {
    kursevi,
    // ako je prazno, u Moodle External service-u verovatno nije odobrena
    // funkcija core_course_get_courses_by_field
    wsRadi: kursevi.length > 0,
  };
});
