import React, { useEffect, useState } from 'react';
import { RefreshCw, Check } from 'lucide-react';
import { OFFICIAL_DEPARTMENTS } from '../data/adminData';
import { getTelegramStatus, listTelegramChats, saveTelegramMapping, TgChat, TgMapping, TgStatus } from '../services/telegramService';

/** 관리자 전용: 소속별 텔레그램 과제제출방 연결 */
export const TelegramSetupPanel: React.FC = () => {
  const [status, setStatus] = useState<TgStatus | null>(null);
  const [chats, setChats] = useState<TgChat[]>([]);
  const [mapping, setMapping] = useState<TgMapping>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const load = async () => {
    setBusy(true);
    const s = await getTelegramStatus();
    setStatus(s);
    setMapping(s.mapping || {});
    if (s.configured && s.ok) {
      const c = await listTelegramChats();
      const known = new Map<string, TgChat>();
      Object.values(s.mapping || {}).forEach((x) => x && x.id && known.set(x.id, x));
      c.chats.forEach((x) => known.set(x.id, x));
      setChats([...known.values()]);
      if (!c.ok && c.message) setMsg(c.message);
    }
    setBusy(false);
  };

  useEffect(() => {
    load();
  }, []);

  const save = async () => {
    setBusy(true);
    const r = await saveTelegramMapping(mapping);
    setMsg(r.ok ? '✅ 저장했습니다. 이제 회원이 소속을 누르면 해당 방으로 바로 올라갑니다.' : `저장 실패: ${r.message || ''}`);
    setBusy(false);
  };

  if (!status) {
    return <div className="text-[11px] text-slate-500 p-2">텔레그램 연결 상태 확인 중...</div>;
  }

  if (!status.configured || !status.ok) {
    return (
      <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 leading-relaxed space-y-1">
        <p className="font-black">텔레그램 봇이 아직 연결되지 않았습니다</p>
        <p>1) 텔레그램에서 @BotFather → /newbot 으로 봇을 만들고 토큰을 받습니다.</p>
        <p>2) Vercel → 프로젝트 → Settings → Environment Variables 에 <b>TELEGRAM_BOT_TOKEN</b> 으로 토큰을 넣고 Redeploy 합니다.</p>
        <p>3) 소속별 텔레그램 방에 봇을 초대한 뒤 여기서 방을 연결합니다.</p>
        {status.message && <p className="text-amber-700">({status.message})</p>}
      </div>
    );
  }

  return (
    <div className="p-2.5 bg-sky-50 border border-sky-200 rounded-xl text-[11px] space-y-2">
      <div className="flex items-center justify-between">
        <span className="font-black text-sky-900">
          🤖 @{status.bot?.username} 연결됨 · 소속별 과제방
        </span>
        <button
          type="button"
          onClick={load}
          disabled={busy}
          className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-sky-300 text-sky-800 font-bold cursor-pointer"
        >
          <RefreshCw className={`w-3 h-3 ${busy ? 'animate-spin' : ''}`} />
          방 찾기
        </button>
      </div>
      {chats.length === 0 && (
        <p className="text-slate-600 leading-relaxed">
          찾은 방이 없습니다. 소속 텔레그램 방에 봇(@{status.bot?.username})을 초대하고, 그 방에 아무 말이나 한 줄 쓴 뒤 [방 찾기]를 눌러 주세요.
          (방 이름에 소속 이름이 들어 있으면 따로 연결하지 않아도 자동으로 찾습니다.)
        </p>
      )}
      <div className="space-y-1">
        {OFFICIAL_DEPARTMENTS.map((d) => (
          <div key={d} className="flex items-center gap-2">
            <span className="w-16 font-bold text-slate-700 shrink-0">{d}</span>
            <select
              value={mapping[d]?.id || ''}
              onChange={(e) => {
                const c = chats.find((x) => x.id === e.target.value);
                setMapping((m) => {
                  const n = { ...m };
                  if (c) n[d] = { id: c.id, title: c.title };
                  else delete n[d];
                  return n;
                });
              }}
              className="flex-1 min-w-0 px-1.5 py-1 bg-white border border-slate-300 rounded-lg text-[11px]"
            >
              <option value="">(기본: 공동 과제방)</option>
              {chats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      <details className="bg-white/70 rounded-lg border border-sky-200 px-2 py-1">
        <summary className="cursor-pointer font-bold text-sky-900">채팅방 아이디로 직접 입력</summary>
        <p className="text-slate-500 my-1">왼쪽: 방 아이디(예: -1001234567890) · 오른쪽: 주제(Topic) 번호 — 주제로 나뉜 방이면 소속 주제의 번호를 넣습니다.</p>
        <div className="space-y-1">
          {OFFICIAL_DEPARTMENTS.map((d) => (
            <div key={d} className="flex items-center gap-2">
              <span className="w-16 font-bold text-slate-700 shrink-0">{d}</span>
              <input
                value={mapping[d]?.id || ''}
                onChange={(e) => {
                  const id = e.target.value.trim();
                  setMapping((m) => {
                    const n = { ...m };
                    if (id) n[d] = { id, title: chats.find((c) => c.id === id)?.title || `${d} (${id})` };
                    else delete n[d];
                    return n;
                  });
                }}
                placeholder="-100..."
                inputMode="numeric"
                className="flex-1 min-w-0 px-1.5 py-1 bg-white border border-slate-300 rounded-lg font-mono text-[11px]"
              />
              <input
                value={mapping[d]?.threadId ? String(mapping[d]?.threadId) : ''}
                onChange={(e) => {
                  const t = Number(e.target.value.replace(/\D/g, '')) || null;
                  setMapping((m) => {
                    const n = { ...m };
                    n[d] = { id: n[d]?.id || '-1003029572807', title: n[d]?.title || `과제제출방 › ${d}`, threadId: t };
                    return n;
                  });
                }}
                placeholder="주제 번호"
                inputMode="numeric"
                className="w-16 px-1.5 py-1 bg-white border border-slate-300 rounded-lg font-mono text-[11px]"
              />
            </div>
          ))}
        </div>
      </details>
      <button
        type="button"
        onClick={save}
        disabled={busy}
        className="w-full py-1.5 rounded-lg bg-sky-600 text-white font-black flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
      >
        <Check className="w-3 h-3" /> 연결 저장
      </button>
      {msg && <p className="text-slate-700">{msg}</p>}
    </div>
  );
};
