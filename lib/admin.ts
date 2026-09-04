/**
 * Ko sme da uređuje sadržaj i raspored.
 *
 * Admin je IMENOVANA lista Moodle korisnika (`ADMIN_MOODLE_IDS`), a NE LTI rola.
 * Sa 9 kurseva svaki instruktor bi kroz rolu dobio pravo da obriše ceo rečnik i
 * promeni raspored svim grupama — što nije namera.
 *
 * Format env-a:  ADMIN_MOODLE_IDS=2,756
 */
export function adminIds(): string[] {
  return (process.env.ADMIN_MOODLE_IDS ?? '')
    .split(/[,;\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Da li je dati Moodle `sub` administrator sadržaja. */
export function isAdminSub(sub: string | null | undefined): boolean {
  if (!sub) return false;
  return adminIds().includes(String(sub).trim());
}
