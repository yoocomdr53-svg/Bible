/**
 * 계시록 낭독관리
 *  - 구간: 자동 이어가기(1–11장 → 다음 날 12–22장 → 다시 1장) / 1–11장만 / 12–22장만 중 선택
 *  - 목표: 하루 N장 → 주간 목표 = N×7, 월간 목표 = N×(그 달 일수)
 *  - 진행률 = 기간 안에 낭독한 장 수 ÷ 기간 목표 (최대 100%)
 *  - 기록: 이 기기(사용자별) + 구글 시트 [계시록_낭독기록] (관리자 화면에서 전체 회원 현황 조회)
 */
import { clearReadRecords, getUserScopeKey, getTodayDateString } from '../data/bibleData';
import { sendPayloadToGoogleScript } from './googleSheetsSync';
import { findRosterMemberFor } from './authService';

export const REV_BOOK = '요한계시록';
export const REV_SHEET = '계시록_낭독기록';

export type RevSectionId = 'AUTO' | 'A' | 'B';
export const REV_SECTIONS: Record<RevSectionId, { id: RevSectionId; label: string; title: string; start: number; end: number }> = {
  AUTO: { id: 'AUTO', label: '1–22장', title: '자동 이어가기', start: 1, end: 22 },
  A: { id: 'A', label: '1–11장', title: '전반부', start: 1, end: 11 },
  B: { id: 'B', label: '12–22장', title: '후반부', start: 12, end: 22 },
};
export const REV_DAILY_GOAL_OPTIONS = [1, 2, 3, 11];

export type RevPeriod = 'day' | 'week' | 'month';
export const REV_PERIOD_LABEL: Record<RevPeriod, string> = { day: '오늘', week: '이번 주', month: '이번 달' };

export interface RevSettings {
  section: RevSectionId;
  dailyGoal: number;
}
export interface RevLogEntry {
  d: string; // YYYY-MM-DD (기기 시간 기준)
  ch: number;
  t: number;
  src?: 'rec' | 'check'; // rec = 낭독 녹음, check = 녹음 없이 직접 체크
}
export interface RevPeriodStats {
  period: RevPeriod;
  from: string;
  to: string;
  read: number; // 기간 안 낭독 장 수 (같은 날 같은 장은 1번)
  goal: number;
  percent: number;
  goalSoFar: number; // 오늘까지 따라왔어야 할 장 수
  chapters: number[]; // 기간 안에 낭독한 서로 다른 장
}

const SETTINGS_KEY = 'superbible_revelation_settings_v1';
const LOG_KEY = 'superbible_revelation_log_v1';
export const REV_CHANGED_EVENT = 'superbible_revelation_changed';

