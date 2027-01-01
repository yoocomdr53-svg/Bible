// 회원 개인별 상세 진도(장 단위 완독 여부)를 구글 시트에 올리고, 관리자가 읽어 오는 서비스.
// 저장 위치: [통독_캠페인] 시트에 회원 1명당 1행 (활성여부 = '개인진도')
//   캠페인ID = 진도_<이메일>, 캠페인명 = [개인진도] 성명, 설명 = 장별 완독 비트(v1:base64),
//   목표범위 = 이메일, 시작일 = 갱신 일시, 참여자수 = 완독 장수, 평균달성률 = 일독 진행률(%)
import {
  BIBLE_BOOKS,
  getCompletedChapters,
  getCompletedVerses,
  isChapterFullyRead,
  saveCompletedChapters,
  saveCompletedVerses,
} from '../data/bibleData';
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

export const PROGRESS_SYNCED_EVENT = 'superbible_progress_synced';
const BASE_KEY = 'superbible_progress_sync_base_v1';
let syncing = false;
let again = false;
let timer: ReturnType<typeof setTimeout> | null = null;

/** 시트 기록을 이 기기 진도에 반영 (완독 장 집합을 그대로 적용) */
function applyDoneToLocal(email: string, result: Set<string>, current: Set<string>): void {
  const chapters = getCompletedChapters(email);
  const verses = getCompletedVerses(email);
  // 완독 해제된 장: 장 표시와 절 기록을 지움
  current.forEach((k) => {
    if (!result.has(k)) {
      chapters.delete(k);
      const prefix = k + '-';
      Array.from(verses).forEach((v) => {
        if (v.startsWith(prefix)) verses.delete(v);
      });
    }
  });
  result.forEach((k) => chapters.add(k));
  saveCompletedVerses(verses, email);
  saveCompletedChapters(chapters, email);
  window.dispatchEvent(new CustomEvent('superbible_verse_read_changed', { detail: { isSync: true } }));
}

/**
 * 현재 로그인한 회원의 상세 진도를 시트와 동기화 (여러 기기 사용 대비 3방향 병합)
 *  - 기준(base) = 이 기기가 마지막으로 시트와 맞춘 상태
 *  - 장마다: 이 기기에서 바뀌었으면 이 기기 값, 아니면 시트 값 → 체크 해제·초기화도 보존
 */
