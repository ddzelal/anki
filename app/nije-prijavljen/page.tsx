const MOODLE = process.env.NEXT_PUBLIC_MOODLE_URL ?? 'https://learn.ulum.rs';

export const metadata = {
  title: 'Nisi prijavljen — Ulum arapske kartice',
};

/**
 * Stranica na koju pada svako ko otvori app direktno preko URL-a.
 * Ranije je takav posetilac tiho upadao u zajednički `dev-local` nalog i video
 * tuđi napredak — sada dobija jasnu poruku i put nazad u Moodle.
 */
export default function NijePrijavljen() {
  return (
    <main className="min-h-dvh bg-ulum-paper text-ulum-ink flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-sm p-8 text-center">
        <div className="mx-auto mb-5 grid place-items-center w-14 h-14 rounded-2xl bg-ulum-blue text-white text-2xl font-bold">
          ع
        </div>

        <h1 className="text-xl font-bold text-ulum-blue mb-2">Nisi prijavljen</h1>

        <p className="text-sm text-ulum-ink/70 leading-relaxed mb-6">
          Karticama se pristupa isključivo kroz Moodle — tako aplikacija zna ko si i
          čuva tvoj napredak. Otvori kurs na Ulum akademiji i klikni na aktivnost
          <span className="font-medium text-ulum-ink"> &bdquo;Arapske kartice&ldquo;</span>.
        </p>

        <a
          href={MOODLE}
          className="block w-full py-3 rounded-xl bg-ulum-blue text-white font-semibold hover:bg-ulum-blue-dark transition-colors"
        >
          Idi na Ulum akademiju
        </a>

        <p className="mt-5 text-xs text-ulum-ink/50">
          Ako si već ušao kroz Moodle a vidiš ovu poruku, dozvoli kolačiće za ovaj sajt
          pa pokušaj ponovo.
        </p>
      </div>
    </main>
  );
}
