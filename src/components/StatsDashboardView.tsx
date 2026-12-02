import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarCheck,
  Crown,
  Download,
  Flame,
  Mic,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  Users,
  UserX,
} from 'lucide-react';
import { BIBLE_BOOKS, getUserScopeKey } from '../data/bibleData';
import { User } from '../types';
import { getOrSyncAdminMembers, getUserRecordings } from '../services/authService';
import { pullMembersFromGoogleSheet } from '../services/googleSheetsSync';
import { fetchAllDetailedProgress, localDoneChapters, nextChapterFromDone } from '../services/memberProgressService';

const TOTAL = 1189;
const OT_TOTAL = 929;
const NT_TOTAL = 260;
const DEPTS = ['다이나믹팀', '경영팀', '지벳팀', '중고등부', '초등부'];

// 성경 구분 (BIBLE_BOOKS 순서 기준 인덱스)
const GROUPS: { name: string; from: number; to: number }[] = [
  { name: '모세오경', from: 0, to: 4 },
  { name: '역사서', from: 5, to: 16 },
  { name: '시가서', from: 17, to: 21 },
  { name: '대선지서', from: 22, to: 26 },
  { name: '소선지서', from: 27, to: 38 },
  { name: '복음서', from: 39, to: 42 },
  { name: '사도행전', from: 43, to: 43 },
  { name: '바울서신', from: 44, to: 56 },
  { name: '일반서신', from: 57, to: 64 },
  { name: '요한계시록', from: 65, to: 65 },
];

type Tab = 'me' | 'all' | 'admin';

interface Row {
  id: string;
  name: string;
  email: string;
  dept: string;
  done: number;
  pct: number;
  last: string;
  daysAgo: number | null;
  recordings: number;
  next: string;
}

const pctText = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 0);

/** '2026.11.29 10:47', '방금 낭독', '오늘' 등 → 경과 일수 (모르면 null) */
function daysSince(s: string): number | null {
  const t = String(s || '');
  if (/방금|오늘|지금/.test(t)) return 0;
  const m = t.match(/(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})/);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((today.getTime() - d.getTime()) / 86400000));
}

function countIn(done: Set<string>, from: number, to: number) {
  let n = 0;
  let total = 0;
  for (let i = from; i <= to; i++) {
    const b = BIBLE_BOOKS[i];
    total += b.chaptersCount;
    for (let ch = 1; ch <= b.chaptersCount; ch++) if (done.has(`${b.name}-${ch}`)) n++;
  }
  return { n, total };
}

/* ───────────── 공통 UI 조각 ───────────── */

