import React, { useEffect, useState } from 'react';
import { X, Mic, ChevronRight, Flame, CheckSquare, Square, RotateCcw, ChevronDown } from 'lucide-react';
import {
  REV_SECTIONS,
  REV_PERIOD_LABEL,
  REV_CHANGED_EVENT,
  RevPeriodStats,
  RevDailySummary,
  RevSectionId,
  getMyRevStats,
  saveRevSettings,
  getRevPlan,
  RevReading,
  formatChapterRanges,
  getRevLog,
  setRevChaptersChecked,
  resetRevelation,
  resetRevSettings,
  toDateStr,
  RevResetScope,
  REV_RESET_LABEL,
  summarizeRevByDate,
  fetchMyRevSheetEntries,
} from '../services/revelationService';
import { RevelationDailyList } from './RevelationDailyList';

interface Props {
  userEmail?: string;
  /** 해당 장을 낭독(녹음) 화면으로 연다 */
  onReadChapter: (chapter: number) => void;
  /** 다음에 낭독할 장이 정해질 때마다 알림 (떠 있는 마이크 버튼용) */
  onNextChapter?: (chapter: number) => void;
  /** true = 상세 내용(구간·장별 현황·읽음 체크·초기화)을 팝업 대신 카드 밑에 펼쳐서 표시 */
  inline?: boolean;
}

/** 불릿 차트: 막대 = 읽은 양, 흰 세로선 = 목표, 밝은 바탕 = 오늘까지 읽었어야 할 양 */
const GOAL_AT = 84; // 목표선 위치(%). 오른쪽 여백은 목표를 넘겨 읽은 만큼 막대가 나아갈 자리

const BulletRow: React.FC<{ label: string; read: number; goal: number; pace?: number; note?: string; showGoal?: boolean }> = ({
  label,
  read,
  goal,
  pace = 0,
  note,
  showGoal,
}) => {
  const ratio = goal ? read / goal : 0;
  const percent = Math.floor(ratio * 100);
  const width = Math.min(100, ratio * GOAL_AT);
  const inside = width >= 18;
  return (
    <div role="img" aria-label={`${label} ${goal}장 목표 중 ${read}장, ${percent}%${note ? `, ${note}` : ''}`}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[15px] font-bold text-white">{label}</span>
        <span className="text-[13px] font-semibold text-[#b9c0dc] tabular-nums">
          {read}장 / {goal}장
        </span>
      </div>
      <div className="relative mt-2 h-10 rounded-md bg-[#222848] overflow-hidden">
        {pace > 0 && <span className="absolute inset-y-0 left-0 bg-[#39426f]" style={{ width: `${Math.min(1, pace / goal) * GOAL_AT}%` }} />}
        <span
          className="absolute left-0 top-1/2 -translate-y-1/2 h-[18px] rounded-r-[4px] bg-[#4ac8f0] flex items-center justify-end transition-[width] duration-300 motion-reduce:transition-none"
          style={{ width: `${width}%` }}
        >
          {/* 목표를 넘기면 숫자를 목표선 왼쪽에 둬 겹치지 않게 함 */}
          {inside && <span className="pr-2 text-[13px] font-extrabold text-[#0d1530] tabular-nums" style={width > GOAL_AT ? { marginRight: `${((width - GOAL_AT) / width) * 100}%` } : undefined}>{percent.toLocaleString()}%</span>}
        </span>
        {!inside && (
          <span className="absolute top-1/2 -translate-y-1/2 text-[13px] font-bold text-white tabular-nums" style={{ left: `calc(${width}% + 8px)` }}>
            {percent}%
          </span>
        )}
        <span className="absolute inset-y-0 w-1 bg-white" style={{ left: `${GOAL_AT}%` }} />
        {showGoal && width <= GOAL_AT + 1 && (
          <span className="absolute top-1/2 -translate-y-1/2 pl-2.5 text-xs font-bold text-white" style={{ left: `${GOAL_AT}%` }}>
            목표
          </span>
        )}
      </div>
      {note && <p className="mt-1.5 text-xs font-medium text-[#b9c0dc]">{note}</p>}
    </div>
  );
};

