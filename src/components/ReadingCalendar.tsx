import React, { useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Mic } from 'lucide-react';
import { BIBLE_BOOKS } from '../data/bibleData';
import { getReadingByDate, getReadingStreak, getVisitedDays, groupByBook } from '../services/readingLogService';
import { formatChapterRanges, toDateStr } from '../services/revelationService';
import { UserRecording } from '../types';

// 디자인: 남색(앱 로고·홈 카드)과 금색. 이어서 읽은 날은 캘린더의 종일 일정처럼 하나의 띠로 묶고, 띠 안에 읽은 말씀을 적음.
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

// 성경책에서 쓰는 약자 (창세기 → 창)
const ABBR = (
  '창 출 레 민 신 수 삿 룻 삼상 삼하 왕상 왕하 대상 대하 스 느 에 욥 시 잠 전 아 사 렘 애 겔 단 호 욜 암 옵 욘 미 나 합 습 학 슥 말 ' +
  '마 막 눅 요 행 롬 고전 고후 갈 엡 빌 골 살전 살후 딤전 딤후 딛 몬 히 약 벧전 벧후 요일 요이 요삼 유 계'
).split(' ');

const unitOf = (book: string) => (book === '시편' ? '편' : '장');
const abbrOf = (book: string) => ABBR[BIBLE_BOOKS.findIndex((b) => b.name === book)] || book.slice(0, 1);
const rangeOf = (chs: number[]) => formatChapterRanges(chs).replace(/장$/, '');

// 12px 글자의 대략적인 너비 (띠 안에 잘리지 않고 들어가는 문구를 고르기 위함)
const textWidth = (t: string) => [...t].reduce((w, c) => w + (/[가-힣]/.test(c) ? 11.5 : c === ' ' || c === ',' ? 3.5 : 7.2), 0);

/** 띠 너비에 맞는 가장 자세한 문구: "마태복음 1–4장" → "마 1–4" → "마태복음 외 2권" → "마" */
function barLabel(keys: string[], width: number): string {
  const g = groupByBook(new Set(keys));
  const rest = g.length - 1;
  const options = [
    g.map((x) => `${x.book} ${rangeOf(x.chapters)}${unitOf(x.book)}`).join(', '),
    g.map((x) => `${abbrOf(x.book)} ${rangeOf(x.chapters)}`).join(', '),
    ...(rest
      ? [`${g[0].book} ${rangeOf(g[0].chapters)}${unitOf(g[0].book)} 외 ${rest}권`, `${abbrOf(g[0].book)} 외 ${rest}권`, `${abbrOf(g[0].book)} 외 ${rest}`]
      : []),
  ];
  return options.find((t) => textWidth(t) <= width) || abbrOf(g[0].book);
}

const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + n);
  return toDateStr(d);
};

interface Props {
  email?: string;
  recordings: UserRecording[];
  onRecord?: () => void;
}

