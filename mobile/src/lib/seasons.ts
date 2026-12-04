/**
 * The giving seasons, with estimated dates (the moon decides — people are
 * always told to check with their mosque, and can change the date):
 *   ramadan10   the last ten nights of Ramadan (Laylatul Qadr among them)
 *   dhulhijja   the first ten days of Dhul Hijjah
 *   qurbaan     Eid al-Adha, when the qurbani is offered
 * Estimates for 1448 AH, from the astronomical calendar.
 */
import { tr } from './i18n';

export type SeasonKey = 'ramadan10' | 'dhulhijja';
export type Season = { key: SeasonKey; start: string; nights: number; title: string; sub: string; emoji: string };

export const SEASONS = (): Season[] => [
  { key: 'ramadan10', start: '2027-02-27', nights: 10, emoji: '🌙', title: tr('10-ka habeen ee dambe ee Ramadaan', 'The last ten nights of Ramadan'),
    sub: tr('Laylatul Qadr waxay ku jirtaa — deeqdaadu habeen kasta way gaartaa.', 'Laylatul Qadr is among them — your gift arrives every night.') },
  { key: 'dhulhijja', start: '2027-05-08', nights: 10, emoji: '🕋', title: tr('10-ka maalmood ee Dul Xijja', 'The first ten days of Dhul Hijjah'),
    sub: tr('Maalmaha ugu fadliga badan sannadka — wax yar maalin kasta.', 'The best days of the year — a little every day.') },
];

/** Eid al-Adha 1448 (estimate). */
export const EID_ADHA = '2027-05-17';

const day = 864e5;
const at = (ymd: string) => new Date(`${ymd}T00:00:00`).getTime();
export const daysUntil = (ymd: string, now = Date.now()) => Math.ceil((at(ymd) - now) / day);

/** The season worth mentioning now: starting within `ahead` days, or under way. */
export function seasonNow(ahead = 40, now = Date.now()): Season | null {
  for (const s of SEASONS()) {
    const d = daysUntil(s.start, now);
    if (d <= ahead && d > -s.nights) return s;
  }
  return null;
}

/** Qurbani is worth mentioning from 50 days before Eid until the day itself. */
export const qurbaniSoon = (now = Date.now()) => { const d = daysUntil(EID_ADHA, now); return d <= 50 && d >= 0; };
