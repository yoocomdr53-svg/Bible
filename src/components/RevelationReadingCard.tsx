import React, { useEffect, useState } from 'react';
import { X, Mic, ChevronRight, Flame, CheckSquare, Square, RotateCcw, ChevronDown } from 'lucide-react';
import {
  REV_SECTIONS,
  REV_PERIOD_LABEL,
  REV_CHANGED_EVENT,
  RevPeriodStats,
  RevSectionId,
  getMyRevStats,
  saveRevSettings,
  nextChapter,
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

interface Props {
  userEmail?: string;
  /** 해당 장을 낭독(녹음) 화면으로 연다 */
  onReadChapter: (chapter: number) => void;
  /** true = 상세 내용(구간·장별 현황·읽음 체크·초기화)을 팝업 대신 카드 밑에 펼쳐서 표시 */
  inline?: boolean;
}

function barColor(p: number): string {
  if (p >= 100) return 'bg-emerald-500';
  if (p >= 60) return 'bg-[#0083e3]';
  if (p >= 30) return 'bg-amber-500';
  return 'bg-rose-400';
}

const ProgressRow: React.FC<{ s: RevPeriodStats; compact?: boolean }> = ({ s, compact }) => {
  const behind = s.period !== 'day' && s.read < s.goalSoFar;
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between">
        <span className={`font-bold text-slate-700 ${compact ? 'text-[11px]' : 'text-xs'}`}>{REV_PERIOD_LABEL[s.period]}</span>
        <span className={`text-slate-500 ${compact ? 'text-[10px]' : 'text-[11px]'}`}>
          <b className="text-slate-800">{s.read}</b> / {s.goal}장 · <b className="text-slate-800">{s.percent}%</b>
        </span>
      </div>
      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
        <div className={`h-full rounded-full transition-all ${barColor(s.percent)}`} style={{ width: `${s.percent}%` }} />
      </div>
      {!compact && s.period !== 'day' && (
        <p className={`text-[10px] ${behind ? 'text-rose-500' : 'text-emerald-600'}`}>
          오늘까지 목표 {s.goalSoFar}장 {behind ? `· ${s.goalSoFar - s.read}장 부족` : '· 잘 따라가고 있어요'}
        </p>
      )}
    </div>
  );
};