export const ReadingCalendar: React.FC<Props> = ({ email, recordings, onRecord }) => {
  const today = new Date();
  const todayStr = toDateStr(today);
  const [offset, setOffset] = useState(0); // 0 = 이번 달, -1 = 지난달
  const [selected, setSelected] = useState(todayStr);

  // 띠 안 글자를 너비에 맞추기 위해 한 칸의 너비를 잼
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [cellWidth, setCellWidth] = useState(50);
  useLayoutEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const measure = () => setCellWidth(el.clientWidth / 7);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const byDate = getReadingByDate(recordings, email);
  const isRead = (d: string) => !!byDate.get(d)?.size;
  const streak = getReadingStreak(byDate, today);
  // 지금 이어지고 있는 기간의 첫날 (이 구간만 진한 금색)
  const streakEnd = isRead(todayStr) ? todayStr : addDays(todayStr, -1);
  const streakStart = streak ? addDays(streakEnd, 1 - streak) : '9999';

  const first = new Date(today.getFullYear(), today.getMonth() + offset, 1);
  const monthTag = toDateStr(first).slice(0, 7);
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const visited = new Set(getVisitedDays(monthTag, email));

  const monthDays = [...byDate.keys()].filter((d) => d.startsWith(monthTag)).sort();
  const chapters = monthDays.reduce((n, d) => n + byDate.get(d)!.size, 0);

  const dateOf = (day: number) => `${monthTag}-${String(day).padStart(2, '0')}`;
  const cells: (number | null)[] = [...Array(first.getDay()).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  const weekHasBar = weeks.map((w) => w.some((d) => d && isRead(dateOf(d))));

  // 한 주 안에서 이어진 날끼리 묶음
  const barsOf = (week: (number | null)[]) => {
    const bars: { from: number; to: number; keys: string[]; openLeft: boolean; openRight: boolean; current: boolean; length: number }[] = [];
    for (let c = 0; c < 7; c++) {
      if (!week[c] || !isRead(dateOf(week[c]!))) continue;
      const from = c;
      while (c < 6 && week[c + 1] && isRead(dateOf(week[c + 1]!))) c++;
      const a = dateOf(week[from]!);
      const b = dateOf(week[c]!);
      let length = c - from + 1;
      for (let d = addDays(a, -1); isRead(d); d = addDays(d, -1)) length++;
      for (let d = addDays(b, 1); isRead(d); d = addDays(d, 1)) length++;
      bars.push({
        from,
        to: c,
        keys: week.slice(from, c + 1).flatMap((d) => [...byDate.get(dateOf(d!))!]),
        openLeft: isRead(addDays(a, -1)),
        openRight: isRead(addDays(b, 1)),
        current: a >= streakStart && a <= streakEnd,
        length,
      });
    }
    return bars;
  };

  const move = (step: number) => {
    const next = Math.min(0, offset + step);
    setOffset(next);
    // 이번 달이면 오늘, 지난달이면 마지막으로 읽은 날을 펼쳐 보여 줌
    const tag = toDateStr(new Date(today.getFullYear(), today.getMonth() + next, 1)).slice(0, 7);
    setSelected(next === 0 ? todayStr : [...byDate.keys()].filter((d) => d.startsWith(tag)).sort().pop() || '');
  };

  const selDate = selected ? new Date(`${selected}T00:00:00`) : null;
  const selBooks = groupByBook(byDate.get(selected) || []);
  const selCount = byDate.get(selected)?.size || 0;
  const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b2f7a]';

  return (
    <section aria-label="통독 캘린더" className="bg-white rounded-3xl border border-slate-200/70 shadow-soft overflow-hidden text-[#1f2452]">
      <div className="px-5 pt-5">
        <div className="flex items-start justify-between">
          <h3 aria-live="polite" className="flex items-baseline gap-2">
            <span className="text-[32px] leading-none font-extrabold tracking-tight tabular-nums">{first.getMonth() + 1}월</span>
            <span className="text-sm font-semibold text-slate-500 tabular-nums">{first.getFullYear()} 통독 캘린더</span>
          </h3>
          <div className="flex -mt-1.5 -mr-2.5">
            <button type="button" onClick={() => move(-1)} aria-label="지난달" className={`w-11 h-11 rounded-full flex items-center justify-center hover:bg-slate-100 cursor-pointer ${focusRing}`}>
              <ChevronLeft className="w-[22px] h-[22px]" />
            </button>
            <button
              type="button"
              onClick={() => move(1)}
              disabled={offset === 0}
              aria-label="다음 달"
              className={`w-11 h-11 rounded-full flex items-center justify-center hover:bg-slate-100 cursor-pointer disabled:text-slate-300 disabled:hover:bg-transparent disabled:cursor-default ${focusRing}`}
            >
              <ChevronRight className="w-[22px] h-[22px]" />
            </button>
          </div>
        </div>
        <p className="mt-2 text-[15px] font-medium text-slate-600 tabular-nums">
          {monthDays.length ? (
            <>
              <strong className="font-bold text-[#1f2452]">{monthDays.length}일</strong> 동안{' '}
              <strong className="font-bold text-[#1f2452]">{chapters}장</strong>을 읽었습니다
            </>
          ) : offset === 0 ? (
            '이번 달 첫 말씀을 기다리고 있습니다'
          ) : (
            '읽은 기록이 없습니다'
          )}
        </p>
      </div>

      <div className="px-3 pt-4 pb-3">
        <div ref={gridRef} className="grid grid-cols-7 text-center pb-1">
          {WEEK.map((w, i) => (
            <span key={w} className={`text-xs font-semibold ${i === 0 ? 'text-rose-600' : 'text-slate-500'}`}>
              {w}
            </span>
          ))}
        </div>

        {weeks.map((week, wi) => (
          <div key={wi} className={`relative grid grid-cols-7 ${wi ? 'border-t border-slate-100' : ''}`}>
            {week.map((day, col) => {
              if (!day) return <span key={col} />;
              const date = dateOf(day);
              const n = byDate.get(date)?.size || 0;
              const future = date > todayStr;
              const isToday = date === todayStr;
              const on = selected === date;
              return (
                <button
                  key={col}
                  type="button"
                  disabled={future}
                  onClick={() => setSelected(date)}
                  aria-pressed={on}
                  aria-label={`${first.getMonth() + 1}월 ${day}일${isToday ? ' 오늘' : ''}, ${n ? `${n}장 읽음` : '기록 없음'}`}
                  className={`${weekHasBar[wi] ? 'h-[82px]' : 'h-[52px]'} pt-1.5 flex flex-col items-center ${future ? '' : 'cursor-pointer'} ${focusRing}`}
                >
                  <span
                    className={`w-[30px] h-[30px] rounded-full flex items-center justify-center text-[15px] tabular-nums ${
                      on
                        ? 'bg-[#1f2452] text-white font-bold'
                        : isToday
                        ? 'border-2 border-[#1f2452] font-bold'
                        : future
                        ? 'text-slate-300 font-medium'
                        : n
                        ? 'font-bold'
                        : 'text-slate-500 font-medium'
                    }`}
                  >
                    {day}
                  </span>
                  {n > 0 && <span className="mt-auto pb-1 text-[11px] leading-none font-medium text-slate-600 tabular-nums">{n}장</span>}
                  {!n && !future && visited.has(day) && <span className="w-1 h-1 mt-1 rounded-full bg-slate-400" title="접속만 한 날" />}
                </button>
              );
            })}

            {/* 종일 띠: 이어서 읽은 기간. 화살표 끝 = 앞뒤 주(달)로 이어짐 */}
            {barsOf(week).map(({ from, to, keys, openLeft, openRight, current, length }) => {
              const span = to - from + 1;
              const showLength = length >= 3 && !openRight && span >= 2;
              const px = span * cellWidth - (span === 1 ? 12 : 22) - (showLength ? 34 : 0);
              const tip = 7;
              return (
                <span
                  key={from}
                  aria-hidden
                  className={`pointer-events-none absolute top-[39px] h-[25px] flex items-center gap-1.5 text-xs leading-none font-bold whitespace-nowrap overflow-hidden ${
                    current ? 'bg-[#2b2f7a] text-white' : 'bg-[#dfe3fb] text-[#1f2452]'
                  } ${openLeft ? '' : 'rounded-l-[7px]'} ${openRight ? '' : 'rounded-r-[7px]'} ${
                    span === 1 ? `justify-center ${openLeft ? 'pl-1.5' : 'pl-1'}` : `${openLeft ? 'pl-3' : 'pl-2.5'} ${openRight ? 'pr-3' : 'pr-2'}`
                  }`}
                  style={{
                    left: `calc(${(from / 7) * 100}% + ${openLeft ? 0 : 2}px)`,
                    right: `calc(${((6 - to) / 7) * 100}% + ${openRight ? 0 : 2}px)`,
                    clipPath:
                      openLeft || openRight
                        ? `polygon(0 0, ${openRight ? `calc(100% - ${tip}px) 0, 100% 50%, calc(100% - ${tip}px) 100%` : '100% 0, 100% 100%'}, 0 100%${openLeft ? `, ${tip}px 50%` : ''})`
                        : undefined,
                  }}
                >
                  {!openLeft && <span className={`absolute inset-y-0 left-0 w-1 ${current ? 'bg-[#f2c14e]' : 'bg-[#8d98ea]'}`} />}
                  <span className="tabular-nums">{barLabel(keys, px)}</span>
                  {showLength && <span className={`ml-auto tabular-nums ${current ? 'text-[#f6d27a]' : 'text-[#4a53a8]'}`}>{length}일</span>}
                </span>
              );
            })}
          </div>
        ))}

        {streak >= 2 && offset === 0 && (
          <p className="mx-2 mt-2 mb-1 flex items-center gap-2 text-[13px] font-semibold">
            <span aria-hidden className="w-7 h-3 rounded-[3px] bg-[#2b2f7a] border-l-4 border-[#f2c14e]" />
            {streak}일째 이어 읽고 있습니다
          </p>
        )}
      </div>

      {selDate && (
        <div className="px-5 pt-4 pb-5 bg-[#f5f6fd] border-t border-[#e4e7f8]">
          <div className="flex items-baseline justify-between">
            <p className="text-[15px] font-bold">
              {selected === todayStr ? '오늘' : `${selDate.getMonth() + 1}월 ${selDate.getDate()}일`} 읽은 말씀
            </p>
            <p className="text-[13px] font-medium text-slate-600">{WEEK[selDate.getDay()]}요일</p>
          </div>

          {selCount ? (
            <ul className="mt-3 space-y-3">
              {selBooks.map(({ book, chapters: chs }) => {
                const idx = BIBLE_BOOKS.findIndex((b) => b.name === book);
                const total = BIBLE_BOOKS[idx]?.chaptersCount || Math.max(...chs);
                const unit = unitOf(book);
                const abbr = abbrOf(book);
                return (
                  <li key={book} className="flex items-center gap-3">
                    <span
                      aria-hidden
                      className={`w-11 h-[52px] flex-shrink-0 rounded-l-[3px] rounded-r-lg bg-[#2b2f7a] border-l-[5px] border-[#1a1d4d] text-[#f6d27a] flex items-center justify-center font-extrabold ${
                        abbr.length > 1 ? 'text-sm' : 'text-lg'
                      }`}
                    >
                      {abbr}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-baseline justify-between gap-2">
                        <span className="text-[15px] font-bold truncate">
                          {book} {rangeOf(chs)}{unit}
                        </span>
                        <span className="text-xs font-medium text-slate-600 tabular-nums flex-shrink-0">전체 {total}{unit}</span>
                      </p>
                      {/* 책 전체에서 이날 읽은 위치 */}
                      <span aria-hidden className="relative block mt-2 h-1.5 rounded-full bg-[#dfe2f4] overflow-hidden">
                        {chs.map((c) => (
                          <span key={c} className="absolute inset-y-0 bg-[#2b2f7a]" style={{ left: `${((c - 1) / total) * 100}%`, width: `${100 / total + 0.3}%` }} />
                        ))}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-1.5 text-sm text-slate-600">{selected === todayStr ? '아직 읽은 말씀이 없습니다.' : '이날은 읽은 기록이 없습니다.'}</p>
          )}

          {selected === todayStr && !selCount && onRecord && (
            <button
              type="button"
              onClick={onRecord}
              className={`mt-4 w-full h-12 rounded-xl bg-[#2b2f7a] hover:bg-[#1f2452] text-white text-[15px] font-bold flex items-center justify-center gap-2 cursor-pointer ${focusRing}`}
            >
              <Mic className="w-[18px] h-[18px] text-[#f6d27a]" />
              {streak ? `낭독하고 ${streak + 1}일째 이어 가기` : '오늘 말씀 낭독하기'}
            </button>
          )}
        </div>
      )}
    </section>
  );
};
