'use client';

import { useCallback, useEffect, useState } from 'react';

/* ─────────────────────────────── tipovi ─────────────────────────────── */

interface Lesson { id: number; naziv: string; redosled: number; brojReci?: number }
interface Word { id: number; lessonId: number; lesson: string; front: string; back: string; key: string; arhivirana: boolean }
interface Group { courseId: string; courseName: string | null; groupId: string; groupName: string | null }
interface Rule { id: number; courseId: string; courseName: string | null; groupId: string; groupName: string | null; lessonId: number; lesson: string; openFrom: string | null; otvorena: boolean }
interface LessonSummary { lessonId: number; ukupno: number; otvoreno: number; rezim: 'cela' | 'delimicno' | 'zatvorena' }
interface WordAccess { id: number; front: string; back: string; otvorena: boolean }
interface Izbor { lessonId: number; reci: WordAccess[]; izabrane: Set<number>; filter: string }
interface MoodleCourse { id: number; fullname: string; shortname: string }
interface MoodleGroup { id: number; name: string }
interface StudentRow { id: number; sub: string; ime: string | null; brojGrupa: number; napredak: number; poslednjiPut: string | null }
interface Upozorenja {
  bezGrupe: number;
  grupeBezSadrzaja: { courseId: string; courseName: string | null; groupId: string; groupName: string | null; studenata: number }[];
  lekcijeBezReci: { id: number; naziv: string }[];
}
interface Detalj {
  student: { id: number; sub: string; ime: string | null };
  grupe: Group[];
  vidljivoUkupno: number;
  otvorenoKrozGrupe: number;
  zadrzanoKrozNapredak: number;
  zaDanas: number;
  nauceno: number;
  lekcije: { lesson: string; total: number; learned: number }[];
}

type Tab = 'reci' | 'raspored' | 'ko-vidi' | 'podesavanja';

const TABOVI: { key: Tab; label: string }[] = [
  { key: 'reci', label: 'Reči' },
  { key: 'raspored', label: 'Raspored' },
  { key: 'ko-vidi', label: 'Ko šta vidi' },
  { key: 'podesavanja', label: 'Podešavanja' },
];

/* ─────────────────────────────── pomoćno ─────────────────────────────── */

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Greška');
  return data as T;
}

function grupaKljuc(g: { courseId: string; groupId: string }) {
  return `${g.courseId}::${g.groupId}`;
}

function Kartica({ naslov, opis, children }: { naslov: string; opis?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-white shadow-sm p-5 mb-5">
      <h2 className="text-sm font-semibold text-ulum-blue mb-1">{naslov}</h2>
      {opis && <p className="text-xs text-ulum-ink/60 mb-4 leading-relaxed">{opis}</p>}
      {children}
    </section>
  );
}

function Dugme({
  children, onClick, disabled, vrsta = 'primarno', tip = 'button',
}: {
  children: React.ReactNode; onClick?: () => void; disabled?: boolean;
  vrsta?: 'primarno' | 'tiho' | 'opasno'; tip?: 'button' | 'submit';
}) {
  const cls = {
    primarno: 'bg-ulum-blue text-white hover:bg-ulum-blue-dark',
    tiho: 'bg-ulum-cream text-ulum-ink hover:brightness-95',
    opasno: 'bg-white text-ulum-pink ring-1 ring-ulum-pink/30 hover:bg-ulum-pink/5',
  }[vrsta];
  return (
    <button
      type={tip}
      onClick={onClick}
      disabled={disabled}
      className={`px-3 py-2 rounded-xl text-sm font-medium disabled:opacity-50 transition ${cls}`}
    >
      {children}
    </button>
  );
}

const inputCls =
  'w-full px-3 py-2 rounded-lg bg-ulum-paper ring-1 ring-ulum-cream focus:ring-ulum-blue/40 focus:outline-none text-sm';

/* ─────────────────────────────── stranica ─────────────────────────────── */