const PeriodBullets: React.FC<{ stats: { day: RevPeriodStats; week: RevPeriodStats; month: RevPeriodStats }; daily: RevDailySummary }> = ({ stats, daily }) => {
  // 누적 합계: 아래 날짜별 기록과 같은 자료(다른 기기 포함). 같은 날 같은 장은 한 번만 셈
  const totalChapters = daily.days.reduce((n, d) => n + d.chapters.length, 0);
  const note = (s: RevPeriodStats) => {
    const gap = s.goalSoFar - s.read;
    return gap > 0 ? `오늘까지 ${s.goalSoFar}장 · ${gap}장 남음` : `오늘까지 ${s.goalSoFar}장 · 잘 따라가고 있습니다`;
  };
  return (
    <div className="rounded-2xl bg-[#14182f] p-4 sm:p-5 space-y-4">
      <BulletRow label={REV_PERIOD_LABEL.day} read={stats.day.read} goal={stats.day.goal} showGoal />
      <BulletRow label={REV_PERIOD_LABEL.week} read={stats.week.read} goal={stats.week.goal} pace={stats.week.goalSoFar} showGoal={stats.day.read > stats.day.goal} note={note(stats.week)} />
      <BulletRow label={REV_PERIOD_LABEL.month} read={stats.month.read} goal={stats.month.goal} pace={stats.month.goalSoFar} note={note(stats.month)} />
      <div className="pt-4 border-t border-[#333b63]">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[15px] font-bold text-white">누적 합계</p>
            <p className="mt-1 text-xs font-medium text-[#b9c0dc] tabular-nums">
              {daily.activeDays ? `${daily.days[0].date.replace(/-/g, '.')}부터 ${daily.activeDays}일 낭독` : '낭독하면 여기에 쌓입니다'}
            </p>
          </div>
          <p className="text-[32px] leading-none font-extrabold text-[#f6d27a] tabular-nums">
            {totalChapters.toLocaleString()}
            <span className="ml-0.5 text-base font-bold">장</span>
          </p>
        </div>
        <div className="mt-4">
          <BulletRow
            label={`${daily.total + 1}회째 읽는 중`}
            read={daily.current}
            goal={22}
            note={daily.total ? `1–22장 전체를 ${daily.total}회 완독했습니다` : '1–22장을 모두 읽으면 1회 완독입니다'}
          />
        </div>
      </div>
    </div>
  );
};