export async function syncMyDetailedProgress(): Promise<void> {
  if (syncing) {
    again = true;
    return;
  }
  const user = getActiveSession();
  const email = String(user?.email || '').toLowerCase().trim();
  if (!email) return;
  syncing = true;
  try {
    const key = progressKey(email);
    const res = await sendPayloadToGoogleScript(
      { action: 'dbList', table: PROGRESS_SHEET, key, limit: 1 },
      undefined,
      { enqueueOnFail: false }
    );
    if (!res.success) return; // 통신 실패 시 덮어쓰지 않음
    const row = Array.isArray(res.data?.rows) ? res.data.rows[0] : null;
    const sheetCode = row && String(row['설명'] || '').startsWith('v1:') ? String(row['설명']) : '';
    let baseCode = '';
    try {
      baseCode = localStorage.getItem(`${BASE_KEY}_${email}`) || '';
    } catch {}
    const base = decodeProgress(baseCode);
    // 시트에 내 줄이 없거나 내용이 비었으면 '모두 해제'가 아니라 '바뀐 것 없음'으로 봄 (진도가 통째로 지워지는 것 방지)
    const sheet = sheetCode ? decodeProgress(sheetCode) : base;
    const local = localDoneChapters(email);

    const merged = new Set<string>();
    for (const b of BIBLE_BOOKS) {
      for (let ch = 1; ch <= b.chaptersCount; ch++) {
        const k = `${b.name}-${ch}`;
        const l = local.has(k);
        const take = l !== base.has(k) ? l : sheet.has(k);
        if (take) merged.add(k);
      }
    }
    const mergedCode = encodeProgress(merged);
    const localCode = encodeProgress(local);

    if (mergedCode !== localCode) applyDoneToLocal(email, merged, local);

    if (!row || mergedCode !== sheetCode) {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const stamp = `${now.getFullYear()}.${pad(now.getMonth() + 1)}.${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
      const values = {
        캠페인명: `[개인진도] ${user?.name || email.split('@')[0]}`,
        설명: mergedCode,
        목표범위: email,
        시작일: stamp,
        참여자수: merged.size,
        평균달성률: Math.round((merged.size / TOTAL) * 1000) / 10,
        활성여부: PROGRESS_KIND,
      };
      const w = row
        ? await sendPayloadToGoogleScript({ action: 'dbUpdate', table: PROGRESS_SHEET, key, values }, undefined, { enqueueOnFail: false })
        : await sendPayloadToGoogleScript(
            { action: 'dbInsert', table: PROGRESS_SHEET, values: { 캠페인ID: key, ...values } },
            undefined,
            { enqueueOnFail: false }
          );
      if (!w.success) return;
    }
    try {
      localStorage.setItem(`${BASE_KEY}_${email}`, mergedCode);
    } catch {}
    window.dispatchEvent(new CustomEvent(PROGRESS_SYNCED_EVENT));
  } finally {
    syncing = false;
    if (again) {
      again = false;
      scheduleProgressUpload(1500);
    }
  }
}

/** 이전 이름 호환 */
export const uploadMyDetailedProgress = syncMyDetailedProgress;

/** 진도 저장 직후 몇 초 모아서 한 번만 올림 */
export function scheduleProgressUpload(delayMs = 4000): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    syncMyDetailedProgress().catch(() => {});
  }, delayMs);
}

/** 앱 시작 시 1회 등록: 진도 저장 이벤트마다 업로드 예약 + 시작 직후 1회 업로드 */
let started = false;
export function startProgressAutoUpload(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.addEventListener(PROGRESS_SAVED_EVENT, () => scheduleProgressUpload());
  window.addEventListener('superbible_chapter_read', () => scheduleProgressUpload());
  // 다른 기기에서 체크한 진도 받아오기: 앱으로 돌아올 때 + 화면이 켜져 있는 동안 30초마다
  const onVisible = () => {
    if (document.visibilityState === 'visible') scheduleProgressUpload(300);
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', onVisible);
  setInterval(() => {
    if (document.visibilityState === 'visible' && !timer) syncMyDetailedProgress().catch(() => {});
  }, 30000);
  scheduleProgressUpload(2500);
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
 *  (각 회원 기기가 동기화한 최신 기록) */
export async function fetchAllDetailedProgress(): Promise<{
  ok: boolean;
  map: Map<string, Set<string>>;
  updated: Map<string, string>;
  message?: string;
}> {
  const map = new Map<string, Set<string>>();
  const updated = new Map<string, string>();
  const res = await sendPayloadToGoogleScript(
    { action: 'dbList', table: PROGRESS_SHEET, where: { 활성여부: PROGRESS_KIND }, limit: 5000 },
    undefined,
    { enqueueOnFail: false }
  );
  if (res.success && Array.isArray(res.data?.rows)) {
    res.data.rows.forEach((r: any) => {
      const email = String(r['목표범위'] || '').toLowerCase().trim();
      if (email && String(r['설명'] || '').startsWith('v1:')) {
        map.set(email, decodeProgress(r['설명']));
        updated.set(email, String(r['시작일'] || ''));
      }
    });
  }
  return { ok: res.success, map, updated, message: res.success ? undefined : res.message };
}

/** 관리자: 회원 1명의 상세 진도(완독 장 집합)를 통째로 저장.
 *  - 본인이면 이 기기 진도에 바로 반영 후 동기화
 *  - 다른 회원이면 시트에 기록 → 그 회원 기기가 다음 동기화 때 받아감 */
export async function saveMemberDetailedProgress(email: string, name: string, done: Set<string>): Promise<{ ok: boolean; message?: string }> {
  const clean = String(email || '').toLowerCase().trim();
  if (!clean) return { ok: false, message: '이메일이 없는 회원입니다.' };
  const me = String(getActiveSession()?.email || '').toLowerCase().trim();
  if (clean === me) {
    applyDoneToLocal(clean, done, localDoneChapters(clean));
    scheduleProgressUpload(800);
    return { ok: true };
  }
  const key = progressKey(clean);
  const code = encodeProgress(done);
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const values = {
    캠페인명: `[개인진도] ${name || clean.split('@')[0]}`,
    설명: code,
    목표범위: clean,
    시작일: `${now.getFullYear()}.${pad(now.getMonth() + 1)}.${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`,
    참여자수: done.size,
    평균달성률: Math.round((done.size / TOTAL) * 1000) / 10,
    활성여부: PROGRESS_KIND,
  };
  const upd = await sendPayloadToGoogleScript({ action: 'dbUpdate', table: PROGRESS_SHEET, key, values }, undefined, { enqueueOnFail: false });
  if (upd.success) return { ok: true };
  if (/찾지 못/.test(upd.message || '')) {
    const ins = await sendPayloadToGoogleScript(
      { action: 'dbInsert', table: PROGRESS_SHEET, values: { 캠페인ID: key, ...values } },
      undefined,
      { enqueueOnFail: false }
    );
    return { ok: ins.success, message: ins.message };
  }
  return { ok: false, message: upd.message };
}

/** 완독 기록 기준 "지금 읽을 차례": 마지막으로 완독한 장 다음의 미완독 장 (없으면 null) */
export function nextChapterFromDone(done: Set<string>): { book: string; chapter: number } | null {
  const order: { book: string; chapter: number }[] = [];
  for (const b of BIBLE_BOOKS) for (let ch = 1; ch <= b.chaptersCount; ch++) order.push({ book: b.name, chapter: ch });
  let last = -1;
  order.forEach((o, i) => {
    if (done.has(`${o.book}-${o.chapter}`)) last = i;
  });
  if (last < 0) return null;
  for (let i = last + 1; i < order.length; i++) if (!done.has(`${order[i].book}-${order[i].chapter}`)) return order[i];
  for (let i = 0; i < order.length; i++) if (!done.has(`${order[i].book}-${order[i].chapter}`)) return order[i];
  return order[order.length - 1];
}
