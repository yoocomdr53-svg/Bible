// 회원 개인별 상세 진도(장 단위 완독 여부)를 구글 시트에 올리고, 관리자가 읽어 오는 서비스.
// 저장 위치: [통독_캠페인] 시트에 회원 1명당 1행 (활성여부 = '개인진도')
//   캠페인ID = 진도_<이메일>, 캠페인명 = [개인진도] 성명, 설명 = 장별 완독 비트(v1:base64),
//   목표범위 = 이메일, 시작일 = 갱신 일시, 참여자수 = 완독 장수, 평균달성률 = 일독 진행률(%)
import { BIBLE_BOOKS, getCompletedChapters, getCompletedVerses, isChapterFullyRead } from '../data/bibleData';
import { sendPayloadToGoogleScript } from './googleSheetsSync';
import { getActiveSession } from './authService';

export const PROGRESS_SHEET = '통독_캠페인';
export const PROGRESS_KIND = '개인진도';
export const PROGRESS_SAVED_EVENT = 'superbible_progress_saved';

const TOTAL = BIBLE_BOOKS.reduce((s, b) => s + b.chaptersCount, 0);

export const progressKey = (email: string) => `진도_${String(email || '').toLowerCase().trim()}`;

/** 완독한 장 집합("창세기-1") → "v1:base64" */
export function encodeProgress(done: Set<string>): string {
  const bytes = new Uint8Array(Math.ceil(TOTAL / 8));
  let i = 0;
  for (const b of BIBLE_BOOKS) {
    for (let ch = 1; ch <= b.chaptersCount; ch++, i++) {
      if (done.has(`${b.name}-${ch}`)) bytes[i >> 3] |= 1 << (i & 7);
    }
  }
  let bin = '';
  bytes.forEach((x) => (bin += String.fromCharCode(x)));
  return 'v1:' + btoa(bin);
}

/** "v1:base64" → 완독한 장 집합 */
export function decodeProgress(code: string): Set<string> {
  const out = new Set<string>();
  const s = String(code || '');
  if (!s.startsWith('v1:')) return out;
  let bin = '';
  try {
    bin = atob(s.slice(3));
  } catch {
    return out;
  }
  let i = 0;
  for (const b of BIBLE_BOOKS) {
    for (let ch = 1; ch <= b.chaptersCount; ch++, i++) {
      const byte = bin.charCodeAt(i >> 3) || 0;
      if (byte & (1 << (i & 7))) out.add(`${b.name}-${ch}`);
    }
  }
  return out;
}

/** 이 기기에 저장된 회원의 완독 장 집합 */
export function localDoneChapters(email?: string): Set<string> {
  const chapters = getCompletedChapters(email);
  const verses = getCompletedVerses(email);
  const done = new Set<string>();
  for (const b of BIBLE_BOOKS) {
    for (let ch = 1; ch <= b.chaptersCount; ch++) {
      const k = `${b.name}-${ch}`;
      if (chapters.has(k) || isChapterFullyRead(b.name, ch, verses)) done.add(k);
    }
  }
  return done;
}

let lastSent = '';
let timer: ReturnType<typeof setTimeout> | null = null;

/** 현재 로그인한 회원의 상세 진도를 시트에 올림 (내용이 바뀌었을 때만) */
export async function uploadMyDetailedProgress(): Promise<void> {
  const user = getActiveSession();
  const email = String(user?.email || '').toLowerCase().trim();
  if (!email) return;
  const done = localDoneChapters(email);
  const code = encodeProgress(done);
  const sig = email + '|' + code;
  if (sig === lastSent) return;
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}.${pad(now.getMonth() + 1)}.${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const values = {
    캠페인명: `[개인진도] ${user?.name || email.split('@')[0]}`,
    설명: code,
    목표범위: email,
    시작일: stamp,
    참여자수: done.size,
    평균달성률: Math.round((done.size / TOTAL) * 1000) / 10,
    활성여부: PROGRESS_KIND,
  };
  const key = progressKey(email);
  const upd = await sendPayloadToGoogleScript(
    { action: 'dbUpdate', table: PROGRESS_SHEET, key, values },
    undefined,
    { enqueueOnFail: false }
  );
  let ok = upd.success;
  if (!ok && /찾지 못/.test(upd.message || '')) {
    const ins = await sendPayloadToGoogleScript(
      { action: 'dbInsert', table: PROGRESS_SHEET, values: { 캠페인ID: key, ...values } },
      undefined,
      { enqueueOnFail: false }
    );
    ok = ins.success;
  }
  if (ok) lastSent = sig;
}

/** 진도 저장 직후 몇 초 모아서 한 번만 올림 */
export function scheduleProgressUpload(delayMs = 4000): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    uploadMyDetailedProgress().catch(() => {});
  }, delayMs);
}

/** 앱 시작 시 1회 등록: 진도 저장 이벤트마다 업로드 예약 + 시작 직후 1회 업로드 */
let started = false;
export function startProgressAutoUpload(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.addEventListener(PROGRESS_SAVED_EVENT, () => scheduleProgressUpload());
  window.addEventListener('superbible_chapter_read', () => scheduleProgressUpload());
  scheduleProgressUpload(6000);
}

export interface MemberDetailedProgress {
  done: Set<string>;
  updated: string;
  source: 'sheet' | 'device';
}

/** 관리자: 회원 1명의 상세 진도를 시트에서 읽음 (없으면 이 기기 기록) */
export async function fetchMemberDetailedProgress(email: string): Promise<{ ok: boolean; data: MemberDetailedProgress | null; message?: string }> {
  const clean = String(email || '').toLowerCase().trim();
  const res = await sendPayloadToGoogleScript(
    { action: 'dbList', table: PROGRESS_SHEET, key: progressKey(clean), limit: 1 },
    undefined,
    { enqueueOnFail: false }
  );
  const row = res.success && Array.isArray(res.data?.rows) ? res.data.rows[0] : null;
  if (row && String(row['설명'] || '').startsWith('v1:')) {
    return { ok: true, data: { done: decodeProgress(row['설명']), updated: String(row['시작일'] || ''), source: 'sheet' } };
  }
  const local = clean ? localDoneChapters(clean) : new Set<string>();
  if (local.size) return { ok: true, data: { done: local, updated: '', source: 'device' } };
  return { ok: res.success, data: null, message: res.success ? undefined : res.message };
}

/** 관리자: 모든 회원의 상세 진도(이메일 → 완독 장 집합)를 시트에서 한 번에 읽음.
 *  현재 로그인한 사용자는 이 기기의 최신 기록으로 덮어씀 (방금 체크한 내용 즉시 반영) */
export async function fetchAllDetailedProgress(): Promise<{ ok: boolean; map: Map<string, Set<string>>; message?: string }> {
  const map = new Map<string, Set<string>>();
  const res = await sendPayloadToGoogleScript(
    { action: 'dbList', table: PROGRESS_SHEET, where: { 활성여부: PROGRESS_KIND }, limit: 5000 },
    undefined,
    { enqueueOnFail: false }
  );
  if (res.success && Array.isArray(res.data?.rows)) {
    res.data.rows.forEach((r: any) => {
      const email = String(r['목표범위'] || '').toLowerCase().trim();
      if (email && String(r['설명'] || '').startsWith('v1:')) map.set(email, decodeProgress(r['설명']));
    });
  }
  const me = String(getActiveSession()?.email || '').toLowerCase().trim();
  if (me) map.set(me, localDoneChapters(me));
  return { ok: res.success, map, message: res.success ? undefined : res.message };
}
