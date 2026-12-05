import React, { useEffect, useMemo, useState } from 'react';
import { X, RefreshCw, ExternalLink, Download, Search } from 'lucide-react';
import { sendPayloadToGoogleScript } from '../services/googleSheetsSync';

/** 앱 안에서 보는 구글 시트 (읽기 전용) — 구글 계정 권한과 상관없이 관리자 화면에서 바로 확인 */
const TABLES: { name: string; note: string; newestFirst?: boolean }[] = [
  { name: '회원관리', note: '가입 회원 명부' },
  { name: '회원_낭독진도', note: '회원별 완독 장수·현재 진행' },
  { name: '계시록_낭독기록', note: '요한계시록 장별 낭독 기록', newestFirst: true },
  { name: '낭독_음원검수', note: '낭독 녹음 파일', newestFirst: true },
  { name: '통독_캠페인', note: '개인별 상세 진도(장별 기록)' },
  { name: '삭제된회원', note: '삭제 처리된 회원', newestFirst: true },
  { name: '실시간_동기화로그', note: '동기화 기록', newestFirst: true },
];

// 개인정보·내부값은 표시하지 않음
const HIDDEN = /비밀번호|password|해시|hash|토큰|token/i;

interface Props {
  open: boolean;
  onClose: () => void;
  sheetUrl?: string;
}

export const SheetViewerModal: React.FC<Props> = ({ open, onClose, sheetUrl }) => {
  const [table, setTable] = useState(TABLES[0].name);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, any>[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [loadedAt, setLoadedAt] = useState('');

  const load = async (t = table) => {
    setLoading(true);
    setError('');
    const res = await sendPayloadToGoogleScript({ action: 'dbList', table: t, limit: 5000 }, undefined, { enqueueOnFail: false });
    if (res.success && Array.isArray(res.data?.rows)) {
      const hs: string[] = (res.data.headers || Object.keys(res.data.rows[0] || {})).filter((h: string) => !HIDDEN.test(h));
      const info = TABLES.find((x) => x.name === t);
      const rs = res.data.rows as Record<string, any>[];
      setHeaders(hs);
      setRows(info?.newestFirst ? [...rs].reverse() : rs);
      setLoadedAt(new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }));
    } else {
      setError(res.message || '시트를 불러오지 못했습니다.');
      setHeaders([]);
      setRows([]);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (open) load(table);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, table]);

  const view = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!k) return rows;
    return rows.filter((r) => headers.some((h) => String(r[h] ?? '').toLowerCase().includes(k)));
  }, [rows, headers, q]);

  const cellText = (h: string, v: any) => {
    const s = String(v ?? '');
    // 장별 진도 코드처럼 긴 값은 줄여서 표시
    if (s.startsWith('v1:') && s.length > 24) return '(장별 진도 기록)';
    return s;
  };

  const exportCsv = () => {
    const lines = [headers.join(','), ...view.map((r) => headers.map((h) => `"${cellText(h, r[h]).replace(/"/g, '""')}"`).join(','))];
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${table}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  if (!open) return null;
  const info = TABLES.find((x) => x.name === table);

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl h-[92vh] bg-white rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* 상단 */}
        <div className="flex items-center gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-100">
          <div className="min-w-0 flex-1">
            <h3 className="text-[17px] font-extrabold text-slate-900 tracking-tight whitespace-nowrap">구글 시트 보기</h3>
            <p className="text-[12px] text-slate-500 truncate">superbible DBase · 앱 안에서 바로 보기 (읽기 전용)</p>
          </div>
          {sheetUrl && (
            <a
              href={sheetUrl}
              target="_blank"
              rel="noreferrer"
              className="hidden sm:flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 text-[12.5px] font-bold text-slate-600 hover:bg-slate-50 whitespace-nowrap"
              title="시트 소유 계정(yoocomdr57) 또는 공유받은 계정으로 로그인해야 열립니다"
            >
              <ExternalLink className="w-3.5 h-3.5" /> 구글 시트에서 열기
            </a>
          )}
          <button type="button" onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 cursor-pointer" aria-label="닫기">
            <X className="w-5 h-5 text-slate-500" />
          </button>
        </div>

        {/* 시트 탭 */}
        <div className="flex gap-1.5 px-3 sm:px-4 py-2.5 overflow-x-auto no-scrollbar border-b border-slate-100">
          {TABLES.map((t) => (
            <button
              key={t.name}
              type="button"
              onClick={() => {
                setQ('');
                setTable(t.name);
              }}
              className={`px-3 py-1.5 rounded-full text-[12.5px] font-bold whitespace-nowrap cursor-pointer border transition ${
                table === t.name ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
              }`}
            >
              {t.name}
            </button>
          ))}
        </div>

        {/* 도구 */}
        <div className="flex items-center gap-2 px-3 sm:px-4 py-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="이름, 이메일, 날짜 등 검색"
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-[13px] focus:outline-none focus:border-emerald-400"
            />
          </div>
          <button
            type="button"
            onClick={() => load()}
            className="flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 text-[12.5px] font-bold text-slate-600 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">새로고침</span>
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={!view.length}
            className="flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-900 text-white text-[12.5px] font-bold hover:bg-slate-700 whitespace-nowrap cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">CSV</span>
          </button>
        </div>
        <div className="px-4 pb-2 text-[11.5px] text-slate-500 flex items-center justify-between gap-2">
          <span className="truncate">
            {info?.note} · {view.length}행{q ? ` (전체 ${rows.length}행 중)` : ''}
            {info?.newestFirst ? ' · 최근 기록이 위' : ''}
          </span>
          {loadedAt && <span className="whitespace-nowrap">{loadedAt} 기준</span>}
        </div>

        {/* 표 */}
        <div className="flex-1 min-h-0 overflow-auto mx-3 sm:mx-4 mb-3 sm:mb-4 rounded-2xl border border-slate-200">
          {error ? (
            <div className="p-6 text-center text-[13px] text-rose-600">{error}</div>
          ) : loading && !rows.length ? (
            <div className="p-10 text-center text-[13px] text-slate-400">시트를 불러오는 중…</div>
          ) : view.length === 0 ? (
            <div className="p-10 text-center text-[13px] text-slate-400">표시할 행이 없습니다.</div>
          ) : (
            <table className="min-w-full text-[12.5px]">
              <thead className="bg-slate-50 sticky top-0 z-10">
                <tr>
                  <th className="px-2.5 py-2 text-right text-slate-400 font-bold border-b border-slate-200">#</th>
                  {headers.map((h) => (
                    <th key={h} className="px-2.5 py-2 text-left text-slate-600 font-extrabold whitespace-nowrap border-b border-slate-200">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {view.map((r, i) => (
                  <tr key={i} className="hover:bg-emerald-50/40">
                    <td className="px-2.5 py-1.5 text-right text-slate-400 tabular-nums">{i + 1}</td>
                    {headers.map((h) => (
                      <td key={h} className="px-2.5 py-1.5 text-slate-800 whitespace-nowrap max-w-[260px] truncate" title={String(r[h] ?? '')}>
                        {cellText(h, r[h])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
