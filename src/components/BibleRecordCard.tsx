import React, { useEffect, useState } from 'react';
import { Mic } from 'lucide-react';
import { ChapterRef, getLastBibleRecording, getNextBibleRecording } from '../services/recordingTrackService';

const label = (r: ChapterRef) => `${r.book} ${r.chapter}${r.book === '시편' ? '편' : '장'}`;

/** 성경 낭독 관리 화면의 녹음 버튼 (요한계시록과 따로 이어짐) */
export const BibleRecordCard: React.FC<{ email?: string; onRecord: (ref: ChapterRef) => void }> = ({ email, onRecord }) => {
  const [, refresh] = useState(0);
  useEffect(() => {
    const on = () => refresh((n) => n + 1);
    const events = ['superbible_verse_read_changed', 'superbible_recordings_changed', 'focus'];
    events.forEach((e) => window.addEventListener(e, on));
    return () => events.forEach((e) => window.removeEventListener(e, on));
  }, []);
  const last = getLastBibleRecording(email);
  const next = getNextBibleRecording(email);
  return (
    <section className="bg-white rounded-3xl p-4 sm:p-5 shadow-soft border border-slate-100 space-y-3">
      <div className="flex items-center gap-2">
        <span className="w-8 h-8 rounded-xl bg-[#1663e0] text-white flex items-center justify-center text-sm font-black">성</span>
        <div>
          <h3 className="text-sm font-black text-slate-800 leading-tight">성경 낭독 녹음</h3>
          <p className="text-xs text-slate-500">창세기부터 유다서까지 이어서 녹음합니다</p>
        </div>
      </div>
      <p className="text-center text-[13px] font-bold text-[#1254bd] bg-blue-50 rounded-xl px-3 py-2">
        {last ? `${label(last)}까지 녹음 · 다음은 ${label(next)}부터` : `${label(next)}부터 시작합니다`}
      </p>
      <button
        type="button"
        onClick={() => onRecord(next)}
        className="w-full h-12 bg-[#1663e0] hover:bg-[#1254bd] text-white rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition"
      >
        <Mic className="w-4 h-4" />
        {label(next)} 녹음하기
      </button>
    </section>
  );
};
