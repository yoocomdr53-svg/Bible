// 날짜별로 읽은 장 모으기 (통독 캘린더·통계 공용)
// 낭독 녹음 + 완독 체크 + 계시록 낭독 기록을 날짜별로 합침. 같은 날 같은 장은 한 번만 셈.
import { BIBLE_BOOKS, getTodayDateString, getReadCleared, getTodayReadChapters, getUserScopeKey, isReadCleared, READ_LOG_KEY } from '../data/bibleData';
import { getRevLog, REV_BOOK, toDateStr } from './revelationService';

export type ReadingByDate = Map<string, Set<string>>; // 'YYYY-MM-DD' → '책-장'

/** "마태복음 2~3장" → ['마태복음-2', '마태복음-3'] */
function chaptersOf(verseRef: string): string[] {
  const m = String(verseRef || '').match(/^([가-힣]+)\s*(\d+)(?:\s*[~–-]\s*(\d+))?\s*(?:장|편|:)/);
  if (!m) return [];
  const a = Number(m[2]);
  const b = Math.min(Number(m[3] || a), 150);
  return Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => `${m[1]}-${a + i}`);
}

/** 녹음 번호(rec-<시각>)에서 녹음한 시각 */
export const recordedAt = (id?: string): number => Number(String(id || '').replace(/^rec-/, '')) || 0;

export function getReadingByDate(
  recordings: { id?: string; verseRef?: string; title?: string; date?: string }[],
  email?: string
): ReadingByDate {
  const map: ReadingByDate = new Map();
  const cleared = getReadCleared(email);
  const add = (d: string, key: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    if (!map.has(d)) map.set(d, new Set());
    map.get(d)!.add(key);
  };
  recordings.forEach((r) => {
    const d = String(r.date || '').slice(0, 10).replace(/\./g, '-');
    const at = recordedAt(r.id);
    chaptersOf(r.verseRef || r.title || '').forEach((k) => !isReadCleared(cleared, k, at, d) && add(d, k));
  });
  try {
    const log = JSON.parse(localStorage.getItem(getUserScopeKey(READ_LOG_KEY, email)) || '{}');
    Object.entries(log).forEach(([d, keys]) => Array.isArray(keys) && keys.forEach((k) => add(d, String(k))));
  } catch {}
  getTodayReadChapters().forEach((k) => add(getTodayDateString(), k));
  getRevLog(email).forEach((e) => {
    const k = `${REV_BOOK}-${e.ch}`;
    if (!isReadCleared(cleared, k, e.t || 0, e.d)) add(e.d, k);
  });
  return map;
}

/** 앱에 들어온 날 (읽은 기록은 없을 수 있음) */
export function getVisitedDays(monthTag: string, email?: string): number[] {
  try {
    const arr = JSON.parse(localStorage.getItem(`${getUserScopeKey('superbible_attendance_days_v6', email)}_${monthTag}`) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

/** 이번 달에 실제로 읽은 날 수 */
export function countReadDaysThisMonth(map: ReadingByDate, today = new Date()): number {
  const tag = toDateStr(today).slice(0, 7);
  return [...map.keys()].filter((d) => d.startsWith(tag)).length;
}

/** 이어서 읽은 날 수. 오늘 아직 안 읽었으면 어제까지로 셈 */
export function getReadingStreak(map: ReadingByDate, today = new Date()): number {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!map.get(toDateStr(d))?.size) d.setDate(d.getDate() - 1);
  let n = 0;
  while (map.get(toDateStr(d))?.size) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

/** 읽은 장을 책별로 묶어 성경 순서로 정렬 */
export function groupByBook(keys: Iterable<string>): { book: string; chapters: number[] }[] {
  const books = new Map<string, number[]>();
  for (const k of keys) {
    const i = k.lastIndexOf('-');
    const book = k.slice(0, i);
    books.set(book, [...(books.get(book) || []), Number(k.slice(i + 1))]);
  }
  const order = (b: string) => BIBLE_BOOKS.findIndex((x) => x.name === b);
  return [...books.entries()]
    .map(([book, chapters]) => ({ book, chapters: chapters.sort((a, b) => a - b) }))
    .sort((a, b) => order(a.book) - order(b.book));
}
