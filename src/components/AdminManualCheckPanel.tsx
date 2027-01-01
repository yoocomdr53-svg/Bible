import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BIBLE_BOOKS, clearReadRecords } from '../data/bibleData';
import { getOrSyncAdminMembers } from '../services/authService';
import {
  fetchMemberDetailedProgress,
  localDoneChapters,
  saveMemberDetailedProgress,
} from '../services/memberProgressService';

interface Props {
  adminEmail: string;
  adminName?: string;
  /** 관리자면 회원 선택 가능, 일반 성도는 본인 진도만 */
  isAdmin?: boolean;
}

type Confirm = null | { kind: 'all' } | { kind: 'book'; book: string; chapters: number };

/** 관리자: 성경 낭독 관리 화면 하단 — 회원을 골라 장별로 수동 완독 체크/해제·초기화 */
export function AdminManualCheckPanel({ adminEmail, adminName, isAdmin = false }: Props) {
  const me = String(adminEmail || '').toLowerCase().trim();
  const members = useMemo(() => {
    if (!isAdmin) return [{ email: me, name: adminName || '나', dept: '' }];
    const list = (getOrSyncAdminMembers() || [])
      .filter((m) => m.email)
      .map((m) => ({ email: String(m.email).toLowerCase().trim(), name: m.name, dept: m.department }));
    if (me && !list.some((m) => m.email === me)) list.unshift({ email: me, name: adminName || '관리자', dept: '' });
    return list;
  }, [me, adminName, isAdmin]);

  const [target, setTarget] = useState(me);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('');
  const [openBook, setOpenBook] = useState<string | null>(null);
  const [testament, setTestament] = useState<'OT' | 'NT'>('OT');
  const [confirm, setConfirm] = useState<Confirm>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<{ email: string; name: string; set: Set<string> } | null>(null);

  const targetInfo = members.find((m) => m.email === target);
  const isSelf = target === me;

  // 회원 변경 시 진도 불러오기 (저장 대기 중이면 먼저 저장)
  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setStatus('');
      setOpenBook(null);
      if (isSelf) {
        setDone(localDoneChapters(target));
      } else {
        const r = await fetchMemberDetailedProgress(target);
        if (!alive) return;
        setDone(new Set<string>(r.data?.done || []));
        if (!r.ok) setStatus('⚠️ 시트에서 불러오지 못했습니다');
      }
      if (alive) setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [target, isSelf]);

  // 본인 진도가 다른 화면에서 바뀌면 반영
  useEffect(() => {
    if (!isSelf) return;
    const sync = () => setDone(localDoneChapters(target));
    window.addEventListener('superbible_verse_read_changed', sync);
    return () => window.removeEventListener('superbible_verse_read_changed', sync);
  }, [isSelf, target]);

  const flush = async (email: string, name: string, set: Set<string>) => {
    setStatus('저장 중…');
    const r = await saveMemberDetailedProgress(email, name, set);
    setStatus(r.ok ? '✓ 저장됨' : `⚠️ 저장 실패: ${r.message || ''}`);
  };

  const commit = (next: Set<string>) => {
    setDone(next);
    const email = target;
    const name = targetInfo?.name || '';
    if (isSelf) {
      flush(email, name, next);
      return;
    }
    pending.current = { email, name, set: next };
    setStatus('저장 대기…');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const p = pending.current;
      pending.current = null;
      if (p) flush(p.email, p.name, p.set);
    }, 1200);
  };

  // 회원을 바꾸거나 화면을 떠나기 전에 대기 중인 저장을 바로 실행
  const flushNow = () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const p = pending.current;
    pending.current = null;
    if (p) flush(p.email, p.name, p.set);
  };
  useEffect(() => () => flushNow(), // eslint-disable-line react-hooks/exhaustive-deps
  []);

  const toggle = (k: string) => {
    const next = new Set<string>(done);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    commit(next);
  };
  const setBook = (book: string, chapters: number, on: boolean) => {
    const next = new Set<string>(done);
    for (let ch = 1; ch <= chapters; ch++) {
      if (on) next.add(`${book}-${ch}`);
      else next.delete(`${book}-${ch}`);
    }
    // 체크 없이 녹음만 있는 장도 캘린더·진도에서 함께 비움
    if (!on && isSelf) clearReadRecords({ keys: Array.from({ length: chapters }, (_, i) => `${book}-${i + 1}`) }, target);
    commit(next);
  };

  const books = testament === 'OT' ? BIBLE_BOOKS.slice(0, 39) : BIBLE_BOOKS.slice(39);
  const total = BIBLE_BOOKS.reduce((s, b) => s + b.chaptersCount, 0);

  return (
    <div className="bg-white rounded-3xl border border-amber-200 shadow-soft p-4 sm:p-5 space-y-3.5">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base sm:text-lg font-black text-slate-900">{isAdmin ? '관리자 수동 성경 체크' : '수동 성경 체크'}</h3>
            {isAdmin && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-black border border-amber-200">관리자</span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {isAdmin ? '회원을 선택하고 장 번호를 눌러 완독 체크/해제합니다.' : '책을 누르고 읽은 장 번호를 눌러 완독 체크/해제합니다.'}
          </p>
        </div>
        <span className="text-xs font-bold text-slate-500 min-h-[1rem]">{status}</span>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        {isAdmin ? (
        <select
          value={target}
          onChange={(e) => {
            flushNow();
            setTarget(e.target.value);
          }}
          className="flex-1 border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-bold bg-white"
        >
          {members.map((m) => (
            <option key={m.email} value={m.email}>
              {m.name}
              {m.dept ? ` · ${m.dept}` : ''}
              {m.email === me ? ' (본인)' : ''}
            </option>
          ))}
        </select>
        ) : (
          <div className="flex-1" />
        )}
        <div className="flex bg-slate-100 rounded-xl p-1">
          {(['OT', 'NT'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setTestament(t);
                setOpenBook(null);
              }}
              className={`px-4 py-1.5 rounded-lg text-sm font-black cursor-pointer ${
                testament === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              {t === 'OT' ? '구약' : '신약'}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 border border-slate-100 px-3 py-2.5">
        <span className="text-sm font-black text-slate-800">
          {isAdmin ? `${targetInfo?.name || '회원'} 진도` : '내 진도'} <span className="text-indigo-600">{done.size}</span>
          <span className="text-slate-400"> / {total.toLocaleString()}장</span>
        </span>
        <button
          type="button"
          onClick={() => setConfirm({ kind: 'all' })}
          disabled={loading}
          className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-black cursor-pointer hover:bg-rose-100 disabled:opacity-50"
        >
          🔄 전체 초기화
        </button>
      </div>

      {!isSelf && (
        <p className="text-[11px] text-slate-400 leading-relaxed">
          다른 회원의 체크는 구글 시트에 저장되며, 그 회원이 앱을 열면 회원 기기의 진도표에도 반영됩니다.
        </p>
      )}

      {loading ? (
        <p className="text-center text-slate-400 text-sm py-6">진도를 불러오는 중…</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {books.map((book) => {
            let read = 0;
            for (let ch = 1; ch <= book.chaptersCount; ch++) if (done.has(`${book.name}-${ch}`)) read++;
            const pct = Math.round((read / book.chaptersCount) * 100);
            const complete = read >= book.chaptersCount;
            const isOpen = openBook === book.name;
            return (
              <div key={book.id} className={isOpen ? 'col-span-2 sm:col-span-3' : ''}>
                <button
                  type="button"
                  onClick={() => setOpenBook(isOpen ? null : book.name)}
                  className={`w-full text-left rounded-xl border px-3 py-2.5 transition cursor-pointer ${
                    isOpen ? 'border-amber-400 ring-2 ring-amber-100 bg-white' : 'border-slate-200 bg-white hover:border-amber-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-sm font-black text-slate-900 truncate">{book.name}</span>
                    <span className="text-xs font-bold text-slate-500 whitespace-nowrap">
                      {read}/{book.chaptersCount}
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-2">
                    <div className={`h-full rounded-full ${complete ? 'bg-emerald-500' : 'bg-indigo-600'}`} style={{ width: `${pct}%` }} />
                  </div>
                </button>
                {isOpen && (
                  <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50/40 p-2.5 space-y-2.5">
                    <div className="grid grid-cols-6 sm:grid-cols-10 gap-1.5">
                      {Array.from({ length: book.chaptersCount }, (_, i) => i + 1).map((ch) => {
                        const k = `${book.name}-${ch}`;
                        const d = done.has(k);
                        return (
                          <button
                            key={ch}
                            type="button"
                            onClick={() => toggle(k)}
                            className={`h-9 rounded-lg text-xs sm:text-sm font-black cursor-pointer transition active:scale-95 ${
                              d ? 'bg-indigo-600 text-white' : 'bg-white border border-slate-200 text-slate-500 hover:border-indigo-300'
                            }`}
                            title={d ? `${ch}장 체크 해제` : `${ch}장 완독 체크`}
                          >
                            {d ? '✓' : ''}
                            {ch}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setBook(book.name, book.chaptersCount, true)}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-black cursor-pointer hover:bg-indigo-700"
                      >
                        ✓ 전체 체크
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirm({ kind: 'book', book: book.name, chapters: book.chaptersCount })}
                        className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-black cursor-pointer hover:bg-rose-100"
                      >
                        🔄 {book.name} 초기화
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {confirm && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirm(null);
          }}
        >
          <div className="w-full max-w-sm bg-white rounded-3xl p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-black text-slate-900">
              {confirm.kind === 'all' ? `${targetInfo?.name || '회원'} 전체 초기화` : `${confirm.book} 초기화`}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {confirm.kind === 'all'
                ? `${targetInfo?.name || '회원'}님의 1,189장 완독 체크와 통독 캘린더 기록을 모두 지웁니다. 녹음 파일은 남습니다. 되돌릴 수 없습니다. 진행할까요?`
                : `${targetInfo?.name || '회원'}님의 ${confirm.book} ${confirm.chapters}장 체크와 캘린더 기록을 모두 지웁니다. 녹음 파일은 남습니다. 진행할까요?`}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirm(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-black cursor-pointer hover:bg-slate-200"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirm.kind === 'all') {
                    if (isSelf) clearReadRecords('all', target); // 통독 캘린더까지 함께 비움
                    commit(new Set<string>());
                  } else setBook(confirm.book, confirm.chapters, false);
                  setConfirm(null);
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white font-black cursor-pointer hover:bg-rose-700"
              >
                초기화
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