export default function AdminPage() {
  const [tab, setTab] = useState<Tab>('reci');
  const [greska, setGreska] = useState<string | null>(null);
  const [poruka, setPoruka] = useState<string | null>(null);

  const javi = useCallback((p: string) => {
    setPoruka(p);
    setGreska(null);
    setTimeout(() => setPoruka(null), 4000);
  }, []);
  const pukloJe = useCallback((e: unknown) => {
    setGreska(e instanceof Error ? e.message : 'Greška');
  }, []);

  return (
    <main className="min-h-dvh bg-ulum-paper text-ulum-ink px-4 py-6">
      <div className="mx-auto w-full max-w-5xl">
        <header className="flex items-center gap-3 mb-5">
          <span className="grid place-items-center w-9 h-9 rounded-lg bg-ulum-blue text-white font-bold">ع</span>
          <div className="leading-tight flex-1">
            <h1 className="text-ulum-blue font-bold">Admin panel</h1>
            <p className="text-[11px] text-ulum-ink/50">Ulum — arapske kartice</p>
          </div>
          <a href="/study" className="text-sm text-ulum-blue/80 hover:text-ulum-blue">← Kartice</a>
        </header>

        <nav className="flex flex-wrap gap-1.5 mb-5">
          {TABOVI.map((t) => (
            <button
              key={t.key}
              onClick={() => { setTab(t.key); setGreska(null); }}
              className={`px-3.5 py-2 rounded-xl text-sm font-medium transition ${
                tab === t.key
                  ? 'bg-ulum-blue text-white shadow-sm'
                  : 'bg-white text-ulum-ink/70 hover:text-ulum-blue shadow-sm'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        {greska && (
          <div className="mb-4 rounded-xl bg-ulum-pink/10 text-ulum-pink px-4 py-3 text-sm">{greska}</div>
        )}
        {poruka && (
          <div className="mb-4 rounded-xl bg-ulum-green/10 text-ulum-green-dark px-4 py-3 text-sm">{poruka}</div>
        )}

        {tab === 'reci' && <TabReci javi={javi} pukloJe={pukloJe} />}
        {tab === 'raspored' && <TabRaspored javi={javi} pukloJe={pukloJe} />}
        {tab === 'ko-vidi' && <TabKoVidi pukloJe={pukloJe} />}
        {tab === 'podesavanja' && <TabPodesavanja javi={javi} pukloJe={pukloJe} />}
      </div>
    </main>
  );
}

interface TabProps {
  javi: (p: string) => void;
  pukloJe: (e: unknown) => void;
}

/* ──────────────────────────────── REČI ──────────────────────────────── */

function TabReci({ javi, pukloJe }: TabProps) {
  const [lekcije, setLekcije] = useState<Lesson[]>([]);
  const [izabrana, setIzabrana] = useState<number | null>(null);
  const [reci, setReci] = useState<Word[]>([]);
  const [ucitava, setUcitava] = useState(true);
  const [novaFront, setNovaFront] = useState('');
  const [novaBack, setNovaBack] = useState('');
  const [bulk, setBulk] = useState('');
  const [novaLekcija, setNovaLekcija] = useState('');

  const ucitajLekcije = useCallback(async () => {
    const d = await api<{ lekcije: Lesson[] }>('/api/admin/lessons');
    setLekcije(d.lekcije);
    setIzabrana((prev) => prev ?? d.lekcije[0]?.id ?? null);
  }, []);

  const ucitajReci = useCallback(async (lessonId: number) => {
    setUcitava(true);
    try {
      const d = await api<{ reci: Word[] }>(`/api/admin/words?lekcija=${lessonId}`);
      setReci(d.reci);
    } finally {
      setUcitava(false);
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- dohvat na mount
  useEffect(() => { ucitajLekcije().catch(pukloJe); }, [ucitajLekcije, pukloJe]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- dohvat kad se promeni lekcija
  useEffect(() => { if (izabrana) ucitajReci(izabrana).catch(pukloJe); }, [izabrana, ucitajReci, pukloJe]);

  async function dodajRec() {
    if (!izabrana || !novaFront.trim() || !novaBack.trim()) return;
    try {
      await api('/api/admin/words', {
        method: 'POST',
        body: JSON.stringify({ lessonId: izabrana, front: novaFront, back: novaBack }),
      });
      setNovaFront(''); setNovaBack('');
      await ucitajReci(izabrana); await ucitajLekcije();
      javi('Reč dodata.');
    } catch (e) { pukloJe(e); }
  }

  async function sacuvajRec(w: Word, front: string, back: string) {
    if (front === w.front && back === w.back) return;
    try {
      await api('/api/admin/words', {
        method: 'PATCH',
        body: JSON.stringify({ id: w.id, front, back }),
      });
      setReci((r) => r.map((x) => (x.id === w.id ? { ...x, front, back } : x)));
      javi('Sačuvano — napredak studenata je zadržan.');
    } catch (e) { pukloJe(e); }
  }

  async function arhiviraj(w: Word) {
    try {
      await api(`/api/admin/words?id=${w.id}`, { method: 'DELETE' });
      if (izabrana) await ucitajReci(izabrana);
      await ucitajLekcije();
      javi('Reč arhivirana — napredak je sačuvan.');
    } catch (e) { pukloJe(e); }
  }

  async function nalepi() {
    if (!izabrana || !bulk.trim()) return;
    try {
      const d = await api<{ dodato: number; preskoceno: number; greske: string[] }>(
        '/api/admin/words/bulk',
        { method: 'POST', body: JSON.stringify({ lessonId: izabrana, text: bulk }) },
      );
      setBulk('');
      await ucitajReci(izabrana); await ucitajLekcije();
      javi(`Dodato ${d.dodato}, preskočeno ${d.preskoceno} duplikata.${d.greske.length ? ' ' + d.greske[0] : ''}`);
    } catch (e) { pukloJe(e); }
  }

  async function dodajLekciju() {
    if (!novaLekcija.trim()) return;
    try {
      await api('/api/admin/lessons', { method: 'POST', body: JSON.stringify({ naziv: novaLekcija }) });
      setNovaLekcija('');
      await ucitajLekcije();
      javi('Lekcija dodata.');
    } catch (e) { pukloJe(e); }
  }

  return (
    <div className="grid md:grid-cols-[220px_1fr] gap-5">
      <aside className="rounded-2xl bg-white shadow-sm p-3 h-fit">
        <h2 className="text-sm font-semibold text-ulum-blue px-2 mb-2">Lekcije</h2>
        <ul className="space-y-0.5 mb-3 max-h-[420px] overflow-y-auto">
          {lekcije.map((l) => (
            <li key={l.id}>
              <button
                onClick={() => setIzabrana(l.id)}
                className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm transition ${
                  izabrana === l.id ? 'bg-ulum-blue/10 text-ulum-blue font-medium' : 'hover:bg-ulum-cream'
                }`}
              >
                <span className="truncate">{l.naziv}</span>
                <span className="text-[11px] text-ulum-ink/40 shrink-0 ml-2">{l.brojReci ?? 0}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="flex gap-1.5 px-1">
          <input
            className={inputCls}
            placeholder="Nova lekcija"
            value={novaLekcija}
            onChange={(e) => setNovaLekcija(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && dodajLekciju()}
          />
          <Dugme vrsta="tiho" onClick={dodajLekciju}>+</Dugme>
        </div>
      </aside>

      <div>
        <Kartica
          naslov="Dodaj reč"
          opis="Izmena teksta postojeće reči NE resetuje napredak studenata — ključ kartice ostaje isti."
        >
          <div className="flex flex-col sm:flex-row gap-2">
            <input className={inputCls} dir="auto" placeholder="Arapski (prednja strana)" value={novaFront} onChange={(e) => setNovaFront(e.target.value)} />
            <input className={inputCls} dir="auto" placeholder="Prevod (poleđina)" value={novaBack} onChange={(e) => setNovaBack(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && dodajRec()} />
            <Dugme onClick={dodajRec} disabled={!izabrana}>Dodaj</Dugme>
          </div>

          <details className="mt-4">
            <summary className="text-xs font-medium text-ulum-blue/80 cursor-pointer">
              Nalepi više reči odjednom
            </summary>
            <p className="text-xs text-ulum-ink/60 mt-2 mb-2">
              Jedan red = jedna reč, arapski i prevod razdvojeni tabom (kopiranje iz Excela radi samo od sebe).
            </p>
            <textarea
              className={`${inputCls} h-28 font-mono`}
              dir="auto"
              placeholder={'أَخٌ\tBrat\nأُخْتٌ\tSestra'}
              value={bulk}
              onChange={(e) => setBulk(e.target.value)}
            />
            <div className="mt-2"><Dugme vrsta="tiho" onClick={nalepi} disabled={!bulk.trim()}>Uvezi</Dugme></div>
          </details>
        </Kartica>

        <Kartica naslov={`Reči (${reci.length})`}>
          {ucitava ? (
            <p className="text-sm text-ulum-ink/50">Učitavanje…</p>
          ) : reci.length === 0 ? (
            <p className="text-sm text-ulum-ink/50">Ova lekcija još nema reči.</p>
          ) : (
            <div className="overflow-x-auto -mx-2">
              <table className="w-full text-sm">
                <tbody>
                  {reci.map((w) => (
                    <RedReci key={w.id} w={w} onSave={sacuvajRec} onArchive={arhiviraj} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Kartica>
      </div>
    </div>
  );
}

function RedReci({
  w, onSave, onArchive,
}: {
  w: Word;
  onSave: (w: Word, front: string, back: string) => void;
  onArchive: (w: Word) => void;
}) {
  const [front, setFront] = useState(w.front);
  const [back, setBack] = useState(w.back);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- sinhronizuje polje kad se red promeni spolja
  useEffect(() => { setFront(w.front); setBack(w.back); }, [w.front, w.back]);

  return (
    <tr className={w.arhivirana ? 'opacity-40' : ''}>
      <td className="py-1 pr-2 w-1/2">
        <input
          className="w-full px-2 py-1.5 rounded-lg bg-transparent hover:bg-ulum-paper focus:bg-ulum-paper focus:outline-none focus:ring-1 focus:ring-ulum-blue/30 text-lg"
          dir="auto" value={front}
          onChange={(e) => setFront(e.target.value)}
          onBlur={() => onSave(w, front.trim(), back.trim())}
        />
      </td>
      <td className="py-1 pr-2 w-1/2">
        <input
          className="w-full px-2 py-1.5 rounded-lg bg-transparent hover:bg-ulum-paper focus:bg-ulum-paper focus:outline-none focus:ring-1 focus:ring-ulum-blue/30"
          dir="auto" value={back}
          onChange={(e) => setBack(e.target.value)}
          onBlur={() => onSave(w, front.trim(), back.trim())}
        />
      </td>
      <td className="py-1 text-right w-10">
        <button
          onClick={() => onArchive(w)}
          title="Arhiviraj (napredak ostaje sačuvan)"
          className="px-2 py-1 rounded-lg text-ulum-ink/30 hover:text-ulum-pink hover:bg-ulum-pink/5"
        >
          ✕
        </button>
      </td>
    </tr>
  );
}

/* ────────────────────────────── RASPORED ────────────────────────────── */

/**
 * Jedna grupa — jedan ekran.
 *
 * Ranije je ovde stajala matrica 16 lekcija × 22 grupe. Posao je u stvari mnogo prostiji:
 * "ova grupa je stigla do lekcije 5". Zato je glavni potez jedan izbor („Otvoreno do…"),
 * prekidač po lekciji je za izuzetke, a „izaberi reči" za najfiniji nivo — ono što je
 * Google Sheet imao kao kvačicu po reči po grupi.
 */
function TabRaspored({ javi, pukloJe }: TabProps) {
  const [kursevi, setKursevi] = useState<MoodleCourse[]>([]);
  const [wsRadi, setWsRadi] = useState(true);
  const [kurs, setKurs] = useState('');
  const [ucitaneGrupe, setUcitaneGrupe] = useState<{ courseId: string; grupe: MoodleGroup[] }>({
    courseId: '',
    grupe: [],
  });
  const grupe = ucitaneGrupe.courseId === kurs ? ucitaneGrupe.grupe : [];
  const [grupa, setGrupa] = useState('');
  const [lekcije, setLekcije] = useState<Lesson[]>([]);
  const [pravila, setPravila] = useState<Rule[]>([]);
  const [ucitanSazetak, setUcitanSazetak] = useState<{ kljuc: string; redovi: LessonSummary[] }>({
    kljuc: '',
    redovi: [],
  });
  const [izbor, setIzbor] = useState<Izbor | null>(null);
  const [ucitava, setUcitava] = useState(true);
  const [radi, setRadi] = useState(false);
  const [pregled, setPregled] = useState(false);

  const kljuc = `${kurs}::${grupa}`;
  const sazetak = ucitanSazetak.kljuc === kljuc ? ucitanSazetak.redovi : [];

  const ucitajPravila = useCallback(async () => {
    const d = await api<{ lekcije: Lesson[]; pravila: Rule[] }>('/api/admin/access');
    setLekcije(d.lekcije);
    setPravila(d.pravila);
  }, []);

  const ucitajSazetak = useCallback(async (c: string, g: string) => {
    const d = await api<{ pregled: LessonSummary[] }>(
      `/api/admin/access/words?courseId=${c}&groupId=${g}`,
    );
    setUcitanSazetak({ kljuc: `${c}::${g}`, redovi: d.pregled });
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const d = await api<{ kursevi: MoodleCourse[]; wsRadi: boolean }>('/api/admin/moodle');
        setKursevi(d.kursevi);
        setWsRadi(d.wsRadi);
        await ucitajPravila();
      } catch (e) {
        pukloJe(e);
      } finally {
        setUcitava(false);
      }
    })();
  }, [ucitajPravila, pukloJe]);

  useEffect(() => {
    if (!kurs) return;
    api<{ grupe: MoodleGroup[] }>(`/api/admin/moodle?courseId=${kurs}`)
      .then((d) => setUcitaneGrupe({ courseId: kurs, grupe: d.grupe }))
      .catch(pukloJe);
  }, [kurs, pukloJe]);

  useEffect(() => {
    if (!kurs || !grupa) return;
    api<{ pregled: LessonSummary[] }>(`/api/admin/access/words?courseId=${kurs}&groupId=${grupa}`)
      .then((d) => setUcitanSazetak({ kljuc: `${kurs}::${grupa}`, redovi: d.pregled }))
      .catch(pukloJe);
  }, [kurs, grupa, pukloJe]);

  const imeKursa = kursevi.find((k) => String(k.id) === kurs)?.fullname ?? null;
  const imeGrupe = grupe.find((g) => String(g.id) === grupa)?.name ?? null;

  const mojaPravila = pravila.filter((p) => p.courseId === kurs && p.groupId === grupa);
  const pravilo = (l: Lesson) => mojaPravila.find((p) => p.lessonId === l.id);
  const stanje = (l: Lesson): LessonSummary =>
    sazetak.find((s) => s.lessonId === l.id) ?? {
      lessonId: l.id,
      ukupno: l.brojReci ?? 0,
      otvoreno: 0,
      rezim: 'zatvorena',
    };

  const otvorenihLekcija = lekcije.filter((l) => stanje(l).rezim !== 'zatvorena').length;
  const otvorenihReci = sazetak.reduce((n, s) => n + s.otvoreno, 0);
  const imaDelimicnih = sazetak.some((s) => s.rezim === 'delimicno');

  /** Do koje lekcije je otvorena CELA lekcija u nizu (0 = nijedna). */
  const doLekcije = (() => {
    let n = 0;
    for (const l of lekcije) {
      if (stanje(l).rezim === 'cela') n++;
      else break;
    }
    return n;
  })();
  const rucno = imaDelimicnih || (otvorenihLekcija > 0 && otvorenihLekcija !== doLekcije);

  async function osvezi() {
    await Promise.all([ucitajPravila(), ucitajSazetak(kurs, grupa)]);
  }

  async function uradi(fn: () => Promise<void>, poruka: string) {
    if (!kurs || !grupa) return;
    setRadi(true);
    try {
      await fn();
      await osvezi();
      javi(poruka);
    } catch (e) {
      pukloJe(e);
    } finally {
      setRadi(false);
    }
  }

  const identitet = { courseId: kurs, courseName: imeKursa, groupId: grupa, groupName: imeGrupe };

  /** Grubi potez: cele lekcije 1..n, sve ostalo zatvoreno, izbori po reči se brišu. */
  function postaviDoLekcije(n: number) {
    const lessonIds = lekcije.slice(0, n).map((l) => l.id);
    setIzbor(null);
    uradi(
      () =>
        api('/api/admin/access/bulk', {
          method: 'POST',
          body: JSON.stringify({ ...identitet, lessonIds }),
        }),
      n === 0 ? `Sve zatvoreno za „${imeGrupe}".` : `Otvoreno ${n} lekcija za „${imeGrupe}".`,
    );
  }

  /** Prekidač: cela lekcija ili ništa. Briše izbor reči za tu lekciju. */
  function prebaci(l: Lesson) {
    const zatvorena = stanje(l).rezim === 'zatvorena';
    if (izbor?.lessonId === l.id) setIzbor(null);
    uradi(
      () =>
        zatvorena
          ? api('/api/admin/access', {
              method: 'POST',
              body: JSON.stringify({ ...identitet, lessonId: l.id, openFrom: null }),
            })
          : api(
              `/api/admin/access?courseId=${kurs}&groupId=${grupa}&lessonId=${l.id}`,
              { method: 'DELETE' },
            ),
      zatvorena ? `${l.naziv}: cela lekcija otvorena.` : `${l.naziv} zatvorena.`,
    );
  }

  function postaviDatum(l: Lesson, datum: string) {
    uradi(
      () =>
        api('/api/admin/access', {
          method: 'POST',
          body: JSON.stringify({ ...identitet, lessonId: l.id, openFrom: datum || null }),
        }),
      datum ? `${l.naziv} se otvara ${datum}.` : `${l.naziv} otvorena odmah.`,
    );
  }

  function otvoriIzbor(l: Lesson) {
    if (izbor?.lessonId === l.id) {
      setIzbor(null);
      return;
    }
    api<{ reci: WordAccess[] }>(
      `/api/admin/access/words?courseId=${kurs}&groupId=${grupa}&lessonId=${l.id}`,
    )
      .then((d) =>
        setIzbor({
          lessonId: l.id,
          reci: d.reci,
          izabrane: new Set(d.reci.filter((r) => r.otvorena).map((r) => r.id)),
          filter: '',
        }),
      )
      .catch(pukloJe);
  }

  function sacuvajIzbor(l: Lesson) {
    if (!izbor) return;
    const wordIds = [...izbor.izabrane];
    setIzbor(null);
    uradi(
      () =>
        api('/api/admin/access/words', {
          method: 'POST',
          body: JSON.stringify({ ...identitet, lessonId: l.id, wordIds }),
        }),
      wordIds.length === 0
        ? `${l.naziv}: nijedna reč nije otvorena.`
        : wordIds.length === izbor.reci.length
          ? `${l.naziv}: cela lekcija otvorena.`
          : `${l.naziv}: otvoreno ${wordIds.length} od ${izbor.reci.length} reči.`,
    );
  }

  if (ucitava) {
    return (
      <Kartica naslov="Raspored">
        <p className="text-sm text-ulum-ink/50">Učitavanje…</p>
      </Kartica>
    );
  }

  return (
    <>
      {!wsRadi && (
        <Kartica naslov="Moodle nije dostupan">
          <p className="text-sm text-ulum-ink/70 leading-relaxed">
            Lista kurseva je prazna. U Moodle-u pod <span className="font-medium">Site administration
            → Server → Web services → External services</span> proveri da su odobrene funkcije{' '}
            <code className="text-xs bg-ulum-paper px-1 rounded">core_course_get_courses_by_field</code>{' '}
            i <code className="text-xs bg-ulum-paper px-1 rounded">core_group_get_course_groups</code>.
          </p>
        </Kartica>
      )}

      <Kartica
        naslov="1. Izaberi grupu"
        opis="Kursevi i grupe se čitaju uživo iz Moodle-a — biraš iz liste, ništa se ne kuca."
      >
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-ulum-ink/70 mb-1">Kurs</label>
            <select
              className={inputCls}
              value={kurs}
              onChange={(e) => {
                setKurs(e.target.value);
                setGrupa('');
                setIzbor(null);
              }}
            >
              <option value="">— izaberi kurs —</option>
              {kursevi.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.fullname}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-ulum-ink/70 mb-1">Grupa</label>
            <select
              className={inputCls}
              value={grupa}
              onChange={(e) => {
                setGrupa(e.target.value);
                setIzbor(null);
              }}
              disabled={!kurs || grupe.length === 0}
            >
              <option value="">
                {!kurs ? '— prvo izaberi kurs —' : grupe.length === 0 ? '— kurs nema grupa —' : '— izaberi grupu —'}
              </option>
              {grupe.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Kartica>

      {grupa && (
        <Kartica
          naslov={`2. Šta uči „${imeGrupe}"`}
          opis="Najčešći potez je jedan: dokle je grupa stigla. Ispod toga ide sitnije — po lekciji, pa i po reči."
        >
          <div className="flex flex-wrap items-center gap-2 mb-2 p-3 rounded-xl bg-ulum-cream/50">
            <span className="text-sm font-medium text-ulum-ink">Otvoreno do:</span>
            <select
              className="px-3 py-2 rounded-lg bg-white ring-1 ring-ulum-cream focus:ring-ulum-blue/40 focus:outline-none text-sm font-medium"
              value={rucno ? '' : String(doLekcije)}
              disabled={radi}
              onChange={(e) => postaviDoLekcije(Number(e.target.value))}
            >
              {rucno && <option value="">— ručno izabrano —</option>}
              <option value="0">ništa nije otvoreno</option>
              {lekcije.map((l, i) => (
                <option key={l.id} value={i + 1}>
                  {l.naziv}
                </option>
              ))}
            </select>
            <span className="text-xs text-ulum-ink/60">
              trenutno: <b>{otvorenihReci}</b> reči u <b>{otvorenihLekcija}</b> od {lekcije.length} lekcija
            </span>
          </div>
          <p className="mb-5 text-xs text-ulum-ink/45 leading-relaxed">
            &bdquo;Otvoreno do…&ldquo; postavlja <b>cele lekcije</b> i poništava pojedinačno izabrane reči.
          </p>

          <ul className="space-y-1.5">
            {lekcije.map((l) => {
              const st = stanje(l);
              const p = pravilo(l);
              const biran = izbor?.lessonId === l.id;
              return (
                <li key={l.id} className="space-y-1.5">
                  <div
                    className={`flex flex-wrap items-center gap-3 px-3 py-2.5 rounded-xl transition ${
                      st.rezim === 'cela'
                        ? 'bg-ulum-green/10'
                        : st.rezim === 'delimicno'
                          ? 'bg-ulum-yellow/20'
                          : 'bg-ulum-paper'
                    }`}
                  >
                    <button
                      onClick={() => prebaci(l)}
                      disabled={radi}
                      aria-label={st.rezim === 'zatvorena' ? `Otvori ${l.naziv}` : `Zatvori ${l.naziv}`}
                      title={
                        st.rezim === 'delimicno'
                          ? 'Zatvori celu lekciju (poništava izbor reči)'
                          : st.rezim === 'cela'
                            ? 'Zatvori lekciju'
                            : 'Otvori celu lekciju'
                      }
                      className={`relative w-11 h-6 shrink-0 rounded-full transition disabled:opacity-50 ${
                        st.rezim === 'cela'
                          ? 'bg-ulum-green'
                          : st.rezim === 'delimicno'
                            ? 'bg-ulum-yellow'
                            : 'bg-ulum-ink/15'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-all ${
                          st.rezim === 'zatvorena' ? 'left-0.5' : st.rezim === 'cela' ? 'left-[22px]' : 'left-3'
                        }`}
                      />
                    </button>

                    <span className="flex-1 min-w-[120px] text-sm font-medium text-ulum-ink">
                      {l.naziv}
                      <span className="ml-2 text-xs font-normal text-ulum-ink/40">
                        {st.rezim === 'delimicno'
                          ? `${st.otvoreno} od ${st.ukupno} reči`
                          : `${st.ukupno} reči`}
                      </span>
                    </span>

                    <button
                      onClick={() => otvoriIzbor(l)}
                      disabled={radi || st.ukupno === 0}
                      className="text-xs font-medium text-ulum-blue/80 hover:text-ulum-blue disabled:opacity-40 shrink-0"
                    >
                      {biran ? '▾ zatvori' : '▸ izaberi reči'}
                    </button>

                    {st.rezim === 'cela' && p && (
                      <span className="flex items-center gap-2">
                        {p.otvorena ? (
                          <span className="text-xs font-medium text-ulum-green-dark">otvoreno</span>
                        ) : (
                          <span className="text-xs font-medium text-ulum-ink/60">čeka {p.openFrom}</span>
                        )}
                        <input
                          type="date"
                          value={p.openFrom ?? ''}
                          disabled={radi}
                          onChange={(e) => postaviDatum(l, e.target.value)}
                          title="Zakaži otvaranje za kasnije (prazno = odmah)"
                          className="w-[128px] text-[11px] px-2 py-1 rounded-md bg-white ring-1 ring-ulum-cream focus:outline-none focus:ring-ulum-blue/40"
                        />
                      </span>
                    )}
                  </div>

                  {biran && izbor && (
                    <IzborReci
                      lekcija={l}
                      izbor={izbor}
                      radi={radi}
                      promeni={setIzbor}
                      sacuvaj={() => sacuvajIzbor(l)}
                      odustani={() => setIzbor(null)}
                    />
                  )}
                </li>
              );
            })}
          </ul>

          <p className="mt-4 text-xs text-ulum-ink/50 leading-relaxed">
            Zatvaranje lekcije <b>ne oduzima napredak</b> — ko je već počeo, nastavlja da ponavlja
            svoje reči. Zatvaranje samo sprečava da dobija nove.
          </p>
        </Kartica>
      )}

      <Kartica naslov="Pregled svih grupa">
        <button
          onClick={() => setPregled((v) => !v)}
          className="text-xs font-medium text-ulum-blue/80 hover:text-ulum-blue"
        >
          {pregled ? '▾ Sakrij' : '▸ Prikaži ko šta ima otvoreno'}
        </button>
        {pregled && (
          <ul className="mt-3 space-y-1.5">
            {[...new Map(pravila.map((p) => [`${p.courseId}::${p.groupId}`, p])).values()].map((p) => {
              const n = pravila.filter(
                (x) => x.courseId === p.courseId && x.groupId === p.groupId,
              ).length;
              return (
                <li
                  key={`${p.courseId}::${p.groupId}`}
                  className="flex items-center justify-between gap-3 text-sm px-3 py-2 rounded-lg bg-ulum-paper"
                >
                  <span>
                    <b className="text-ulum-ink">{p.groupName ?? p.groupId}</b>
                    <span className="text-xs text-ulum-ink/40 ml-2">
                      {p.courseName ?? `kurs ${p.courseId}`}
                    </span>
                  </span>
                  <span className="text-xs text-ulum-ink/60 shrink-0">
                    {n} {n === 1 ? 'cela lekcija' : 'celih lekcija'}
                  </span>
                </li>
              );
            })}
            {pravila.length === 0 && (
              <li className="text-sm text-ulum-ink/50">Nijedna grupa još nema otvorenu celu lekciju.</li>
            )}
          </ul>
        )}
        <p className="mt-3 text-xs text-ulum-ink/45">
          Ovde se broje samo cele lekcije. Grupe kojima su birane pojedinačne reči vide se
          kad ih izabereš gore.
        </p>
      </Kartica>
    </>
  );
}

/**
 * Kvačica po reči — ono što je Sheet imao kao kolonu po grupi.
 * Retko treba, zato je sklonjeno iza „izaberi reči" umesto da stoji stalno otvoreno.
 */
function IzborReci({
  lekcija,
  izbor,
  radi,
  promeni,
  sacuvaj,
  odustani,
}: {
  lekcija: Lesson;
  izbor: Izbor;
  radi: boolean;
  promeni: (i: Izbor) => void;
  sacuvaj: () => void;
  odustani: () => void;
}) {
  const trazi = izbor.filter.trim().toLowerCase();
  const vidljive = trazi
    ? izbor.reci.filter(
        (r) => r.front.toLowerCase().includes(trazi) || r.back.toLowerCase().includes(trazi),
      )
    : izbor.reci;

  const prebaciRec = (id: number) => {
    const s = new Set(izbor.izabrane);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    promeni({ ...izbor, izabrane: s });
  };

  const promenjeno =
    izbor.izabrane.size !== izbor.reci.filter((r) => r.otvorena).length ||
    izbor.reci.some((r) => r.otvorena !== izbor.izabrane.has(r.id));

  return (
    <div className="ml-4 mb-2 p-4 rounded-xl bg-white ring-1 ring-ulum-cream">
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <span className="text-sm font-medium text-ulum-ink">
          {lekcija.naziv}: izabrano <b>{izbor.izabrane.size}</b> od {izbor.reci.length}
        </span>
        <span className="flex-1" />
        <button
          onClick={() => promeni({ ...izbor, izabrane: new Set(izbor.reci.map((r) => r.id)) })}
          className="text-xs font-medium px-2 py-1 rounded-md bg-ulum-paper hover:bg-ulum-cream"
        >
          Sve
        </button>
        <button
          onClick={() => promeni({ ...izbor, izabrane: new Set() })}
          className="text-xs font-medium px-2 py-1 rounded-md bg-ulum-paper hover:bg-ulum-cream"
        >
          Nijedna
        </button>
        <input
          value={izbor.filter}
          onChange={(e) => promeni({ ...izbor, filter: e.target.value })}
          placeholder="pretraži…"
          className="w-32 text-xs px-2 py-1 rounded-md bg-ulum-paper focus:outline-none focus:ring-1 focus:ring-ulum-blue/40"
        />
      </div>

      <ul className="max-h-72 overflow-y-auto grid sm:grid-cols-2 gap-x-4 gap-y-0.5 pr-1">
        {vidljive.map((r) => (
          <li key={r.id}>
            <label className="flex items-center gap-2 px-2 py-1 rounded-md hover:bg-ulum-paper cursor-pointer">
              <input
                type="checkbox"
                checked={izbor.izabrane.has(r.id)}
                onChange={() => prebaciRec(r.id)}
                className="w-4 h-4 accent-ulum-green shrink-0"
              />
              <span className="text-sm text-ulum-ink truncate" dir="auto">
                {r.front}
              </span>
              <span className="text-xs text-ulum-ink/45 truncate">{r.back}</span>
            </label>
          </li>
        ))}
        {vidljive.length === 0 && (
          <li className="text-sm text-ulum-ink/50 px-2 py-1">Nema reči za tu pretragu.</li>
        )}
      </ul>

      <div className="flex items-center gap-2 mt-3">
        <Dugme onClick={sacuvaj} disabled={radi || !promenjeno}>
          Sačuvaj izbor
        </Dugme>
        <Dugme onClick={odustani} vrsta="tiho">
          Odustani
        </Dugme>
        {izbor.izabrane.size === izbor.reci.length && (
          <span className="text-xs text-ulum-ink/50">
            Sve izabrano = cela lekcija, pa se i nove reči same uključe.
          </span>
        )}
      </div>
    </div>
  );
}
/* ────────────────────────────── KO ŠTA VIDI ────────────────────────────── */

function TabKoVidi({ pukloJe }: { pukloJe: (e: unknown) => void }) {
  const [studenti, setStudenti] = useState<StudentRow[]>([]);
  const [upozorenja, setUpozorenja] = useState<Upozorenja | null>(null);
  const [mode, setMode] = useState<'open' | 'groups'>('open');
  const [detalj, setDetalj] = useState<Detalj | null>(null);
  const [trazi, setTrazi] = useState('');
  const [ucitava, setUcitava] = useState(true);

  useEffect(() => {
    api<{ studenti: StudentRow[]; upozorenja: Upozorenja; mode: 'open' | 'groups' }>('/api/admin/preview')
      .then((d) => { setStudenti(d.studenti); setUpozorenja(d.upozorenja); setMode(d.mode); })
      .catch(pukloJe)
      .finally(() => setUcitava(false));
  }, [pukloJe]);

  const filtrirani = studenti.filter((s) =>
    (s.ime ?? '').toLowerCase().includes(trazi.toLowerCase()) || s.sub.includes(trazi),
  );

  return (
    <>
      {upozorenja && (
        <Kartica naslov="Upozorenja">
          <ul className="space-y-2 text-sm">
            <li className="flex items-start gap-2">
              <span>{upozorenja.bezGrupe > 0 ? '⚠️' : '✅'}</span>
              <span>
                <b>{upozorenja.bezGrupe}</b> studenata nije ni u jednoj grupi.
                {mode === 'groups' && upozorenja.bezGrupe > 0 && (
                  <span className="text-ulum-pink"> Oni sada vide samo ono na čemu su već radili.</span>
                )}
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span>{upozorenja.grupeBezSadrzaja.length > 0 ? '⚠️' : '✅'}</span>
              <span>
                <b>{upozorenja.grupeBezSadrzaja.length}</b> grupa nema nijednu otvorenu lekciju
                {upozorenja.grupeBezSadrzaja.length > 0 && (
                  <span className="text-ulum-ink/60">
                    {' '}({upozorenja.grupeBezSadrzaja.slice(0, 3).map((g) => g.groupName ?? g.groupId).join(', ')}
                    {upozorenja.grupeBezSadrzaja.length > 3 ? '…' : ''})
                  </span>
                )}
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span>{upozorenja.lekcijeBezReci.length > 0 ? '⚠️' : '✅'}</span>
              <span><b>{upozorenja.lekcijeBezReci.length}</b> lekcija nema nijednu reč.</span>
            </li>
          </ul>
          <p className="mt-3 text-xs text-ulum-ink/50">
            Režim pristupa: <b>{mode === 'open' ? 'otvoreno svima' : 'po grupama'}</b> — menja se u Podešavanjima.
          </p>
        </Kartica>
      )}

      <div className="grid md:grid-cols-2 gap-5">
        <Kartica naslov={`Studenti (${filtrirani.length})`}>
          <input
            className={`${inputCls} mb-3`}
            placeholder="Traži po imenu…"
            value={trazi}
            onChange={(e) => setTrazi(e.target.value)}
          />
          {ucitava ? (
            <p className="text-sm text-ulum-ink/50">Učitavanje…</p>
          ) : (
            <ul className="space-y-1 max-h-[460px] overflow-y-auto">
              {filtrirani.slice(0, 200).map((s) => (
                <li key={s.id}>
                  <button
                    onClick={() =>
                      api<Detalj>(`/api/admin/preview?userId=${s.id}`).then(setDetalj).catch(pukloJe)
                    }
                    className={`w-full text-left px-3 py-2 rounded-lg text-sm transition ${
                      detalj?.student.id === s.id ? 'bg-ulum-blue/10' : 'hover:bg-ulum-cream'
                    }`}
                  >
                    <span className="font-medium text-ulum-ink">{s.ime ?? `#${s.sub}`}</span>
                    <span className="float-right text-[11px] text-ulum-ink/40">
                      {s.brojGrupa === 0 ? '⚠️ bez grupe' : `${s.brojGrupa} gr.`} · {s.napredak} reči
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Kartica>

        <Kartica naslov="Šta vidi danas">
          {!detalj ? (
            <p className="text-sm text-ulum-ink/50">Izaberi studenta sa liste.</p>
          ) : (
            <>
              <div className="mb-4">
                <div className="font-semibold text-ulum-blue">{detalj.student.ime ?? '—'}</div>
                <div className="text-[11px] text-ulum-ink/40">Moodle id {detalj.student.sub}</div>
              </div>

              <div className="grid grid-cols-3 gap-2 mb-4">
                {[
                  { l: 'Vidi ukupno', v: detalj.vidljivoUkupno, t: 'text-ulum-blue' },
                  { l: 'Za danas', v: detalj.zaDanas, t: 'text-ulum-pink' },
                  { l: 'Naučeno', v: detalj.nauceno, t: 'text-ulum-green' },
                ].map((x) => (
                  <div key={x.l} className="flex flex-col items-center px-2 py-2 rounded-xl bg-ulum-cream/60">
                    <span className={`text-xl font-bold ${x.t}`}>{x.v}</span>
                    <span className="text-[10px] text-ulum-ink/60">{x.l}</span>
                  </div>
                ))}
              </div>

              <p className="text-xs text-ulum-ink/60 mb-3 leading-relaxed">
                Kroz grupe mu je otvoreno <b>{detalj.otvorenoKrozGrupe}</b> reči.
                {detalj.zadrzanoKrozNapredak > 0 && (
                  <> Još <b>{detalj.zadrzanoKrozNapredak}</b> vidi zato što je na njima već radio — to mu se
                  nikad ne oduzima.</>
                )}
              </p>

              <div className="mb-3">
                <div className="text-xs font-medium text-ulum-ink/70 mb-1.5">Grupe</div>
                {detalj.grupe.length === 0 ? (
                  <span className="text-xs text-ulum-pink">Nije ni u jednoj grupi</span>
                ) : (
                  <ul className="flex flex-wrap gap-1.5">
                    {detalj.grupe.map((g) => (
                      <li key={grupaKljuc(g)} className="text-[11px] px-2 py-1 rounded-md bg-ulum-green/10 text-ulum-green-dark">
                        {g.groupName ?? g.groupId}
                        <span className="text-ulum-ink/40"> · {g.courseName ?? `kurs ${g.courseId}`}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <div className="text-xs font-medium text-ulum-ink/70 mb-1.5">Po lekcijama</div>
                <ul className="space-y-1">
                  {detalj.lekcije.map((l) => (
                    <li key={l.lesson} className="flex items-center gap-2 text-[11px]">
                      <span className="w-20 shrink-0 text-ulum-ink/60">{l.lesson}</span>
                      <div className="h-1.5 flex-1 rounded-full bg-ulum-cream overflow-hidden">
                        <div
                          className="h-full rounded-full bg-ulum-green"
                          style={{ width: `${l.total ? Math.round((l.learned / l.total) * 100) : 0}%` }}
                        />
                      </div>
                      <span className="w-12 text-right text-ulum-ink/40">{l.learned}/{l.total}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </Kartica>
      </div>
    </>
  );
}

/* ───────────────────────────── PODEŠAVANJA ───────────────────────────── */

const POLJA: { key: string; label: string; opis: string; tip: 'broj' | 'izbor'; opcije?: [string, string][] }[] = [
  { key: 'new_per_day', label: 'Novih reči dnevno', opis: 'Koliko NOVIH reči student dobija svaki dan. Ponavljanja su neograničena.', tip: 'broj' },
  { key: 'maximum_interval', label: 'Najduži interval (dana)', opis: 'Koliko najduže reč sme da nestane. Bilo je 36500 (100 godina) — zbog toga su se studentima praznile kartice.', tip: 'broj' },
  { key: 'request_retention', label: 'Ciljana retencija', opis: 'Koliko procenata reči student treba da pogodi kad dođu na red. 0.90 je preporuka za jezike.', tip: 'broj' },
  { key: 'review_ahead_days', label: 'Vežbaj još — dana unapred', opis: 'Kad student sve uradi, koliko dana unapred sme da povuče kartice.', tip: 'broj' },
  {
    key: 'access_mode', label: 'Režim pristupa', tip: 'izbor',
    opis: '&bdquo;Otvoreno svima&ldquo; ignoriše grupe i svako vidi sve. &bdquo;Po grupama&ldquo; primenjuje raspored.',
    opcije: [['open', 'Otvoreno svima'], ['groups', 'Po grupama (primeni raspored)']],
  },
];

function TabPodesavanja({ javi, pukloJe }: TabProps) {
  const [vrednosti, setVrednosti] = useState<Record<string, string>>({});
  const [cuva, setCuva] = useState(false);

  useEffect(() => {
    api<{ podesavanja: Record<string, string> }>('/api/admin/settings')
      .then((d) => setVrednosti(d.podesavanja))
      .catch(pukloJe);
  }, [pukloJe]);

  async function sacuvaj() {
    setCuva(true);
    try {
      await api('/api/admin/settings', { method: 'POST', body: JSON.stringify(vrednosti) });
      javi('Podešavanja sačuvana.');
    } catch (e) { pukloJe(e); } finally { setCuva(false); }
  }

  return (
    <Kartica naslov="Podešavanja" opis="Menja se odmah za sve studente.">
      <div className="space-y-4">
        {POLJA.map((p) => (
          <div key={p.key}>
            <label className="block text-sm font-medium text-ulum-ink mb-1">{p.label}</label>
            {p.tip === 'izbor' ? (
              <select
                className={inputCls}
                value={vrednosti[p.key] ?? ''}
                onChange={(e) => setVrednosti((v) => ({ ...v, [p.key]: e.target.value }))}
              >
                {p.opcije!.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            ) : (
              <input
                className={inputCls}
                value={vrednosti[p.key] ?? ''}
                onChange={(e) => setVrednosti((v) => ({ ...v, [p.key]: e.target.value }))}
              />
            )}
            <p className="text-xs text-ulum-ink/50 mt-1 leading-relaxed">{p.opis}</p>
          </div>
        ))}
      </div>
      <div className="mt-5">
        <Dugme onClick={sacuvaj} disabled={cuva}>{cuva ? 'Čuvam…' : 'Sačuvaj'}</Dugme>
      </div>
    </Kartica>
  );
}
