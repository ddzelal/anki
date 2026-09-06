# CLAUDE.md

Konvencije projekta Anki (Ulum — arapske kartice). Pročitaj ovo pre rada sa bazom, Moodle-om ili FSRS-om.

## Arhitektura (PROČITAJ PRVO — promenjeno 2026-09-03)

**Aplikacija je izvor istine. Google Sheet više ne učestvuje u radu.**

```
Moodle (learn.ulum.rs)          Next.js 16 (Vercel)           Supabase Postgres
  LTI 1.3 launch      ──────▶   anki_session cookie     ──▶   anki_lessons / anki_words
  core_group_*  ◀─────WS────    (sub, courseId, isAdmin)      anki_access / anki_user_groups
  admin (Dzenis) ─────────────▶ /admin panel                  anki_reviews / anki_review_log
```

Reči, lekcije, raspored otvaranja i podešavanja žive u bazi i uređuju se kroz `/admin`.
`lib/sheets.ts` je ostao **samo kao ulaz za uvoz** (`scripts/migrate-to-db.ts`) — aplikacija ga
ne poziva u runtime-u. Ako vidiš `import ... from '@/lib/sheets'` u `app/` ili u drugoj `lib/`
datoteci, to je greška.

Prethodne arhitekture (za kontekst pri čitanju starih commit-ova): (1) sync iz Sheet-a u
`anki_cards`; (2) živo čitanje Sheet-a sa kvačicom po reči po grupi. Obe su napuštene.

### Vidljivost — jedno pravilo koje sve drži

`lib/access.ts` → `visibleWords(userId, { isAdmin, mode })`:

```
vidljivo = (ono što je otvoreno nekoj mojoj grupi, čiji je datum otvaranja stigao)
           ∪ (sve na čemu već imam napredak)
```

„Otvoreno grupi" ima **dva nivoa, finiji nadjačava grublji**:

| izvor | značenje |
|---|---|
| red u `anki_word_access` | ta reč, bez obzira na lekciju (`allowed` true/false) |
| nema reda | reč prati svoju lekciju iz `anki_access` |

Zato lekcija znači „cela lekcija, uključujući i reči koje tek dodam", a skup redova po reči znači
„tačno ove reči". Da se ne mešaju, `setLessonWords` održava **invarijantu**: lekcija sa izuzecima
NEMA red u `anki_access`. Sve tri operacije koje otvaraju/zatvaraju celu lekciju (`setAccess`,
`removeAccess`, `setGroupLessons`) zato brišu izuzetke za tu lekciju.

Ocenjivanje je **po grupi, ne globalno**: ako grupa A izuzme reč a grupa B je otvori, student
u obe je vidi. Ovo je Sheet imao kao kvačicu po reči po grupi i traženo je nazad 2026-09-06.

Onaj `∪` je **zaštita i ne sme se ukloniti**. Bez njega svaka izmena pristupa (grupa, datum,
režim) studentu izgleda kao da mu se napredak resetovao — to je bio prijavljeni produkcijski bag.
`scripts/verify-visibility.ts` to dokazuje za sve studente i mora proći pre svakog deploya koji
dira pristup.

`anki_settings.access_mode`: `open` (svi vide sve nearhivirano) ili `groups` (primeni raspored).
Admin uvek vidi sve.

## Baza (Supabase, projekat `apwwevsyealtsnywwzak`)

Deljeni projekat (hostuje i courts/booking app). **Naše tabele su isključivo `anki_`-prefiksovane.**

| tabela | šta drži |
|---|---|
| `anki_lessons` | lekcije (`naziv` unique, `redosled`) |
| `anki_words` | reči (`front`, `back`, `lesson_id`, `card_key` unique, `arhivirana`) |
| `anki_access` | cela lekcija grupi: `(course_id, group_id, lesson_id)` unique + `open_from date` |
| `anki_word_access` | izuzetak po reči: `(course_id, group_id, word_id)` unique + `allowed bool` |
| `anki_user_groups` | članstvo iz Moodle-a, PK `(user_id, course_id, group_id)` |
| `anki_settings` | `key`/`value` podešavanja |
| `anki_users` | `moodle_sub` (= Moodle user id) → interni `id` |
| `anki_reviews` | FSRS stanje, unique `(user_id, card_key)`; **`learning_steps` je OBAVEZAN** |
| `anki_review_log` | jedan red po oceni; `prev_state jsonb` služi za „Poništi" |

- Sve imaju **RLS uključen bez policy-ja** → nedostupne preko javnog PostgREST-a. Server im prilazi
  direktnom Postgres konekcijom (`DATABASE_URL` pooler, port 6543), koja zaobilazi RLS.
