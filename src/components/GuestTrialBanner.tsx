import React, { useEffect, useState } from 'react';
import { getGuestTrialInfo, formatTrialEnd } from '../services/guestService';

/** 손님 체험 중일 때 화면 맨 위에 보이는 얇은 안내 띠 */
export const GuestTrialBanner: React.FC<{ onLogin: () => void }> = ({ onLogin }) => {
  const [info, setInfo] = useState(getGuestTrialInfo);
  useEffect(() => {
    const t = setInterval(() => setInfo(getGuestTrialInfo()), 60000);
    return () => clearInterval(t);
  }, []);
  const urgent = info.daysLeft <= 3;
  return (
    <div
      className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-[11.5px] font-bold border-b ${
        urgent ? 'bg-amber-50 text-amber-900 border-amber-200' : 'bg-blue-50 text-[#1b4f8f] border-blue-100'
      }`}
    >
      <span className="truncate">
        👋 손님 체험 중 · <b>{info.daysLeft}일 남음</b>
        {info.endAt ? <span className="font-normal opacity-80"> ({formatTrialEnd(info)}까지)</span> : null}
      </span>
      <button
        type="button"
        onClick={onLogin}
        className="shrink-0 px-2.5 py-1 rounded-lg bg-[#1b64b9] text-white text-[11px] font-black cursor-pointer hover:bg-[#15559f]"
      >
        로그인 / 회원가입
      </button>
    </div>
  );
};
