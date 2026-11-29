import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { BIBLE_BOOKS } from '../data/bibleData';
import { fetchMemberDetailedProgress, MemberDetailedProgress } from '../services/memberProgressService';

/** 관리자용: 회원 개인별 상세 진도표 (구약 → 신약, 책별 카드 + 진행 막대) */
export function MemberProgressTable({ email, name }: { email: string; name?: string }) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<MemberDetailedProgress | null>(null);
  const [msg, setMsg] = useState('');
  const [openBook, setOpenBook] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setMsg('');
    const r = await fetchMemberDetailedProgress(email);
    setData(r.data);
    if (!r.ok) setMsg(r.message || '진도표를 불러오지 못했습니다.');
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [email]);

  const done = data?.done || new Set<string>();
  const total = BIBLE_BOOKS.reduce((s, b) => s + b.chaptersCount, 0);
  const pct = Math.round((done.size / total) * 1000) / 10;

  return (
    <div className="bg-white rounded-2xl border border-slate-100 p-3 sm:p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-end gap-0.5 h-5 flex-shrink-0">
            <div className="w-1 h-3 bg-indigo-500 rounded-xs" />
            <div className="w-1 h-5 bg-indigo-500 rounded-xs" />
            <div className="w-1 h-2 bg-indigo-500 rounded-xs" />
          </div>
          <h4 className="text-base font-black text-slate-900 whitespace-nowrap">상세 진도표</h4>
          <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-700 text-[11px] font-black whitespace-nowrap">
            {done.size}/{total}장 · {pct}%
          </span>
        </div>
        <button
          type="button"
          onClick={load}
          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
          title="새로고침"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {loading ? (
        <p className="text-center text-slate-400 text-xs py-6">진도표를 불러오는 중…</p>
      ) : !data ? (
        <p className="text-center text-slate-500 text-xs py-5 leading-relaxed">
          {msg || `${name || '이 회원'}님의 상세 진도 기록이 아직 없습니다.`}
          <br />
          <span className="text-slate-400">회원이 앱을 열고 성경을 낭독하면 자동으로 올라옵니다.</span>
        </p>
      ) : (
        <>
          <p className="text-[11px] text-slate-400">
            {data.source === 'sheet' ? `구글 시트 기록 · 최근 갱신 ${data.updated || '-'}` : '이 기기에 저장된 기록 (시트 업로드 전)'} · 책을 누르면 장별 표시
          </p>
          {[
            { label: '구약 성경', books: BIBLE_BOOKS.slice(0, 39) },
            { label: '신약 성경', books: BIBLE_BOOKS.slice(39) },
          ].map((group) => (
            <div key={group.label} className="space-y-2">
              <h5 className="text-sm font-black text-slate-600">
                {group.label} ({group.books.length}권)
              </h5>
              <div className="grid grid-cols-2 gap-2">
                {group.books.map((book) => {
                  let readCount = 0;
                  for (let ch = 1; ch <= book.chaptersCount; ch++) if (done.has(`${book.name}-${ch}`)) readCount++;
                  const p = Math.round((readCount / book.chaptersCount) * 100);
                  const complete = readCount >= book.chaptersCount;
                  const isOpen = openBook === book.name;
                  return (
                    <div key={book.id} className={isOpen ? 'col-span-2' : ''}>
                      <button
                        type="button"
                        onClick={() => setOpenBook(isOpen ? null : book.name)}
                        className={`w-full text-left bg-white rounded-xl border px-3 py-2.5 transition cursor-pointer ${
                          isOpen ? 'border-indigo-300' : 'border-slate-200 hover:border-indigo-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-sm font-black text-slate-900 truncate">{book.name}</span>
                          <span className="text-xs font-bold text-slate-500 whitespace-nowrap">
                            {readCount}/{book.chaptersCount}장
                          </span>
                        </div>
                        <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden mt-2">
                          <div
                            className={`h-full rounded-full ${complete ? 'bg-emerald-500' : 'bg-indigo-600'}`}
                            style={{ width: `${p}%` }}
                          />
                        </div>
                      </button>
                      {isOpen && (
                        <div className="flex flex-wrap gap-1 mt-2 px-1">
                          {Array.from({ length: book.chaptersCount }, (_, i) => i + 1).map((ch) => {
                            const d = done.has(`${book.name}-${ch}`);
                            return (
                              <span
                                key={ch}
                                className={`w-7 h-7 rounded-md text-[11px] font-bold flex items-center justify-center ${
                                  d ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-400'
                                }`}
                              >
                                {ch}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