// ───────────── 날짜 도우미 ─────────────
export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function parseDateStr(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function periodRange(period: RevPeriod, base: Date = new Date()): { from: Date; to: Date; days: number; elapsed: number } {
  const today = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  if (period === 'day') return { from: today, to: today, days: 1, elapsed: 1 };
  if (period === 'week') {
    const dow = (today.getDay() + 6) % 7; // 월요일 시작
    const from = new Date(today);
    from.setDate(today.getDate() - dow);
    const to = new Date(from);
    to.setDate(from.getDate() + 6);
    return { from, to, days: 7, elapsed: dow + 1 };
  }
  const from = new Date(today.getFullYear(), today.getMonth(), 1);
  const to = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  return { from, to, days: to.getDate(), elapsed: today.getDate() };
}

// ───────────── 설정 ─────────────
export function getRevSettings(email?: string): RevSettings {
  try {
    const raw = localStorage.getItem(getUserScopeKey(SETTINGS_KEY, email));
    if (raw) {
      const p = JSON.parse(raw);
      return {
        // v2 표시가 없는 예전 설정(구간 고정)은 자동 이어가기로 바꿈 — 이후 직접 고른 구간은 유지
        section: p.v === 2 && (p.section === 'A' || p.section === 'B') ? p.section : 'AUTO',
        dailyGoal: 1, // 하루 목표는 1장 고정 (v2.6.8)
      };
    }
  } catch {}
  return { section: 'AUTO', dailyGoal: 1 };
}
export function saveRevSettings(s: RevSettings, email?: string): void {
  try {
    localStorage.setItem(getUserScopeKey(SETTINGS_KEY, email), JSON.stringify({ ...s, dailyGoal: 1, v: 2 }));
    window.dispatchEvent(new CustomEvent(REV_CHANGED_EVENT, { detail: { settingsOnly: true } }));
  } catch {}
}

// ───────────── 기록 ─────────────
export function getRevLog(email?: string): RevLogEntry[] {
  try {
    const raw = localStorage.getItem(getUserScopeKey(LOG_KEY, email));
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((e) => e && e.d && e.ch >= 1 && e.ch <= 22) : [];
  } catch {
    return [];
  }
}
function saveRevLog(log: RevLogEntry[], email?: string): void {
  try {
    localStorage.setItem(getUserScopeKey(LOG_KEY, email), JSON.stringify(log.slice(-3000)));
  } catch {}
}

function currentSession(): { id?: string; name?: string; email?: string } | null {
  try {
    const raw = localStorage.getItem('superbible_auth_session_v3');
    if (!raw) return null;
    const p = JSON.parse(raw);
    return p?.user || p || null;
  } catch {
    return null;
  }
}

function memberIdForEmail(email?: string): string {
  try {
    const list = JSON.parse(localStorage.getItem('superbible_admin_members_v4') || '[]');
    const e = (email || '').toLowerCase().trim();
    const m = list.find((x: any) => String(x.email || '').toLowerCase().trim() === e);
    return m?.id || '';
  } catch {
    return '';
  }
}

function currentEmail(): string {
  return (currentSession()?.email || '').toLowerCase().trim();
}

/** 장 번호로 구간 판단 (1–11장 / 12–22장) */
export function revSectionOf(chapter: number): 'A' | 'B' {
  return chapter >= REV_SECTIONS.B.start ? 'B' : 'A';
}

function sheetRow(chapter: number, d: string, when: Date) {
  const session = currentSession();
  const settings = getRevSettings();
  const loginEmail = currentEmail();
  // 회원 명부 기준으로 기록 (회원번호·이름·이메일이 명부와 같게)
  const m = findRosterMemberFor(loginEmail);
  const email = String(m?.email || loginEmail).toLowerCase().trim();
  return {
    회원번호: m?.id || memberIdForEmail(email),
    성명: m?.name || session?.name || '',
    이메일: email,
    // 실제로 낭독한 장의 구간으로 기록 (설정 구간과 달라도 정확하게)
    구간: REV_SECTIONS[revSectionOf(chapter)].label,
    장: chapter,
    낭독일자: d,
    일목표: settings.dailyGoal,
    기록일시: when.toLocaleString('ko-KR'),
  };
}

/** 구글 시트 [계시록_낭독기록] 에 여러 줄 추가 (실패하면 자동 재전송 대기열) */
function pushRowsToSheet(rows: any[]): void {
  if (!rows.length || !currentEmail()) return;
  sendPayloadToGoogleScript({ action: 'revAdd', rows }).catch(() => {});
}

/** 구글 시트에서 이 회원의 기록 삭제 (from/to/chapter 비우면 전체) */
function deleteFromSheet(opts: { from?: string; to?: string; chapter?: number; chapters?: number[] }): void {
  const email = currentEmail();
  if (!email) return;
  sendPayloadToGoogleScript({ action: 'revReset', email, ...opts }).catch(() => {});
}

/**
 * 계시록 장을 낭독했을 때 호출 (녹음 저장 시 자동). 같은 날 같은 장은 한 번만 기록한다.
 * @returns 새로 기록됐으면 true
 */
export function recordRevelationReading(chapter: number, when: Date = new Date(), src: 'rec' | 'check' = 'rec'): boolean {
  if (!(chapter >= 1 && chapter <= 22)) return false;
  const d = toDateStr(when);
  const log = getRevLog();
  if (log.some((e) => e.d === d && e.ch === chapter)) return false;
  log.push({ d, ch: chapter, t: when.getTime(), src });
  saveRevLog(log);
  window.dispatchEvent(new CustomEvent(REV_CHANGED_EVENT));
  pushRowsToSheet([sheetRow(chapter, d, when)]);
  return true;
}

/** 특정 날짜에 그 장을 읽었는지 */
export function isRevChapterRead(chapter: number, dateStr: string, email?: string): boolean {
  return getRevLog(email).some((e) => e.d === dateStr && e.ch === chapter);
}

/**
 * 녹음 없이 직접 체크 / 해제 (여러 장 한 번에 가능)
 * @param dateStr YYYY-MM-DD (오늘 또는 어제 등)
 */
export function setRevChaptersChecked(chapters: number[], dateStr: string, checked: boolean): number {
  const log = getRevLog();
  const changed: number[] = [];
  if (checked) {
    chapters.forEach((ch) => {
      if (ch < 1 || ch > 22 || log.some((e) => e.d === dateStr && e.ch === ch)) return;
      log.push({ d: dateStr, ch, t: Date.now(), src: 'check' });
      changed.push(ch);
    });
    if (changed.length) pushRowsToSheet(changed.map((ch) => sheetRow(ch, dateStr, new Date())));
  } else {
    const set = new Set(chapters);
    for (let i = log.length - 1; i >= 0; i--) {
      if (log[i].d === dateStr && set.has(log[i].ch)) {
        changed.push(log[i].ch);
        log.splice(i, 1);
      }
    }
    if (changed.length) {
      deleteFromSheet({ from: dateStr, to: dateStr, chapters: changed });
      clearReadRecords({ keys: changed.map((ch) => `${REV_BOOK}-${ch}`), from: dateStr, to: dateStr });
    }
  }
  if (changed.length) {
    saveRevLog(log);
    window.dispatchEvent(new CustomEvent(REV_CHANGED_EVENT));
  }
  return changed.length;
}

export type RevResetScope = 'day' | 'week' | 'month' | 'all';
export const REV_RESET_LABEL: Record<RevResetScope, string> = {
  day: '오늘 기록',
  week: '이번 주 기록',
  month: '이번 달 기록',
  all: '전체 기록',
};

const REV_KEYS = () => Array.from({ length: 22 }, (_, i) => `${REV_BOOK}-${i + 1}`);

/** 기록 초기화 (이 기기 + 구글 시트 + 통독 캘린더) — 지운 개수 반환 */
export function resetRevelation(scope: RevResetScope): number {
  const log = getRevLog();
  let keep: RevLogEntry[];
  if (scope === 'all') {
    keep = [];
    deleteFromSheet({});
    clearReadRecords({ keys: REV_KEYS(), calendarOnly: true });
  } else {
    const { from, to } = periodRange(scope);
    const f = toDateStr(from), t = toDateStr(to);
    keep = log.filter((e) => e.d < f || e.d > t);
    deleteFromSheet({ from: f, to: t });
    clearReadRecords({ keys: REV_KEYS(), from: f, to: t });
  }
  const removed = log.length - keep.length;
  saveRevLog(keep);
  window.dispatchEvent(new CustomEvent(REV_CHANGED_EVENT));
  window.dispatchEvent(new CustomEvent('superbible_today_read_changed')); // 통독 캘린더도 다시 그림
  return removed;
}

/** 구간을 처음 상태(자동 이어가기)로 */
export function resetRevSettings(email?: string): void {
  saveRevSettings({ section: 'AUTO', dailyGoal: 1 }, email);
}

// ───────────── 통계 ─────────────
export function computePeriodStats(
  entries: { d: string; ch: number }[],
  settings: RevSettings,
  period: RevPeriod,
  base: Date = new Date()
): RevPeriodStats {
  const sec = REV_SECTIONS[settings.section];
  const { from, to, days, elapsed } = periodRange(period, base);
  const fromS = toDateStr(from);
  const toS = toDateStr(to);
  const seen = new Set<string>();
  const chapters = new Set<number>();
  entries.forEach((e) => {
    if (e.d < fromS || e.d > toS) return;
    if (e.ch < sec.start || e.ch > sec.end) return;
    const k = `${e.d}#${e.ch}`;
    if (seen.has(k)) return;
    seen.add(k);
    chapters.add(e.ch);
  });
  const read = seen.size;
  const goal = settings.dailyGoal * days;
  return {
    period,
    from: fromS,
    to: toS,
    read,
    goal,
    percent: goal ? Math.min(100, Math.round((read / goal) * 100)) : 0,
    goalSoFar: settings.dailyGoal * elapsed,
    chapters: Array.from(chapters).sort((a, b) => a - b),
  };
}

export function getMyRevStats(email?: string) {
  const settings = getRevSettings(email);
  const log = getRevLog(email);
  return {
    settings,
    day: computePeriodStats(log, settings, 'day'),
    week: computePeriodStats(log, settings, 'week'),
    month: computePeriodStats(log, settings, 'month'),
    streak: currentStreak(log, settings.section),
  };
}

export interface RevReading {
  d: string;
  ch: number;
  t?: number;
}
export interface RevPlan {
  start: number; // 이번에 시작할 장
  end: number; // 이번 분량의 마지막 장 (11 또는 22)
  lastDate: string; // 마지막으로 낭독한 날 (없으면 '')
  lastChapters: number[]; // 그날 낭독한 장
}

/** 시트의 기록일시("2026. 12. 30. 오후 2:40:05" 또는 ISO) → 시각(ms), 알 수 없으면 0 */
export function parseSheetTime(v: unknown): number {
  const s = String(v || '');
  const m = s.match(/^(\d{4})\D+(\d{1,2})\D+(\d{1,2})\D*?(오전|오후)\s*(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (m) {
    const h = (Number(m[5]) % 12) + (m[4] === '오후' ? 12 : 0);
    return new Date(+m[1], +m[2] - 1, +m[3], h, +m[6], +(m[7] || 0)).getTime();
  }
  return Date.parse(s) || 0;
}

/**
 * 이어서 낭독할 분량: 마지막으로 낭독한 장의 다음 장부터 (1–11장을 마쳤으면 12–22장, 22장까지 마쳤으면 다시 1장)
 * @param entries 이 기기 기록 + 구글 시트 기록 (순서 무관)
 */
export function getRevPlan(entries: RevReading[], section: RevSectionId = 'AUTO'): RevPlan {
  const { start: lo, end: hi } = REV_SECTIONS[section];
  const inRange = entries.filter((e) => e.ch >= lo && e.ch <= hi);
  const lastDate = inRange.reduce((max, e) => (e.d > max ? e.d : max), '');
  const lastDay = inRange.filter((e) => e.d === lastDate).sort((a, b) => (a.t || 0) - (b.t || 0) || a.ch - b.ch);
  const read = new Set(lastDay.map((e) => e.ch));
  let start = lo;
  if (lastDay.length && read.size < hi - lo + 1) {
    start = lastDay[lastDay.length - 1].ch;
    // 다음 장으로 넘어가되, 그날 이미 낭독한 장은 건너뜀
    do {
      start = start >= hi ? lo : start + 1;
    } while (read.has(start));
  }
  return {
    start,
    end: REV_SECTIONS[revSectionOf(start)].end,
    lastDate,
    lastChapters: Array.from(read).sort((a, b) => a - b),
  };
}

/** 오늘(또는 어제)부터 거꾸로 이어진 낭독 연속일 */
function currentStreak(log: RevLogEntry[], section: RevSectionId): number {
  const sec = REV_SECTIONS[section];
  const days = new Set(log.filter((e) => e.ch >= sec.start && e.ch <= sec.end).map((e) => e.d));
  const cur = new Date();
  if (!days.has(toDateStr(cur))) cur.setDate(cur.getDate() - 1);
  let n = 0;
  while (days.has(toDateStr(cur))) {
    n++;
    cur.setDate(cur.getDate() - 1);
  }
  return n;
}

// ───────────── 관리자: 시트 기록으로 회원별 현황 ─────────────
export interface RevMemberRow {
  email: string;
  name: string;
  memberId: string;
  settings: RevSettings;
  day: RevPeriodStats;
  week: RevPeriodStats;
  month: RevPeriodStats;
  lastDate: string;
  daily: RevDailySummary;
}

export async function fetchRevelationAdminRows(): Promise<{ success: boolean; rows: RevMemberRow[]; message?: string }> {
  const res = await sendPayloadToGoogleScript(
    { action: 'dbList', table: REV_SHEET, limit: 20000 },
    undefined,
    { enqueueOnFail: false }
  );
  if (!res.success || !Array.isArray(res.data?.rows)) {
    return { success: false, rows: [], message: res.message };
  }
  const byEmail = new Map<string, { name: string; memberId: string; entries: { d: string; ch: number; t: number; sec: string; goal: number }[] }>();
  res.data.rows.forEach((r: any) => {
    const rawEmail = String(r['이메일'] || '').toLowerCase().trim();
    // 예전 기록(아이디@superbible.kr 등)도 회원 명부의 회원에게 묶음
    const rm = findRosterMemberFor(rawEmail);
    const email = String(rm?.email || rawEmail).toLowerCase().trim();
    const ch = Number(r['장']);
    const d = String(r['낭독일자'] || '').slice(0, 10).replace(/\./g, '-');
    if (!email || !(ch >= 1 && ch <= 22) || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    const g = byEmail.get(email) || { name: rm?.name || r['성명'] || '', memberId: rm?.id || r['회원번호'] || '', entries: [] };
    g.name = rm?.name || r['성명'] || g.name;
    g.memberId = rm?.id || r['회원번호'] || g.memberId;
    g.entries.push({ d, ch, t: parseDateStr(d).getTime(), sec: String(r['구간'] || ''), goal: Number(r['일목표']) || 1 });
    byEmail.set(email, g);
  });
  const rows: RevMemberRow[] = [];
  byEmail.forEach((g, email) => {
    const latest = g.entries[g.entries.length - 1]; // 시트에 쌓인 순서상 마지막 = 가장 최근 설정
    const settings: RevSettings = {
      section: latest.sec.startsWith('12') ? 'B' : 'A',
      dailyGoal: latest.goal,
    };
    rows.push({
      email,
      name: g.name,
      memberId: g.memberId,
      settings,
      // 달성률은 1–22장 전체로 계산 (1–11장·12–22장을 번갈아 낭독해도 모두 반영)
      day: computePeriodStats(g.entries, { ...settings, section: 'AUTO' }, 'day'),
      week: computePeriodStats(g.entries, { ...settings, section: 'AUTO' }, 'week'),
      month: computePeriodStats(g.entries, { ...settings, section: 'AUTO' }, 'month'),
      lastDate: g.entries.map((e) => e.d).sort().pop() || '',
      daily: summarizeRevByDate(g.entries),
    });
  });
  rows.sort((a, b) => b.month.percent - a.month.percent || a.name.localeCompare(b.name));
  return { success: true, rows };
}

// ───────────── 날짜별 낭독 기록 · 전체(1–22장) 낭독 횟수 ─────────────
export interface RevDayRow {
  date: string; // YYYY-MM-DD
  chapters: number[]; // 그날 낭독한 서로 다른 장
  completed: number; // 그날 1–22장 전체 낭독을 마친 횟수 (보통 0 또는 1)
  roundNo: number; // 그날 끝난 회차 번호 (예: 3회째), 없으면 0
  progressAfter: number; // 그날까지 진행 중인 회차에서 읽은 장 수 (0–22)
}
export interface RevDailySummary {
  days: RevDayRow[]; // 날짜 오름차순(오래된 날 → 최근)
  total: number; // 1–22장 전체 낭독 횟수
  current: number; // 지금 진행 중인 회차에서 읽은 장 수
  currentChapters: number[]; // 지금 회차에서 읽은 장
  activeDays: number;
}

/** 장 번호 목록 → "1–11, 15장" 처럼 묶어서 표시 */
export function formatChapterRanges(chs: number[]): string {
  const a = Array.from(new Set(chs)).sort((x, y) => x - y);
  const out: string[] = [];
  for (let i = 0; i < a.length; i++) {
    let j = i;
    while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
    out.push(j > i ? `${a[i]}–${a[j]}` : `${a[i]}`);
    i = j;
  }
  return out.length ? `${out.join(', ')}장` : '';
}

/**
 * 1–22장 전체 낭독 횟수: 날짜 순서대로 읽은 장을 모아 22장이 모두 채워지면 1회 (하루에 다 읽든 여러 날에 나눠 읽든)
 * 같은 날 같은 장은 한 번만 셈
 */
export function summarizeRevByDate(entries: { d: string; ch: number }[]): RevDailySummary {
  const byDate = new Map<string, Set<number>>();
  entries.forEach((e) => {
    if (!e || !/^\d{4}-\d{2}-\d{2}$/.test(e.d) || !(e.ch >= 1 && e.ch <= 22)) return;
    const set = byDate.get(e.d) || new Set<number>();
    set.add(e.ch);
    byDate.set(e.d, set);
  });
  let total = 0;
  let cycle = new Set<number>();
  const days: RevDayRow[] = Array.from(byDate.keys())
    .sort()
    .map((date) => {
      const chs = Array.from(byDate.get(date)!).sort((x, y) => x - y);
      let completed = 0;
      chs.forEach((ch) => {
        cycle.add(ch);
        if (cycle.size >= 22) {
          total++;
          completed++;
          cycle = new Set<number>();
        }
      });
      return { date, chapters: chs, completed, roundNo: completed ? total : 0, progressAfter: cycle.size };
    });
  return {
    days,
    total,
    current: cycle.size,
    currentChapters: Array.from(cycle).sort((x, y) => x - y),
    activeDays: days.length,
  };
}

/** 이 회원의 구글 시트 기록 (다른 기기에서 낭독한 것 포함) */
export async function fetchMyRevSheetEntries(email?: string): Promise<RevReading[] | null> {
  const login = (email || currentEmail()).toLowerCase().trim();
  if (!login) return null;
  const canon = String(findRosterMemberFor(login)?.email || login).toLowerCase().trim();
  const res = await sendPayloadToGoogleScript(
    { action: 'dbList', table: REV_SHEET, limit: 20000 },
    undefined,
    { enqueueOnFail: false }
  );
  if (!res.success || !Array.isArray(res.data?.rows)) return null;
  return res.data.rows
    .filter((r: any) => {
      const em = String(r['이메일'] || '').toLowerCase().trim();
      return em === canon || em === login || String(findRosterMemberFor(em)?.email || '').toLowerCase() === canon;
    })
    .map((r: any) => ({
      d: String(r['낭독일자'] || '').slice(0, 10).replace(/\./g, '-'),
      ch: Number(r['장']),
      t: parseSheetTime(r['기록일시']),
    }))
    .filter((x: RevReading) => /^\d{4}-\d{2}-\d{2}$/.test(x.d) && x.ch >= 1 && x.ch <= 22);
}

export { getTodayDateString };
