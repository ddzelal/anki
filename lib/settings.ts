import { pool } from './db';

/**
 * Podešavanja aplikacije žive u tabeli `anki_settings` (key | value) i menjaju se
 * kroz admin panel. Ranije su bila u `Settings` tabu Google Sheet-a — Sheet više
 * nije izvor istine ni za šta u runtime-u.
 */

export const DEFAULTS: Record<string, string> = {
  // koliko NOVIH reči dnevno po studentu (ponavljanja su neograničena)
  new_per_day: '10',
  // FSRS: ciljana verovatnoća da se reč zapamti kad dođe na red (0.85–0.90 za jezike)
  request_retention: '0.90',
  // FSRS: najduži interval u danima. Default iz ts-fsrs je 36500 (100 godina) —
  // zbog toga su reči nestajale studentima na mesece.
  maximum_interval: '90',
  // 'open'  = svi vide sve nearhivirane reči (bezbedan režim)
  // 'groups'= vidi se samo ono što je otvoreno za grupu studenta
  access_mode: 'open',
  // "Vežbaj još": koliko dana unapred sme da se povuče kad je red za danas prazan
  review_ahead_days: '3',
};

export type Settings = Record<string, string>;

const TTL_MS = 60 * 1000;
let cache: { value: Settings; at: number } | null = null;

/** Sva podešavanja (default-i pregaženi onim što piše u bazi). Keširano 60s. */
export async function getSettings(fresh = false): Promise<Settings> {
  if (!fresh && cache && Date.now() - cache.at < TTL_MS) return cache.value;

  const value: Settings = { ...DEFAULTS };
  const { rows } = await pool.query(`select key, value from public.anki_settings`);
  for (const r of rows) {
    const k = String(r.key);
    const v = r.value == null ? '' : String(r.value);
    if (v !== '') value[k] = v;
  }

  cache = { value, at: Date.now() };
  return value;
}

/** Poništi keš — zove se posle svake admin izmene podešavanja. */
export function invalidateSettings() {
  cache = null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await pool.query(
    `insert into public.anki_settings (key, value, updated_at)
     values ($1, $2, now())
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [key, value],
  );
  invalidateSettings();
}

function numeric(settings: Settings, key: string, min: number, max: number): number {
  const raw = settings[key] ?? DEFAULTS[key];
  const n = Number(raw);
  if (!Number.isFinite(n)) return Number(DEFAULTS[key]);
  return Math.min(max, Math.max(min, n));
}

/** Dnevni limit NOVIH reči po studentu. */
export function newPerDay(settings: Settings): number {
  return Math.round(numeric(settings, 'new_per_day', 0, 500));
}

/** FSRS ciljana retencija. ts-fsrs dozvoljava 0.70–0.99. */
export function requestRetention(settings: Settings): number {
  return numeric(settings, 'request_retention', 0.7, 0.99);
}

/** FSRS najduži interval u danima. */
export function maximumInterval(settings: Settings): number {
  return Math.round(numeric(settings, 'maximum_interval', 1, 36500));
}

/** Koliko dana unapred sme "Vežbaj još". */
export function reviewAheadDays(settings: Settings): number {
  return Math.round(numeric(settings, 'review_ahead_days', 0, 60));
}

/** Da li se uopšte filtrira po grupama. */
export function accessMode(settings: Settings): 'open' | 'groups' {
  return settings.access_mode === 'groups' ? 'groups' : 'open';
}