- **`card_key` se zamrzava pri kreiranju reči** (`lib/cardkey.ts`, hash `front+back`) i posle se
  NIKAD ne menja. Zato admin sme da ispravi tipfeler ili doda harekete a da napredak preživi.
  Ranije se računao na svako čitanje, pa je svaka izmena teksta tiho resetovala napredak.
- Reči se **arhiviraju, ne brišu** (`arhivirana = true`) — brisanje bi ostavilo siročiće u `anki_reviews`.
- Ne kreiraj tabele bez `anki_` prefiksa. Izuzetak su **ltijs** sistemske tabele u `public`
  (`platforms`, `idtokens`, `contexttokens`, `platformStatuses`, `publickeys`, `privatekeys`,
  `accesstokens`, `nonces`, `states`, `SequelizeMeta`) — njima upravlja biblioteka, ne diraj ih.
  Schema izolacija (`anki_lti`) je pokušana i **nije izvodljiva**: ltijs-sequelize koristi
  nekvalifikovana imena, a transaction pooler ignoriše `search_path`.

## FSRS — parametri su bili uzrok najvećeg produkcijskog bag-a

`lib/fsrs.ts` čita parametre iz `anki_settings`, **nikad ts-fsrs default-e**. Default `maximum_interval`
je 36500 dana (100 godina) i `enable_fuzz` je false. Sa njima „Lako" na novoj kartici daje 8 dana,
pa 66, pa 397 — reč nestane studentu preko godinu dana i deck mu se isprazni.

| podešavanje | vrednost | zašto |
|---|---|---|
| `maximum_interval` | 90 | 240 dana za početni arapski nema smisla |
| `request_retention` | 0.90 | preporuka za jezike je 0.85–0.90 |
| `enable_fuzz` | uvek `true` (u kodu) | bez toga sve kartice padnu istog dana |
| `new_per_day` | 10 | ponavljanja su neograničena |
| `review_ahead_days` | 3 | koliko unapred sme „Vežbaj još" |

`previewIntervals()` koristi `scheduler.repeat()` da pošalje intervale za sve četiri ocene uz svaku
karticu — `/study` ih ispisuje na dugmadima. **„Dobro" je vizuelno primarno, „Lako" stišano**:
studenti su „Lako" pritiskali u 51,6% slučajeva jer je bilo jedino puno plavo dugme.

`scripts/recap-intervals.ts` jednokratno skraćuje termine preko `maximum_interval` (pokrenuto
2026-09-03: 444 kartice vraćene u opticaj).

Streak (`computeStreak`) **prašta jedan propušten dan po sedam dana niza**. Ranije je preskočen dan
obarao niz na nulu, što je pogodilo 145 od 148 studenata i bilo glavni razlog prijave „sve se resetuje".

## Moodle

- Instanca `https://learn.ulum.rs`, LTI 1.3 (client `HwtO0SEjOBUdFAO`, deployment `1`).
  Tok: `/api/lti/login` → `/api/lti/launch` → cookie → 303 na `/study`.
- **Identitet je potpisan cookie `anki_session`** (`lib/session.ts`), ne ltik. Nosi
  `{sub, name, courseId, isAdmin}`. `sameSite=none; secure; httpOnly; partitioned` —
  **`partitioned` (CHIPS) je obavezan**, inače Safari/Chrome odbace kolačić u Moodle iframe-u.
- **Grupe idu preko Web Services-a, ne preko LTI custom parametra.** Supstitucija
  `$Moodle.Person.userGroupIds` na ovoj instanci vraća prazno i kad student JESTE u grupi.
  Pri svakom launch-u `onConnect` zove `core_group_get_course_user_groups` i upisuje članstvo u
  `anki_user_groups` (samo za taj kurs; ostali kursevi ostaju netaknuti).