export const RevelationReadingCard: React.FC<Props> = ({ userEmail, onReadChapter, inline = false }) => {
  const [stats, setStats] = useState(() => getMyRevStats(userEmail));
  const [open, setOpen] = useState(false);
  const [checkDay, setCheckDay] = useState<'today' | 'yesterday'>('today');
  const [showReset, setShowReset] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // 날짜별 낭독 기록: 이 기기 기록 + 구글 시트 기록(다른 기기 포함)
  const [sheetEntries, setSheetEntries] = useState<{ d: string; ch: number }[]>([]);
  const [showAllDays, setShowAllDays] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetchMyRevSheetEntries(userEmail).then((r) => {
        if (alive && r) setSheetEntries(r);
      });
    load();
    const t = setInterval(load, 60000);
    // 체크·해제·초기화 직후: 시트 반영을 기다렸다가 다시 불러옴 (그 사이엔 이 기기 기록만 표시)
    let t2: ReturnType<typeof setTimeout> | null = null;
    const onChange = () => {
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
  const daily = summarizeRevByDate([...getRevLog(userEmail), ...sheetEntries]);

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
  const next = nextChapter(userEmail);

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
    if (!window.confirm('낭독 구간을 1–11장으로 되돌릴까요? (기록은 그대로 둡니다)')) return;
    resetRevSettings(userEmail);
    flash('설정을 처음 상태로 되돌렸습니다.');
  };

  const detailBody = (
    <>
            {/* 구간 선택 */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-600">낭독 구간</p>
              <div className="grid grid-cols-2 gap-2">
                {(['A', 'B'] as RevSectionId[]).map((id) => {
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
                      <div className="text-[11px]">{s.title}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 장별 현황 (이번 달) */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-600">
                {sec.label} 장별 현황 <span className="font-normal text-slate-400">(이번 달 낭독한 장 · 눌러서 낭독)</span>
              </p>
              <div className="grid grid-cols-6 gap-1.5">
                {Array.from({ length: sec.end - sec.start + 1 }, (_, i) => sec.start + i).map((ch) => {
                  const today = stats.day.chapters.includes(ch);
                  const month = stats.month.chapters.includes(ch);
                  return (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onReadChapter(ch);
                      }}
                      className={`aspect-square rounded-xl text-xs font-bold border transition ${
                        today
                          ? 'bg-emerald-500 text-white border-emerald-500'
                          : month
                          ? 'bg-indigo-100 text-indigo-700 border-indigo-200'
                          : 'bg-white text-slate-500 border-slate-200 hover:border-indigo-300'
                      } ${ch === next ? 'ring-2 ring-indigo-400' : ''}`}
                    >
                      {ch}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-3 text-[10px] text-slate-500">
                <span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded bg-emerald-500 inline-block" />오늘</span>
                <span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded bg-indigo-100 border border-indigo-200 inline-block" />이번 달</span>
                <span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded ring-2 ring-indigo-400 inline-block" />다음 장</span>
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
                        {stats.settings.section === id && ' · 진행률 반영'}
                      </span>
                    </span>
                  </button>
                );
              })}
              <p className="text-[10px] text-slate-400">
                체크하면 그 구간 11장을 읽은 것으로 기록되어 진행률과 관리자 화면에 반영됩니다. 다시 누르면 해제됩니다.
              </p>
            </div>

            {/* 날짜별 낭독 기록 (1–11장 · 12–22장 횟수) */}
            <div className="border border-slate-200 rounded-2xl p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-[14px] font-extrabold text-slate-900 whitespace-nowrap">날짜별 낭독 기록</h4>
                <span className="text-[11px] text-slate-400 truncate">구글 시트에 자동 저장</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-indigo-50 border border-indigo-100 px-2 py-2 text-center">
                  <div className="text-[11px] font-bold text-indigo-700 whitespace-nowrap">1–11장</div>
                  <div className="text-[20px] leading-tight font-extrabold text-indigo-900 tabular-nums">
                    {daily.totalA}
                    <span className="text-[12px] font-bold">회</span>
                  </div>
                </div>
                <div className="rounded-xl bg-fuchsia-50 border border-fuchsia-100 px-2 py-2 text-center">
                  <div className="text-[11px] font-bold text-fuchsia-700 whitespace-nowrap">12–22장</div>
                  <div className="text-[20px] leading-tight font-extrabold text-fuchsia-900 tabular-nums">
                    {daily.totalB}
                    <span className="text-[12px] font-bold">회</span>
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-2 py-2 text-center">
                  <div className="text-[11px] font-bold text-slate-600 whitespace-nowrap">낭독한 날</div>
                  <div className="text-[20px] leading-tight font-extrabold text-slate-900 tabular-nums">
                    {daily.activeDays}
                    <span className="text-[12px] font-bold">일</span>
                  </div>
                </div>
              </div>
              {daily.days.length === 0 ? (
                <p className="text-center text-[12px] text-slate-400 py-3">아직 낭독 기록이 없습니다.</p>
              ) : (
                <div className="rounded-xl border border-slate-100 overflow-hidden">
                  <table className="w-full text-[12.5px]">
                    <thead className="bg-slate-50 text-slate-500">
                      <tr>
                        <th className="text-left font-bold px-2.5 py-2">낭독 날짜</th>
                        <th className="font-bold px-2 py-2 whitespace-nowrap">1–11장</th>
                        <th className="font-bold px-2 py-2 whitespace-nowrap">12–22장</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(showAllDays ? daily.days : daily.days.slice(0, 7)).map((r) => {
                        const cell = (x: { chapters: number[]; rounds: number }, total: number, tone: string) =>
                          x.rounds > 0 ? (
                            <span className={`inline-block px-2 py-0.5 rounded-full text-[12px] font-extrabold ${tone}`}>{x.rounds}회</span>
                          ) : x.chapters.length > 0 ? (
                            <span className="text-[12px] font-bold text-slate-500" title={`${x.chapters.join(', ')}장`}>
                              {x.chapters.length}/{total}장
                            </span>
                          ) : (
                            <span className="text-slate-300">-</span>
                          );
                        const [y, m, d] = r.date.split('-').map(Number);
                        const wd = ['일', '월', '화', '수', '목', '금', '토'][new Date(y, m - 1, d).getDay()];
                        return (
                          <tr key={r.date}>
                            <td className="px-2.5 py-2 font-bold text-slate-800 whitespace-nowrap tabular-nums">
                              {y}.{String(m).padStart(2, '0')}.{String(d).padStart(2, '0')} <span className="text-slate-400 font-semibold">({wd})</span>
                            </td>
                            <td className="px-2 py-2 text-center">{cell(r.A, 11, 'bg-indigo-100 text-indigo-800')}</td>
                            <td className="px-2 py-2 text-center">{cell(r.B, 11, 'bg-fuchsia-100 text-fuchsia-800')}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {daily.days.length > 7 && (
                <button
                  type="button"
                  onClick={() => setShowAllDays((v) => !v)}
                  className="w-full text-[12px] font-bold text-slate-500 hover:text-slate-800 py-1"
                >
                  {showAllDays ? '최근 7일만 보기' : `전체 ${daily.days.length}일 보기`}
                </button>
              )}
              <p className="text-[10.5px] text-slate-400 leading-relaxed">
                하루에 구간 11장을 모두 낭독하면 그날 1회로 셉니다. 일부만 읽은 날은 읽은 장 수(예: 7/11장)로 표시됩니다.
              </p>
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
                    설정 초기화 (구간 1–11장)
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

        <div className="space-y-2">
          <ProgressRow s={stats.day} compact={!inline} />
          <ProgressRow s={stats.week} compact={!inline} />
          <ProgressRow s={stats.month} compact={!inline} />
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onReadChapter(next);
          }}
          className="w-full bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
        >
          <Mic className="w-4 h-4" />
          계시록 {next}장 낭독하기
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
            <div className="space-y-3 bg-slate-50 rounded-2xl p-4">
              <ProgressRow s={stats.day} />
              <ProgressRow s={stats.week} />
              <ProgressRow s={stats.month} />
            </div>

            {detailBody}

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onReadChapter(next);
              }}
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl py-3 text-sm font-bold flex items-center justify-center gap-2"
            >
              <Mic className="w-4 h-4" /> 계시록 {next}장 낭독하기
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
