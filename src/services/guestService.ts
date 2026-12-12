// 손님(guest) 체험 — 로그인 없이 10일 동안 사용
import { User } from '../types';

export const GUEST_ID = 'guest';
export const GUEST_EMAIL = 'guest@superbible.kr';
export const GUEST_TRIAL_DAYS = 10;
const TRIAL_KEY = 'superbible_guest_trial_start_v1';
const DAY = 24 * 60 * 60 * 1000;

export const GUEST_USER: User = {
  id: GUEST_ID,
  name: '손님',
  email: GUEST_EMAIL,
  avatarText: '손님',
  role: 'guest',
  provider: 'standard',
  schoolName: '',
  department: '',
  consecutiveDays: 0,
  ntProgress: 0,
  todayVersesRead: 0,
  recordingsCount: 0,
};

export function isGuestUser(u?: Partial<User> | null): boolean {
  if (!u) return false;
  return u.id === GUEST_ID || u.role === 'guest' || String(u.email || '').toLowerCase() === GUEST_EMAIL;
}

/** 현재 저장된 세션이 손님인지 (다른 서비스에서 가볍게 확인용) */
export function isGuestSessionStored(): boolean {
  try {
    const raw = localStorage.getItem('superbible_auth_session_v3');
    if (!raw) return false;
    const d = JSON.parse(raw);
    return isGuestUser(d?.user);
  } catch {
    return false;
  }
}

/** 체험 시작일을 기록 (처음 한 번만) */
export function startGuestTrial(): number {
  try {
    const cur = Number(localStorage.getItem(TRIAL_KEY) || 0);
    if (cur > 0) return cur;
    const now = Date.now();
    localStorage.setItem(TRIAL_KEY, String(now));
    return now;
  } catch {
    return Date.now();
  }
}

export interface GuestTrialInfo {
  started: boolean;
  startAt: number;
  endAt: number;
  daysLeft: number; // 오늘 포함 남은 날 (만료 시 0)
  expired: boolean;
}

export function getGuestTrialInfo(): GuestTrialInfo {
  let startAt = 0;
  try {
    startAt = Number(localStorage.getItem(TRIAL_KEY) || 0);
  } catch {}
  if (!startAt) {
    return { started: false, startAt: 0, endAt: 0, daysLeft: GUEST_TRIAL_DAYS, expired: false };
  }
  const endAt = startAt + GUEST_TRIAL_DAYS * DAY;
  const now = Date.now();
  const expired = now >= endAt;
  const daysLeft = expired ? 0 : Math.max(1, Math.ceil((endAt - now) / DAY));
  return { started: true, startAt, endAt, daysLeft, expired };
}

export function formatTrialEnd(info: GuestTrialInfo): string {
  if (!info.endAt) return '';
  const d = new Date(info.endAt);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}
