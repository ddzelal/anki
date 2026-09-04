import { withAdmin, telo } from '@/lib/api';
import { getSettings, setSetting, DEFAULTS } from '@/lib/settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAdmin(async () => ({
  podesavanja: await getSettings(true),
  podrazumevano: DEFAULTS,
}));

export const POST = withAdmin(async (_user, req) => {
  const body = await telo<Record<string, string>>(req);
  const dozvoljeni = new Set(Object.keys(DEFAULTS));

  for (const [key, value] of Object.entries(body)) {
    if (!dozvoljeni.has(key)) throw new Error(`Nepoznato podešavanje: ${key}`);
    await setSetting(key, String(value));
  }
  return { ok: true, podesavanja: await getSettings(true) };
});