export const RevelationReadingCard: React.FC<Props> = ({ userEmail, onReadChapter, onNextChapter, inline = false }) => {
  const [stats, setStats] = useState(() => getMyRevStats(userEmail));
  const [open, setOpen] = useState(false);
  const [checkDay, setCheckDay] = useState<'today' | 'yesterday'>('today');
  const [showReset, setShowReset] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // 날짜별 낭독 기록: 이 기기 기록 + 구글 시트 기록(다른 기기 포함)
  const [sheetEntries, setSheetEntries] = useState<RevReading[]>([]);
  const [sheetChecked, setSheetChecked] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetchMyRevSheetEntries(userEmail).then((r) => {
        if (alive && r) setSheetEntries(r);
      }).catch(() => {}).finally(() => {
        if (alive) setSheetChecked(true);
      });
    load();
    const t = setInterval(load, 60000);
    // 체크·해제·초기화 직후: 시트 반영을 기다렸다가 다시 불러옴 (그 사이엔 이 기기 기록만 표시)
    let t2: ReturnType<typeof setTimeout> | null = null;
    const onChange = (e: Event) => {
      if ((e as CustomEvent).detail?.settingsOnly) return; // 구간만 바꾼 경우 기록은 그대로
      setSheetEntries([]);
      if (t2) clearTimeout(t2);
      t2 = setTimeout(load, 4000);
    };
    window.addEventListener(REV_CHANGED_EVENT, onChange);
    return () => {
      alive = false;
      clearInterval(t);
      if (t2) clearTimeout(t2);
      window.removeEventListener(REV_CHANGED_EVENT, onChange);
    };
  }, [userEmail]);
  const allEntries: RevReading[] = [...getRevLog(userEmail), ...sheetEntries];
  const daily = summarizeRevByDate(allEntries);

  useEffect(() => {
    const refresh = () => setStats(getMyRevStats(userEmail));
    refresh();
    window.addEventListener(REV_CHANGED_EVENT, refresh);
    window.addEventListener('superbible_today_read_changed', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener(REV_CHANGED_EVENT, refresh);
      window.removeEventListener('superbible_today_read_changed', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [userEmail]);

  const sec = REV_SECTIONS[stats.settings.section];
  const plan = getRevPlan(allEntries, stats.settings.section);
  const next = plan.start;
  useEffect(() => {
    onNextChapter?.(next);
  }, [next]); // eslint-disable-line react-hooks/exhaustive-deps
  const planLabel = plan.start === plan.end ? `${plan.start}장` : `${plan.start}–${plan.end}장`;
  const planHint = (() => {
    if (!plan.lastDate) return sheetChecked ? '아직 기록이 없어 처음부터 시작합니다' : '낭독 기록을 확인하고 있습니다…';
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    const [, m, d] = plan.lastDate.split('-').map(Number);
    const isToday = plan.lastDate === toDateStr(today);
    const when = isToday ? '오늘' : plan.lastDate === toDateStr(yesterday) ? '어제' : `${m}월 ${d}일`;
    return `${when} ${formatChapterRanges(plan.lastChapters)} 완료 · ${isToday ? '다음은' : '오늘은'} ${next}장부터`;
  })();

  const setSection = (id: RevSectionId) => saveRevSettings({ ...stats.settings, section: id }, userEmail);

  // 녹음 없이 읽음 체크
  const checkDate = (() => {
    const d = new Date();
    if (checkDay === 'yesterday') d.setDate(d.getDate() - 1);
    return toDateStr(d);
  })();
  const readSet = new Set(getRevLog(userEmail).filter((e) => e.d === checkDate).map((e) => e.ch));
  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 2500);
  };
  const setGroup = (start: number, end: number, checked: boolean) => {
    const chs = Array.from({ length: end - start + 1 }, (_, i) => start + i);
    const n = setRevChaptersChecked(chs, checkDate, checked);
    flash(n ? `${start}–${end}장을 ${checked ? '읽음으로 체크' : '체크 해제'}했습니다.` : '바뀐 내용이 없습니다.');
  };
  const doReset = (scope: RevResetScope) => {
    if (!window.confirm(`계시록 ${REV_RESET_LABEL[scope]}을 지울까요?\n(이 기기와 관리자 화면 기록이 함께 지워지며 되돌릴 수 없습니다)`)) return;
    const n = resetRevelation(scope);
    flash(`${REV_RESET_LABEL[scope]} ${n}건을 지웠습니다.`);
  };
  const doResetSettings = () => {
    if (!window.confirm('낭독 구간을 자동 이어가기로 되돌릴까요? (기록은 그대로 둡니다)')) return;
    resetRevSettings(userEmail);
    flash('설정을 처음 상태로 되돌렸습니다.');
  };

  const detailBody = (
    <>
            {/* 구간 선택 */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-600">낭독 구간</p>
              <div className="grid grid-cols-3 gap-2">
                {(['AUTO', 'A', 'B'] as RevSectionId[]).map((id) => {
                  const s = REV_SECTIONS[id];
                  const on = stats.settings.section === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSection(id)}
                      className={`rounded-2xl border-2 py-3 text-center transition ${
                        on ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      <div className="text-sm font-black">{s.label}</div>
                      <div className="text-[11px]">{id === 'AUTO' ? s.title : `${s.title}만`}</div>
                    </button>
                  );
                })}
              </div>
              {stats.settings.section === 'AUTO' && (
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  1–11장 녹음을 마치면 다음은 12장부터, 22장까지 마치면 다시 1장부터 시작합니다. 중간에 멈추면 멈춘 다음 장부터 이어집니다.
                </p>
              )}
            </div>

            {/* 이번 달 구간별 달성률 */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-600">이번 달에 읽은 장</p>
              <div className="rounded-2xl bg-[#14182f] p-4 sm:p-5 space-y-4">
                {(['A', 'B'] as const)
                  .filter((id) => stats.settings.section === 'AUTO' || stats.settings.section === id)
                  .map((id, i) => {
                    const g = REV_SECTIONS[id];
                    const all = Array.from({ length: g.end - g.start + 1 }, (_, k) => g.start + k);
                    const left = all.filter((ch) => !stats.month.chapters.includes(ch));
                    return (
                      <BulletRow
                        key={id}
                        label={g.label}
                        read={all.length - left.length}
                        goal={all.length}
                        showGoal={i === 0}
                        note={left.length ? `남은 장: ${formatChapterRanges(left)}` : '모두 읽었습니다'}
                      />
                    );
                  })}
              </div>
            </div>

            {/* 녹음 없이 읽음 체크 */}
            <div className="space-y-3 border border-emerald-100 bg-emerald-50/40 rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-slate-700 flex items-center gap-1">
                  <CheckSquare className="w-3.5 h-3.5 text-emerald-600" /> 녹음 없이 읽음 체크
                </p>
                <div className="flex gap-1">
                  {(['today', 'yesterday'] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setCheckDay(d)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                        checkDay === d ? 'bg-emerald-600 text-white border-emerald-600' : 'border-slate-200 text-slate-600 bg-white'
                      }`}
                    >
                      {d === 'today' ? '오늘' : '어제'}
                    </button>
                  ))}
                </div>
              </div>
              {(['A', 'B'] as RevSectionId[]).map((id) => {
                const g = REV_SECTIONS[id];
                const chs = Array.from({ length: g.end - g.start + 1 }, (_, i) => g.start + i);
                const done = chs.filter((c) => readSet.has(c)).length;
                const all = done === chs.length;
                return (
                  <button
                    key={id}
                    type="button"
                    role="checkbox"
                    aria-checked={all}
                    onClick={() => setGroup(g.start, g.end, !all)}
                    className={`w-full flex items-center gap-3 rounded-xl px-4 py-3 border text-left transition ${
                      all ? 'bg-emerald-500 border-emerald-500 text-white' : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-300'
                    }`}
                  >
                    {all ? <CheckSquare className="w-5 h-5 flex-shrink-0" /> : <Square className="w-5 h-5 flex-shrink-0 text-slate-400" />}
                    <span className="flex-1">
                      <span className="block text-sm font-black">
                        {g.label} <span className="font-bold text-xs">({g.title})</span>
                      </span>
                      <span className={`block text-[11px] ${all ? 'text-emerald-50' : 'text-slate-400'}`}>
                        {all ? `${checkDay === 'today' ? '오늘' : '어제'} 읽음` : done ? `${done}/11장 낭독됨 · 누르면 나머지까지 읽음 처리` : '누르면 읽음 처리'}
                        {(stats.settings.section === id || stats.settings.section === 'AUTO') && ' · 진행률 반영'}
                      </span>
                    </span>
                  </button>
                );
              })}
              <p className="text-[10px] text-slate-400">
                체크하면 그 구간 11장을 읽은 것으로 기록되어 진행률과 관리자 화면에 반영됩니다. 다시 누르면 해제됩니다.
              </p>
            </div>

            {/* 날짜별 낭독 기록 · 전체(1–22장) 낭독 횟수 */}
            <div className="border border-slate-200 rounded-2xl p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-[14px] font-extrabold text-slate-900 whitespace-nowrap">날짜별 낭독 기록</h4>
                <span className="text-[11px] text-slate-400 truncate">구글 시트에 자동 저장</span>
              </div>
              <RevelationDailyList summary={daily} />
            </div>

            {/* 초기화 */}
            <div className="border border-slate-200 rounded-2xl">
              <button
                type="button"
                onClick={() => setShowReset((v) => !v)}
                className="w-full flex items-center justify-between px-4 py-3 text-xs font-bold text-slate-600"
              >
                <span className="flex items-center gap-1">
                  <RotateCcw className="w-3.5 h-3.5" /> 초기화 설정
                </span>
                <ChevronDown className={`w-4 h-4 transition ${showReset ? 'rotate-180' : ''}`} />
              </button>
              {showReset && (
                <div className="px-4 pb-4 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    {(['day', 'week', 'month', 'all'] as RevResetScope[]).map((sc) => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => doReset(sc)}
                        className={`rounded-xl py-2 text-[11px] font-bold border ${
                          sc === 'all' ? 'border-rose-300 text-rose-600 bg-rose-50' : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        {REV_RESET_LABEL[sc]} 초기화
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={doResetSettings}
                    className="w-full rounded-xl py-2 text-[11px] font-bold border border-slate-200 text-slate-600"
                  >
                    설정 초기화 (자동 이어가기)
                  </button>
                  <p className="text-[10px] text-slate-400">기록 초기화는 이 기기와 관리자 화면(구글 시트)의 내 기록을 함께 지웁니다.</p>
                </div>
              )}
            </div>

            {notice && (
              <div className="text-center text-[11px] font-bold text-emerald-700 bg-emerald-50 rounded-xl py-2">{notice}</div>
            )}

    </>
  );

  return (
    <>
      {/* ── 홈 카드 ── */}
      <section
        className={`bg-white rounded-3xl p-4 sm:p-5 shadow-soft border border-slate-100 space-y-3 ${
          inline ? '' : 'cursor-pointer hover:border-blue-200 transition'
        }`}
        onClick={() => {
          if (!inline) setOpen(true);
        }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center text-sm font-black">계</span>
            <div>
              <h3 className="text-sm font-black text-slate-800 leading-tight">계시록 낭독관리</h3>
              <p className="text-[11px] text-slate-500">
                {sec.label} ({sec.title}) · 하루 1장 목표
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 text-[11px] text-slate-400">
            {stats.streak > 0 && (
              <span className="flex items-center gap-0.5 text-orange-500 font-bold mr-1">
                <Flame className="w-3.5 h-3.5" />
                {stats.streak}일
              </span>
            )}
            {!inline && (
              <>
                자세히
                <ChevronRight className="w-4 h-4" />
              </>
            )}
          </div>
        </div>

        <PeriodBullets stats={stats} daily={daily} />

        <p className="text-center text-[12px] font-bold text-indigo-700 bg-indigo-50 rounded-xl px-3 py-2">{planHint}</p>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onReadChapter(next);
          }}
          className="w-full bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
        >
          <Mic className="w-4 h-4" />
          계시록 {planLabel} 녹음하기
        </button>
      </section>

      {/* ── 상세 내용: 카드 밑에 펼쳐서 표시 (요한계시록 낭독 관리 화면) ── */}
      {inline && (
        <section className="bg-white rounded-3xl p-4 sm:p-5 shadow-soft border border-slate-100 space-y-5">
          {detailBody}
        </section>
      )}

      {/* ── 상세 화면 (팝업) ── */}
      {!inline && open && (
        <div className="fixed inset-0 z-[80] bg-black/40 flex items-end sm:items-center justify-center" onClick={() => setOpen(false)}>
          <div
            className="w-full sm:max-w-md max-h-[92vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-slate-800">📕 계시록 낭독관리</h2>
              <button type="button" onClick={() => setOpen(false)} className="p-1.5 rounded-full hover:bg-slate-100" aria-label="닫기">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            {/* 진행률 */}
            <PeriodBullets stats={stats} daily={daily} />

            {detailBody}

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onReadChapter(next);
              }}
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl py-3 text-sm font-bold flex items-center justify-center gap-2"
            >
              <Mic className="w-4 h-4" /> 계시록 {planLabel} 녹음하기
            </button>
            <p className="text-[10px] text-slate-400 text-center">
              낭독 녹음을 저장하면 자동으로 기록됩니다 (같은 날 같은 장은 1번으로 계산)
            </p>
          </div>
        </div>
      )}
    </>
  );
};
