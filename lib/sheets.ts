import { google } from 'googleapis';
import { cardKey } from './cardkey';

/**
 * Google Sheet više NIJE izvor istine — reči žive u bazi (`anki_words`) i uređuju se
 * kroz admin panel. Ovaj modul je ostao samo kao ULAZ: koristi ga `scripts/migrate-to-db.ts`
 * za jednokratni uvoz i `scripts/import-sheet.ts` za povremeni bulk-unos.
 *
 * Aplikacija ovo NE poziva u runtime-u. Ako se nađe import iz `lib/sheets` u `app/` ili
 * u nekoj drugoj `lib/` datoteci — to je greška.
 *
 * PRIVATE_KEY u env-u ima escapovane \n -> vraćamo prave newline-ove.
 */
function sheetsClient() {
  const auth = new google.auth.JWT({
    email: process.env.GOOGLE_SHEETS_CLIENT_EMAIL,
    key: (process.env.GOOGLE_SHEETS_PRIVATE_KEY ?? '').replace(/\\n/g, '\n'),
    scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
  });
  return google.sheets({ version: 'v4', auth });
}

const SPREADSHEET_ID = process.env.GOOGLE_SHEETS_SPREADSHEET_ID!;
const CARDS_TAB = process.env.GOOGLE_SHEETS_ACTIVE_TAB ?? 'CardsV2';

export interface SheetCard {
  key: string; // hash(front+back) — pri uvozu postaje zamrznuti card_key u bazi
  front: string;
  back: string;
  lesson: string;
}

// Kolone se prepoznaju po IMENU zaglavlja, ne po poziciji. Grupne kolone iz starog
// modela (kvačica po reči po grupi) se IGNORIŠU — pristup se sada vodi po lekciji
// u tabeli `anki_access`.
const RESERVED = new Set(['front', 'back', 'lesson']);

/**
 * Čita `CardsV2`: `front | back | lesson | <ostalo se ignoriše>`.
 * Prazan `lesson` nasleđuje vrednost iz reda iznad.
 */
export async function fetchCardsFromSheet(): Promise<SheetCard[]> {
  const sheets = sheetsClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: `${CARDS_TAB}!A1:Z`,
  });

  const rows = res.data.values ?? [];
  if (rows.length === 0) return [];

  const header = rows[0].map((h) => (h ?? '').toString().trim());
  const findCol = (name: string, fallback: number) => {
    const i = header.findIndex((h) => h.toLowerCase() === name);
    return i >= 0 ? i : fallback;
  };
  const frontIdx = findCol('front', 0);
  const backIdx = findCol('back', 1);
  const lessonIdx = findCol('lesson', 2);
  void RESERVED;

  const cards: SheetCard[] = [];
  let lastLesson = '';

  for (const row of rows.slice(1)) {
    const front = (row[frontIdx] ?? '').toString().trim();
    const back = (row[backIdx] ?? '').toString().trim();
    const rawLesson = (row[lessonIdx] ?? '').toString().trim();

    if (!front || !back) continue;

    const lesson = rawLesson || lastLesson;
    if (rawLesson) lastLesson = rawLesson;
    if (!lesson) continue;

    cards.push({ key: cardKey(front, back), front, back, lesson });
  }

  return cards;
}
