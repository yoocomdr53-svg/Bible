import React, { useState } from 'react';
import { RevDailySummary, formatChapterRanges } from '../services/revelationService';

const WD = ['일', '월', '화', '수', '목', '금', '토'];

/** 요한계시록: 전체(1–22장) 낭독 횟수 + 낭독한 날짜순 리스트 */
export const RevelationDailyList: React.FC<{ summary: RevDailySummary; compact?: boolean; pageSize?: number }> = ({
  summary,
  compact = false,
  pageSize = 10,
}) => {
  const [order, setOrder] = useState<'new' | 'old'>('new');
  const [showAll, setShowAll] = useState(false);
  const list = order === 'new' ? [...summary.days].reverse() : summary.days;
  const shown = showAll ? list : list.slice(0, pageSize);
  const pct = Math.round((summary.current / 22) * 100);

  return (
    <div className="space-y-3">
      {/* 요약 */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl bg-indigo-50 border border-indigo-100 px-2 py-2.5 text-center">
          <div className="text-[11px] font-bold text-indigo-700 whitespace-nowrap">전체 낭독</div>
          <div className="text-[22px] leading-tight font-extrabold text-indigo-900 tabular-nums">
            {summary.total}
            <span className="text-[12px] font-bold">회</span>
          </div>
          <div className="text-[10px] text-indigo-500 font-semibold whitespace-nowrap">1–22장 기준</div>
        </div>
        <div className="rounded-xl bg-fuchsia-50 border border-fuchsia-100 px-2 py-2.5 text-center">
          <div className="text-[11px] font-bold text-fuchsia-700 whitespace-nowrap">{summary.total + 1}회째 진행</div>
          <div className="text-[22px] leading-tight font-extrabold text-fuchsia-900 tabular-nums">
            {summary.current}
            <span className="text-[12px] font-bold">/22장</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-white overflow-hidden">
            <div className="h-full rounded-full bg-fuchsia-500" style={{ width: `${pct}%` }} />
          </div>
        </div>
        <div className="rounded-xl bg-slate-50 border border-slate-200 px-2 py-2.5 text-center">
          <div className="text-[11px] font-bold text-slate-600 whitespace-nowrap">낭독한 날</div>
          <div className="text-[22px] leading-tight font-extrabold text-slate-900 tabular-nums">
            {summary.activeDays}
            <span className="text-[12px] font-bold">일</span>
          </div>
          <div className="text-[10px] text-slate-400 font-semibold whitespace-nowrap">기록된 날짜</div>
        </div>
      </div>

      {/* 날짜순 리스트 */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-extrabold text-slate-700 whitespace-nowrap">낭독 날짜 목록 ({summary.days.length})</span>
        <div className="flex p-0.5 rounded-lg bg-slate-100">
          {(
            [
              ['new', '최신순'],
              ['old', '오래된순'],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setOrder(k)}
              className={`px-2.5 py-1 rounded-md text-[11.5px] font-bold whitespace-nowrap cursor-pointer ${
                order === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      {summary.days.length === 0 ? (
        <p className="text-center text-[12px] text-slate-400 py-4 rounded-xl border border-dashed border-slate-200">
          아직 낭독 기록이 없습니다.
        </p>
      ) : (
        <ul className={`rounded-xl border border-slate-100 divide-y divide-slate-100 bg-white ${compact ? 'max-h-72 overflow-y-auto' : ''}`}>
          {shown.map((r) => {
            const [y, m, d] = r.date.split('-').map(Number);
            const wd = WD[new Date(y, m - 1, d).getDay()];
            return (
              <li key={r.date} className="flex items-center gap-3 px-3 py-2.5 min-w-0">
                <div className="w-[62px] flex-shrink-0 text-center">
                  <div className="text-[15px] leading-none font-extrabold text-slate-900 tabular-nums">
                    {m}.{String(d).padStart(2, '0')}
                  </div>
                  <div className="text-[10.5px] text-slate-400 font-semibold mt-0.5">
                    {y} ({wd})
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-bold text-slate-800 truncate" title={formatChapterRanges(r.chapters)}>
                    {formatChapterRanges(r.chapters)}
                  </div>
                  <div className="text-[11px] text-slate-500 font-medium truncate">
                    {r.chapters.length}장 · 누적 {r.completed && r.progressAfter === 0 ? 22 : r.progressAfter}/22
                  </div>
                </div>
                {r.completed > 0 ? (
                  <span className="flex-shrink-0 px-2 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[12px] font-extrabold whitespace-nowrap">
                    🎉 {r.roundNo}회
                  </span>
                ) : (
                  <span className="flex-shrink-0 text-[11.5px] font-bold text-slate-300 whitespace-nowrap">진행 중</span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {list.length > pageSize && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="w-full text-[12px] font-bold text-slate-500 hover:text-slate-800 py-1 cursor-pointer"
        >
          {showAll ? `처음 ${pageSize}일만 보기` : `전체 ${list.length}일 보기`}
        </button>
      )}
      <p className="text-[10.5px] text-slate-400 leading-relaxed">
        요한계시록 1–22장을 모두 낭독하면 1회입니다. 하루에 다 읽어도, 여러 날에 나눠 읽어도 22장이 채워진 날에 1회가 올라갑니다.
      </p>
    </div>
  );
};