- Odobrene WS funkcije (servis „Anki groups", id 3): `core_group_get_course_user_groups`,
  `core_group_get_course_groups`, `core_course_get_courses_by_field`, `core_enrol_get_enrolled_users`,
  `core_group_get_group_members`. Token `MOODLE_WS_TOKEN`, korisnik sa `moodle/site:accessallgroups`.
- `courseIdFromToken` izvlači kurs iz NRPS URL-a (`/CourseSection/<id>/`) — ne treba dodatni custom parametar.
- **Struktura:** kurs 2 „Arapski jezik (Kompletan kurs)" + moduli (14, 16–23). Grupe se zovu npr.
  `Jun 2026`, `Decembar 2025`, `Septembar 2026` — **isto ime postoji u više kurseva sa različitim id-em**
  (npr. `Jun 2026` je id 49 u kursu 17 i id 34 u kursu 21). Zato je ključ u `anki_access`
  `(course_id, group_id)`, nikad ime.
- ⚠️ Kurs 2 ima četiri skoro identične grupe: `jun 2026` (52), `jun_2026` (53), `Jun_2026` (54),
  `jun-2026` (58). Nisu obrisane — traži potvrdu pre bilo kakvog čišćenja.

## Admin

- **Admin = imenovana lista Moodle user id-eva u `ADMIN_MOODLE_IDS`** (`lib/admin.ts`), NIJE LTI rola.
  Sa 9 kurseva bi kroz rolu svaki instruktor mogao da obriše ceo rečnik. Trenutno: `2` (Dzenis Pepic).
  `isAdmin` iz cookie-ja se ne veruje — `resolveUser` ga uvek preračuna iz liste.
- `/admin` je zaštićen serverski (`app/admin/layout.tsx` → redirect), a svaka `/api/admin/*` ruta
  dodatno proverava `isAdmin` kroz `withAdmin` (`lib/api.ts`).
- Panel ima četiri kartice: Reči · Raspored · Ko šta vidi (simulator + upozorenja) · Podešavanja.
  Raspored radi **jedna grupa = jedan ekran**, u tri nivoa finoće:
  „Otvoreno do: Lekcija N" (`/api/admin/access/bulk`, grubi potez — briše izuzetke po reči) ·
  prekidač po lekciji (`/api/admin/access`) · „izaberi reči" po lekciji (`/api/admin/access/words`).
  Matrica 16×22 je namerno uklonjena — bila je prekomplikovana za posao koji se svodi na
  „dokle je grupa stigla".
- **Bez sesije nema pristupa u produkciji.** `resolveUser` vraća `null`, rute vraćaju 401,
  a korisnik ide na `/nije-prijavljen`. Dev fallback (`dev-local`) radi samo van produkcije.

## Skripte

Sve prate isti obrazac: `pool` iz `lib/db`, transakcija gde je potrebno, **dry-run po difoltu**,
`--apply` za stvarni upis, sažetak sa brojevima na kraju.

| komanda | šta radi |
|---|---|
| `pnpm migrate` | uvoz iz Sheet-a u bazu (jednokratno, odrađeno) |
| `pnpm recap` | skrati termine preko `maximum_interval` |
| `pnpm verify` | dokaz da nijedan student ne gubi reči iz vidokruga |
| `pnpm proveri-pristup` | regresija za pristup po reči (testni korisnik, sam se briše) |
| `pnpm proveri-reci` | poredi stari Sheet sa bazom reč po reč |
| `pnpm sync-groups` | popuni `anki_user_groups` iz Moodle-a za sve upisane |
| `pnpm typecheck` / `pnpm lint` | pre svakog commit-a |

Pokretanje van pnpm skripti: `./node_modules/.bin/tsx --env-file=.env.local scripts/<ime>.ts`.

## Dizajn (prati ulum.rs)

Svetla tema, Roboto, zaobljene kartice, meke senke. Boje su Tailwind 4 `@theme` tokeni u
`app/globals.css` — **koristi utility klase, ne hardkoduj hex**: `ulum-blue` `#284b70` (primarno,
naslovi, prednja strana), `ulum-green` `#77a290` (uspeh, odgovori, „Dobro"), `ulum-pink` `#cc3366`
(greške, „Ponovo"), `ulum-yellow` `#fdd05a` („Teško", tamni tekst na njemu), `ulum-cream` `#f4efe6`
i `ulum-paper` `#faf7f2` (pozadine), `ulum-ink` `#33373d` (tekst). Sve je na bosanskom (`lang="bs"`).

Konvencije: panel = `rounded-2xl bg-white shadow-sm p-5`, kartica = `rounded-3xl shadow-md`,
greška klijentu uvek kao `{ error: string }` uz odgovarajući HTTP status.

## Zamke koje su nas već koštale

1. `pages/api/lti/[...path].ts` **mora** raditi `delete req.cookies` — Next pre-popunjava taj objekat,
   pa cookie-parser preskoči i nikad ne postavi `req.secret` → potpisani kolačići pucaju.
2. Ne dodavati `X-Frame-Options` — oborio bi LTI launch. Uokvirivanje se kontroliše samo
   kroz CSP `frame-ancestors` u `next.config.ts`.
3. `learning_steps` se mora čuvati u `anki_reviews`; bez njega kartica ne diplomira iz Learning
   u Review i zaglavi se na 10 minuta.
4. ESLint pravilo `react-hooks/set-state-in-effect` puca na „dohvati na mount" obrazac. Gde je
   moguće, prvi izraz u async funkciji treba da bude `await`; gde nije, stoji ciljani disable sa razlogom.
5. Ovo nije Next.js kakav znaš iz treninga (v16) — proveri `node_modules/next/dist/docs/` pre pisanja.