function Tile({
  icon,
  label,
  value,
  unit,
  sub,
  tone = 'blue',
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  unit?: string;
  sub?: React.ReactNode;
  tone?: 'blue' | 'violet' | 'emerald' | 'amber' | 'rose';
}) {
  const tones: Record<string, string> = {
    blue: 'bg-blue-50 text-blue-600',
    violet: 'bg-violet-50 text-violet-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    rose: 'bg-rose-50 text-rose-600',
  };
  return (
    <div className="bg-white rounded-2xl border border-slate-200/70 shadow-soft p-3.5 sm:p-4 min-w-0">
      <div className="flex items-center gap-2 min-w-0">
        <span className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 ${tones[tone]}`}>{icon}</span>
        <span className="text-[12.5px] font-bold text-slate-500 truncate">{label}</span>
      </div>
      <div className="mt-2.5 flex items-baseline gap-1 min-w-0">
        <span className="text-[26px] leading-none font-extrabold tracking-tight text-slate-900 tabular-nums">{value}</span>
        {unit && <span className="text-sm font-bold text-slate-400 whitespace-nowrap">{unit}</span>}
      </div>
      {sub && <div className="mt-1.5 text-[12px] text-slate-500 font-medium truncate">{sub}</div>}
    </div>
  );
}

function Card({ title, right, children }: { title: React.ReactNode; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="bg-white rounded-2xl border border-slate-200/70 shadow-soft p-4 sm:p-5 min-w-0">
      <div className="flex items-center justify-between gap-2 mb-3.5">
        <h3 className="text-[15px] font-extrabold text-slate-900 tracking-tight truncate">{title}</h3>
        {right && <div className="flex-shrink-0">{right}</div>}
      </div>
      {children}
    </section>
  );
}

/** 가로 막대 1줄: 라벨 | 막대 | 값 (한 줄 정렬, 값은 오른쪽 고정폭) */
type HBarProps = { label: string; value: number; max: number; right: string; title?: string };
const HBar: React.FC<HBarProps> = ({ label, value, max, right, title }) => {
  const w = max > 0 ? Math.max(value > 0 ? 2 : 0, (value / max) * 100) : 0;
  return (
    <div className="grid grid-cols-[76px_1fr_auto] sm:grid-cols-[92px_1fr_auto] items-center gap-2.5 group" title={title || `${label}: ${right}`}>
      <span className="text-[13px] font-bold text-slate-700 truncate">{label}</span>
      <span className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
        <span
          className="block h-full rounded-full bg-[#2f6fed] group-hover:bg-[#1d4fd8] transition-all duration-500"
          style={{ width: `${w}%` }}
        />
      </span>
      <span className="text-[12.5px] font-bold text-slate-600 tabular-nums whitespace-nowrap min-w-[64px] text-right">{right}</span>
    </div>
  );
};

/* ───────────── 본 화면 ───────────── */

export function StatsDashboardView({ user }: { user: User }) {
  const isAdmin = user.role === 'admin';
  const me = String(user.email || '').toLowerCase().trim();
  const [tab, setTab] = useState<Tab>('me');
  const [members, setMembers] = useState(() => getOrSyncAdminMembers() || []);
  const [progress, setProgress] = useState<Map<string, Set<string>> | null>(null);
  const [updated, setUpdated] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(false);
  const [myDone, setMyDone] = useState<Set<string>>(() => localDoneChapters(me));
  const [sortKey, setSortKey] = useState<'done' | 'name' | 'dept' | 'last'>('done');

  const load = async () => {
    setLoading(true);
    try {
      const [p, m] = await Promise.all([fetchAllDetailedProgress(), pullMembersFromGoogleSheet().catch(() => null)]);
      if (p.ok) {
        setProgress(p.map);
        setUpdated(p.updated);
      }
      if (m && Array.isArray((m as any).members) && (m as any).members.length) setMembers((m as any).members);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const refreshMine = () => setMyDone(localDoneChapters(me));
    window.addEventListener('superbible_verse_read_changed', refreshMine);
    window.addEventListener('superbible_progress_synced', load);
    return () => {
      window.removeEventListener('superbible_verse_read_changed', refreshMine);
      window.removeEventListener('superbible_progress_synced', load);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* 회원별 행 (상세 진도표 기록 기준) */
  const rows: Row[] = useMemo(() => {
    return (members || [])
      .filter((m: any) => m && m.email)
      .map((m: any) => {
        const email = String(m.email).toLowerCase().trim();
        const set = email === me ? myDone : progress?.get(email);
        const done = set ? set.size : 0;
        const upd = updated.get(email) || '';
        const last = upd && upd > String(m.lastActive || '') ? upd : String(m.lastActive || '');
        const nx = set ? nextChapterFromDone(set) : null;
        return {
          id: String(m.id || email),
          name: String(m.name || email.split('@')[0]),
          email,
          dept: String(m.department || '미지정').trim(),
          done,
          pct: pctText(done, TOTAL),
          last,
          daysAgo: daysSince(last),
          recordings: Number(m.recordingsCount || 0),
          next: nx ? `${nx.book} ${nx.chapter}장` : '창세기 1장',
        };
      });
  }, [members, progress, updated, myDone, me]);

  /* ── 내 통계 ── */
  const my = useMemo(() => {
    const ot = countIn(myDone, 0, 38);
    const nt = countIn(myDone, 39, 65);
    const groups = GROUPS.map((g) => ({ ...g, ...countIn(myDone, g.from, g.to) }));
    const booksDone = BIBLE_BOOKS.filter((b) => {
      for (let ch = 1; ch <= b.chaptersCount; ch++) if (!myDone.has(`${b.name}-${ch}`)) return false;
      return true;
    }).length;
    const nx = nextChapterFromDone(myDone);
    const sorted = [...rows].sort((a, b) => b.done - a.done);
    const rank = sorted.findIndex((r) => r.email === me) + 1;
    let attendance = 0;
    try {
      const d = new Date();
      const tag = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const raw = localStorage.getItem(`${getUserScopeKey('superbible_attendance_days_v6', me)}_${tag}`);
      const arr = raw ? JSON.parse(raw) : [];
      attendance = Array.isArray(arr) ? arr.length : 0;
    } catch {}
    const recs = (() => {
      try {
        return getUserRecordings(me).length;
      } catch {
        return 0;
      }
    })();
    return { ot, nt, groups, booksDone, nx, rank, total: sorted.length, attendance, recs };
  }, [myDone, rows, me]);

  /* ── 전체 회원 통계 ── */
  const all = useMemo(() => {
    const n = rows.length;
    const active = rows.filter((r) => r.done > 0);
    const sum = rows.reduce((s, r) => s + r.done, 0);
    const avg = n ? sum / n : 0;
    const depts = Array.from(new Set([...DEPTS, ...rows.map((r) => r.dept)])).map((d) => {
      const list = rows.filter((r) => r.dept.replace(/\s/g, '') === d.replace(/\s/g, ''));
      const tot = list.reduce((s, r) => s + r.done, 0);
      return {
        dept: d,
        members: list.length,
        joined: list.filter((r) => r.done > 0).length,
        total: tot,
        avgPct: list.length ? pctText(tot / list.length, TOTAL) : 0,
      };
    }).filter((d) => d.members > 0 || DEPTS.includes(d.dept));
    const buckets = [
      { label: '시작 전', test: (p: number) => p === 0 },
      { label: '1~10%', test: (p: number) => p > 0 && p <= 10 },
      { label: '10~25%', test: (p: number) => p > 10 && p <= 25 },
      { label: '25~50%', test: (p: number) => p > 25 && p <= 50 },
      { label: '50~75%', test: (p: number) => p > 50 && p <= 75 },
      { label: '75~99%', test: (p: number) => p > 75 && p < 100 },
      { label: '1독 완료', test: (p: number) => p >= 100 },
    ].map((b) => ({ label: b.label, count: rows.filter((r) => b.test(r.pct)).length }));
    // 책별: 그 책을 끝까지 읽은 회원 수
    const bookFinish = BIBLE_BOOKS.map((b) => {
      let c = 0;
      rows.forEach((r) => {
        const set = r.email === me ? myDone : progress?.get(r.email);
        if (!set) return;
        for (let ch = 1; ch <= b.chaptersCount; ch++) if (!set.has(`${b.name}-${ch}`)) return;
        c++;
      });
      return { book: b.name, count: c };
    })
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
    const top = [...rows].sort((a, b) => b.done - a.done).filter((r) => r.done > 0).slice(0, 5);
    return { n, active: active.length, sum, avg, depts, buckets, bookFinish, top };
  }, [rows, progress, myDone, me]);

  /* ── 관리자 통계 ── */
  const adm = useMemo(() => {
    const today = rows.filter((r) => r.daysAgo === 0).length;
    const week = rows.filter((r) => r.daysAgo !== null && r.daysAgo <= 7).length;
    const idle = rows
      .filter((r) => r.daysAgo === null || r.daysAgo >= 3)
      .sort((a, b) => (b.daysAgo ?? 999) - (a.daysAgo ?? 999));
    const recs = rows.reduce((s, r) => s + r.recordings, 0);
    const sorted = [...rows].sort((a, b) => {
      if (sortKey === 'name') return a.name.localeCompare(b.name, 'ko');
      if (sortKey === 'dept') return a.dept.localeCompare(b.dept, 'ko') || b.done - a.done;
      if (sortKey === 'last') return (a.daysAgo ?? 999) - (b.daysAgo ?? 999);
      return b.done - a.done;
    });
    return { today, week, idle, recs, sorted };
  }, [rows, sortKey]);

  const exportCsv = () => {
    const head = ['이름', '부서', '이메일', '완독 장수', '진행률(%)', '다음 읽을 장', '마지막 활동', '낭독 녹음'];
    const lines = adm.sorted.map((r) =>
      [r.name, r.dept, r.email, r.done, r.pct, r.next, r.last, r.recordings].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')
    );
    const blob = new Blob(['﻿' + [head.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const d = new Date();
    a.download = `회원통계_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const tabs: { key: Tab; label: string }[] = [
    { key: 'me', label: '내 통계' },
    { key: 'all', label: '전체 회원' },
    ...(isAdmin ? [{ key: 'admin' as Tab, label: '관리자' }] : []),
  ];
  const myPct = pctText(myDone.size, TOTAL);

  return (
    <main className="flex-1 overflow-y-auto smooth-scroll no-scrollbar pb-28">
      <div className="px-4 sm:px-6 pt-4 pb-2 space-y-4">
        {/* 제목 + 새로고침 */}
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[12px] font-bold text-blue-600 tracking-wide">STATISTICS</p>
            <h1 className="text-[22px] sm:text-[26px] font-extrabold tracking-tight text-slate-900 leading-tight">통계</h1>
          </div>
          <button
            type="button"
            onClick={load}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-[13px] font-bold text-slate-600 hover:text-slate-900 shadow-soft cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {loading ? '불러오는 중' : '새로고침'}
          </button>
        </div>

        {/* 세그먼트 탭 */}
        <div className="grid gap-1 p-1 rounded-2xl bg-slate-200/60" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`py-2 rounded-xl text-[14px] font-extrabold whitespace-nowrap transition cursor-pointer ${
                tab === t.key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.key === 'admin' && <ShieldCheck className="inline w-4 h-4 mr-1 -mt-0.5 text-amber-500" />}
              {t.label}
            </button>
          ))}
        </div>

        {/* ───────── 내 통계 ───────── */}
        {tab === 'me' && (
          <div className="space-y-4">
            {/* 히어로 진행률 */}
            <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#1d4fd8] via-[#2f6fed] to-[#6d5cf6] text-white p-5 sm:p-6 shadow-[0_10px_30px_rgba(47,111,237,0.35)]">
              <div className="absolute -right-10 -top-10 w-44 h-44 rounded-full bg-white/10" />
              <div className="absolute right-10 -bottom-16 w-40 h-40 rounded-full bg-white/10" />
              <div className="relative flex items-center gap-5">
                <div
                  className="w-[92px] h-[92px] rounded-full flex-shrink-0 grid place-items-center"
                  style={{ background: `conic-gradient(#fff ${myPct * 3.6}deg, rgba(255,255,255,0.22) 0deg)` }}
                  title={`성경 1독 진행률 ${myPct}%`}
                >
                  <div className="w-[74px] h-[74px] rounded-full bg-[#2a5fe0] grid place-items-center">
                    <span className="text-[20px] font-extrabold tabular-nums">{myPct}%</span>
                  </div>
                </div>
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-white/80">{user.name}님의 성경 1독 진행</p>
                  <p className="mt-1 text-[28px] leading-none font-extrabold tabular-nums">
                    {myDone.size.toLocaleString()}
                    <span className="text-[15px] font-bold text-white/70"> / 1,189장</span>
                  </p>
                  <p className="mt-2 text-[13px] font-semibold text-white/85 truncate">
                    다음 읽을 장 · {my.nx ? `${my.nx.book} ${my.nx.chapter}장` : '창세기 1장'}
                  </p>
                </div>
              </div>
            </section>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Tile icon={<BookOpen className="w-4 h-4" />} label="구약" value={my.ot.n} unit={`/ ${OT_TOTAL}장`} sub={`${pctText(my.ot.n, OT_TOTAL)}% 완독`} />
              <Tile icon={<BookOpen className="w-4 h-4" />} label="신약" value={my.nt.n} unit={`/ ${NT_TOTAL}장`} sub={`${pctText(my.nt.n, NT_TOTAL)}% 완독`} tone="violet" />
              <Tile icon={<CalendarCheck className="w-4 h-4" />} label="이번 달 통독일" value={my.attendance} unit="일" sub={`연속 ${user.consecutiveDays || 0}일`} tone="emerald" />
              <Tile
                icon={<Crown className="w-4 h-4" />}
                label="회원 중 순위"
                value={my.rank > 0 ? my.rank : '-'}
                unit={my.rank > 0 ? `/ ${my.total}명` : ''}
                sub={`완독한 책 ${my.booksDone}권 · 녹음 ${my.recs}건`}
                tone="amber"
              />
            </div>

            <Card title="구분별 진행률" right={<span className="text-[12px] font-bold text-slate-400">완독 장 / 전체 장</span>}>
              <div className="space-y-2.5">
                {my.groups.map((g) => (
                  <HBar key={g.name} label={g.name} value={g.n} max={g.total} right={`${g.n}/${g.total} · ${Math.round((g.n / g.total) * 100)}%`} />
                ))}
              </div>
            </Card>
          </div>
        )}

        {/* ───────── 전체 회원 통계 ───────── */}
        {tab === 'all' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Tile icon={<Users className="w-4 h-4" />} label="전체 회원" value={all.n} unit="명" sub={`참여 ${all.active}명 · ${all.n ? Math.round((all.active / all.n) * 100) : 0}%`} />
              <Tile icon={<BookOpen className="w-4 h-4" />} label="누적 완독" value={all.sum.toLocaleString()} unit="장" sub="전체 회원 합계" tone="violet" />
              <Tile icon={<TrendingUp className="w-4 h-4" />} label="평균 진행률" value={pctText(all.avg, TOTAL)} unit="%" sub={`1인 평균 ${Math.round(all.avg)}장`} tone="emerald" />
              <Tile
                icon={<Flame className="w-4 h-4" />}
                label="1독 완료"
                value={all.buckets[all.buckets.length - 1].count}
                unit="명"
                sub="1,189장 모두 완독"
                tone="amber"
              />
            </div>

            <div className="grid lg:grid-cols-2 gap-4">
              <Card title="부서별 평균 진행률" right={<span className="text-[12px] font-bold text-slate-400">구성원 1인 평균</span>}>
                <div className="space-y-2.5">
                  {all.depts.map((d) => (
                    <HBar
                      key={d.dept}
                      label={d.dept}
                      value={d.avgPct}
                      max={Math.max(1, ...all.depts.map((x) => x.avgPct))}
                      right={`${d.avgPct}% · ${d.joined}/${d.members}명`}
                      title={`${d.dept}: 구성원 ${d.members}명, 참여 ${d.joined}명, 합계 ${d.total}장`}
                    />
                  ))}
                </div>
              </Card>

              <Card title="진행률 분포" right={<span className="text-[12px] font-bold text-slate-400">회원 수</span>}>
                <div className="flex items-end gap-2 h-[150px] pt-2" role="img" aria-label="진행률 구간별 회원 수">
                  {all.buckets.map((b) => {
                    const max = Math.max(1, ...all.buckets.map((x) => x.count));
                    return (
                      <div key={b.label} className="flex-1 h-full flex flex-col items-center justify-end gap-1 min-w-0 group" title={`${b.label}: ${b.count}명`}>
                        <span className="text-[12px] font-bold text-slate-600 tabular-nums">{b.count}</span>
                        <span
                          className="w-full max-w-[34px] rounded-t-[6px] bg-[#2f6fed] group-hover:bg-[#1d4fd8] transition-all duration-500"
                          style={{ height: `${Math.max(b.count ? 6 : 2, (b.count / max) * 100)}%`, opacity: b.count ? 1 : 0.25 }}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="flex gap-2 mt-1.5 border-t border-slate-100 pt-1.5">
                  {all.buckets.map((b) => (
                    <span key={b.label} className="flex-1 text-center text-[10.5px] font-semibold text-slate-500 leading-tight min-w-0">
                      {b.label}
                    </span>
                  ))}
                </div>
              </Card>

              <Card title="완독 상위 회원" right={<Crown className="w-4 h-4 text-amber-500" />}>
                {all.top.length === 0 ? (
                  <p className="text-sm text-slate-400 py-4 text-center">아직 완독 기록이 없습니다.</p>
                ) : (
                  <ol className="space-y-2">
                    {all.top.map((r, i) => (
                      <li key={r.id} className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-full grid place-items-center text-[13px] font-extrabold flex-shrink-0 ${
                            i === 0 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {i + 1}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[14px] font-bold text-slate-900 truncate">
                            {r.name}
                            {r.email === me && <span className="ml-1 text-[11px] text-blue-600 font-extrabold">나</span>}
                          </span>
                          <span className="block text-[12px] text-slate-500 truncate">{r.dept}</span>
                        </span>
                        <span className="text-[13px] font-extrabold text-slate-800 tabular-nums whitespace-nowrap">
                          {r.done}장 <span className="text-slate-400 font-bold">· {r.pct}%</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </Card>

              <Card title="가장 많이 완독한 책" right={<span className="text-[12px] font-bold text-slate-400">완독한 회원 수</span>}>
                {all.bookFinish.length === 0 ? (
                  <p className="text-sm text-slate-400 py-4 text-center">아직 끝까지 읽은 책이 없습니다.</p>
                ) : (
                  <div className="space-y-2.5">
                    {all.bookFinish.map((b) => (
                      <HBar key={b.book} label={b.book} value={b.count} max={Math.max(1, all.n)} right={`${b.count}명`} />
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </div>
        )}

        {/* ───────── 관리자 통계 ───────── */}
        {tab === 'admin' && isAdmin && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Tile icon={<Flame className="w-4 h-4" />} label="오늘 활동" value={adm.today} unit="명" sub={`최근 7일 ${adm.week}명`} tone="emerald" />
              <Tile icon={<UserX className="w-4 h-4" />} label="3일 이상 미활동" value={adm.idle.length} unit="명" sub="격려가 필요한 회원" tone="rose" />
              <Tile icon={<Mic className="w-4 h-4" />} label="낭독 녹음" value={adm.recs} unit="건" sub="전체 회원 합계" tone="violet" />
              <Tile icon={<BarChart3 className="w-4 h-4" />} label="참여율" value={all.n ? Math.round((all.active / all.n) * 100) : 0} unit="%" sub={`${all.active} / ${all.n}명 참여`} />
            </div>

            <div className="grid lg:grid-cols-[1fr_1.4fr] gap-4">
              <Card title="3일 이상 미활동 회원" right={<span className="text-[12px] font-bold text-slate-400">오래된 순</span>}>
                {adm.idle.length === 0 ? (
                  <p className="text-sm text-slate-400 py-4 text-center">모든 회원이 최근 3일 안에 활동했습니다. 👏</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {adm.idle.slice(0, 12).map((r) => (
                      <li key={r.id} className="flex items-center gap-3 py-2 min-w-0">
                        <span className="min-w-0 flex-1">
                          <span className="block text-[14px] font-bold text-slate-900 truncate">{r.name}</span>
                          <span className="block text-[12px] text-slate-500 truncate">
                            {r.dept} · {r.done}장
                          </span>
                        </span>
                        <span className="px-2 py-1 rounded-lg bg-rose-50 text-rose-600 text-[12px] font-extrabold whitespace-nowrap">
                          {r.daysAgo === null ? '기록 없음' : `${r.daysAgo}일 전`}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card title="부서별 현황">
                <div className="overflow-x-auto -mx-1">
                  <table className="w-full text-[13px] min-w-[420px]">
                    <thead>
                      <tr className="text-slate-500 text-[12px]">
                        <th className="text-left font-bold py-2 px-1">부서</th>
                        <th className="text-right font-bold py-2 px-1">구성원</th>
                        <th className="text-right font-bold py-2 px-1">참여</th>
                        <th className="text-right font-bold py-2 px-1">합계</th>
                        <th className="text-right font-bold py-2 px-1">평균</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {all.depts.map((d) => (
                        <tr key={d.dept}>
                          <td className="py-2 px-1 font-bold text-slate-800 whitespace-nowrap">{d.dept}</td>
                          <td className="py-2 px-1 text-right tabular-nums">{d.members}명</td>
                          <td className="py-2 px-1 text-right tabular-nums">{d.joined}명</td>
                          <td className="py-2 px-1 text-right tabular-nums">{d.total.toLocaleString()}장</td>
                          <td className="py-2 px-1 text-right tabular-nums font-extrabold text-slate-900">{d.avgPct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>

            <Card
              title={`회원별 진도 (${adm.sorted.length}명)`}
              right={
                <button
                  type="button"
                  onClick={exportCsv}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[12.5px] font-bold cursor-pointer hover:bg-slate-700 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" /> 엑셀(CSV)
                </button>
              }
            >
              <div className="flex gap-1.5 mb-3 flex-wrap">
                {(
                  [
                    ['done', '완독순'],
                    ['last', '최근 활동순'],
                    ['dept', '부서순'],
                    ['name', '이름순'],
                  ] as const
                ).map(([k, l]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSortKey(k)}
                    className={`px-3 py-1.5 rounded-full text-[12.5px] font-bold whitespace-nowrap cursor-pointer border ${
                      sortKey === k ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
              <div className="overflow-x-auto -mx-1">
                <table className="w-full text-[13px] min-w-[560px]">
                  <thead>
                    <tr className="text-slate-500 text-[12px]">
                      <th className="text-left font-bold py-2 px-1">이름</th>
                      <th className="text-left font-bold py-2 px-1">부서</th>
                      <th className="text-left font-bold py-2 px-1 w-[34%]">진행률</th>
                      <th className="text-left font-bold py-2 px-1">다음 읽을 장</th>
                      <th className="text-right font-bold py-2 px-1">마지막 활동</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {adm.sorted.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="py-2 px-1 font-bold text-slate-900 whitespace-nowrap">{r.name}</td>
                        <td className="py-2 px-1 text-slate-600 whitespace-nowrap">{r.dept}</td>
                        <td className="py-2 px-1">
                          <div className="flex items-center gap-2" title={`${r.done}/1,189장`}>
                            <span className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden min-w-[60px]">
                              <span className="block h-full rounded-full bg-[#2f6fed]" style={{ width: `${Math.max(r.done ? 2 : 0, r.pct)}%` }} />
                            </span>
                            <span className="tabular-nums font-bold text-slate-700 whitespace-nowrap w-[86px] text-right">
                              {r.done}장 · {r.pct}%
                            </span>
                          </div>
                        </td>
                        <td className="py-2 px-1 text-slate-600 whitespace-nowrap">{r.next}</td>
                        <td className="py-2 px-1 text-right whitespace-nowrap">
                          <span
                            className={`text-[12px] font-bold ${
                              r.daysAgo === null || r.daysAgo >= 3 ? 'text-rose-600' : r.daysAgo === 0 ? 'text-emerald-600' : 'text-slate-500'
                            }`}
                          >
                            {r.daysAgo === null ? '기록 없음' : r.daysAgo === 0 ? '오늘' : `${r.daysAgo}일 전`}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        <p className="text-center text-[11.5px] text-slate-400 pt-1">
          상세 진도표(장별 완독 기록)와 구글 시트 기준 · 새로고침으로 최신화
        </p>
      </div>
    </main>
  );
}
