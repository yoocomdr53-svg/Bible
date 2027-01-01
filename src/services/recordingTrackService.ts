// 녹음 이어가기: 성경(창세기~유다서)과 요한계시록을 서로 다른 줄기로 나눠 "다음에 녹음할 장"을 정함.
// 요한계시록의 다음 장은 revelationService.getRevPlan 이 맡음 (1–11장 → 12–22장 → 다시 1장).
import { BIBLE_BOOKS, getReadCleared, getUserScopeKey, isReadCleared } from '../data/bibleData';
import { getUserRecordings } from './authService';
import { localDoneChapters, nextChapterFromDone } from './memberProgressService';
import { recordedAt } from './readingLogService';
import { REV_BOOK } from './revelationService';

export interface ChapterRef {
  book: string;
  chapter: number;
}

const LAST_KEY = 'superbible_last_bible_recording_v1';
const FIRST: ChapterRef = { book: '창세기', chapter: 1 };

/** 같은 줄기에서 바로 다음 장 (성경: 유다서 다음은 창세기, 계시록: 22장 다음은 1장) */
export function nextInTrack({ book, chapter }: ChapterRef): ChapterRef {
  if (book === REV_BOOK) return { book, chapter: chapter >= 22 ? 1 : chapter + 1 };
  const i = BIBLE_BOOKS.findIndex((b) => b.name === book);
  if (i < 0) return FIRST;
  if (chapter < BIBLE_BOOKS[i].chaptersCount) return { book, chapter: chapter + 1 };
  const next = BIBLE_BOOKS[i + 1];
  return next && next.name !== REV_BOOK ? { book: next.name, chapter: 1 } : FIRST;
}

/** 성경 녹음을 저장할 때 마지막 장을 기억 (보관함에서 녹음을 지워도 순서가 되돌아가지 않게) */
export function rememberBibleRecording(ref: ChapterRef, email?: string): void {
  if (ref.book === REV_BOOK) return;
  try {
    localStorage.setItem(getUserScopeKey(LAST_KEY, email), JSON.stringify({ ...ref, t: Date.now() }));
  } catch {}
}

/** 마지막으로 녹음한 성경 장. 초기화한 기록은 없는 것으로 봄 */
export function getLastBibleRecording(email?: string): ChapterRef | null {
  const cleared = getReadCleared(email);
  const list: (ChapterRef & { t: number })[] = [];
  getUserRecordings(email).forEach((r) => {
    const m = String(r.verseRef || '').match(/^([가-힣]+)\s*(\d+)(?:\s*[~–-]\s*(\d+))?\s*장/);
    if (m && m[1] !== REV_BOOK) list.push({ book: m[1], chapter: Number(m[3] || m[2]), t: recordedAt(r.id) });
  });
  try {
    const saved = JSON.parse(localStorage.getItem(getUserScopeKey(LAST_KEY, email)) || 'null');
    if (saved?.book && saved?.chapter) list.push(saved);
  } catch {}
  return list
    .filter((x) => BIBLE_BOOKS.some((b) => b.name === x.book) && !isReadCleared(cleared, `${x.book}-${x.chapter}`, x.t))
    .reduce<(ChapterRef & { t: number }) | null>((a, b) => (!a || b.t > a.t ? b : a), null);
}

/** 성경 낭독 녹음을 시작할 장: 마지막으로 녹음한 장의 다음 → 없으면 완독 진도의 다음 → 창세기 1장 */
export function getNextBibleRecording(email?: string): ChapterRef {
  const last = getLastBibleRecording(email);
  if (last) return nextInTrack(last);
  const done = new Set([...localDoneChapters(email)].filter((k) => !k.startsWith(`${REV_BOOK}-`)));
  const next = nextChapterFromDone(done);
  return !next || next.book === REV_BOOK ? FIRST : next;
}
