// 텔레그램 과제제출방 자동 업로드 (서버: /api/telegram)
import { Mp3Encoder } from '@breezystack/lamejs';
import { sendPayloadToGoogleScript, getGoogleSheetConfig } from './googleSheetsSync';

const su = () => {
  try {
    return encodeURIComponent(getGoogleSheetConfig().scriptUrl || '');
  } catch {
    return '';
  }
};

const SETTINGS_KEY = '텔레그램_설정';
const SHEET = '통독_캠페인';

export interface TgChat {
  id: string;
  title: string;
  type?: string;
  threadId?: number | null; // 주제(Topic) 번호
}
export type TgMapping = Record<string, TgChat>;

export interface TgStatus {
  ok: boolean;
  configured: boolean;
  bot?: { username: string; name: string } | null;
  mapping?: TgMapping;
  message?: string;
}

export async function getTelegramStatus(): Promise<TgStatus> {
  try {
    const r = await fetch(`/api/telegram?action=status&scriptUrl=${su()}`, { cache: 'no-store' });
    return await r.json();
  } catch (e: any) {
    return { ok: false, configured: false, message: '서버에 연결하지 못했습니다.' };
  }
}

export async function listTelegramChats(): Promise<{ ok: boolean; chats: TgChat[]; message?: string }> {
  try {
    const r = await fetch('/api/telegram?action=chats', { cache: 'no-store' });
    const j = await r.json();
    return { ok: !!j.ok, chats: j.chats || [], message: j.message };
  } catch {
    return { ok: false, chats: [], message: '서버에 연결하지 못했습니다.' };
  }
}

function encodeMapping(m: TgMapping): string {
  const json = JSON.stringify(m);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return 'tg1:' + btoa(bin);
}

/** 관리자: 소속 → 텔레그램 방 연결표를 구글 시트에 저장 */
export async function saveTelegramMapping(m: TgMapping): Promise<{ ok: boolean; message?: string }> {
  const values = {
    캠페인명: '[설정] 텔레그램 과제제출방',
    설명: encodeMapping(m),
    활성여부: '설정',
  };
  const upd = await sendPayloadToGoogleScript(
    { action: 'dbUpdate', table: SHEET, key: SETTINGS_KEY, values },
    undefined,
    { enqueueOnFail: false }
  );
  if (upd.success) return { ok: true };
  if (/찾지 못/.test(upd.message || '')) {
    const ins = await sendPayloadToGoogleScript(
      { action: 'dbInsert', table: SHEET, values: { 캠페인ID: SETTINGS_KEY, ...values } },
      undefined,
      { enqueueOnFail: false }
    );
    return { ok: ins.success, message: ins.message };
  }
  return { ok: false, message: upd.message };
}

/** 녹음을 텔레그램용 MP3 조각으로 만듦 (서버 한도 때문에 조각당 약 3.6MB, 64kbps 모노 ≈ 7분) */
export async function makeTelegramParts(blob: Blob, maxBytes = 3.6 * 1024 * 1024, kbps = 64): Promise<Blob[]> {
  const AC = window.AudioContext || (window as any).webkitAudioContext;
  if (!AC) return [blob];
  const ctx = new AC();
  try {
    const buf = await ctx.decodeAudioData((await blob.arrayBuffer()).slice(0));
    const sr = buf.sampleRate;
    const L = buf.getChannelData(0);
    const R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : null;
    let peak = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = Math.abs(R ? (L[i] + R[i]) * 0.5 : L[i]);
      if (v > peak) peak = v;
    }
    const gain = peak > 0.01 && peak < 0.85 ? Math.min(4, 0.92 / peak) : 1;
    const pcm = new Int16Array(buf.length);
    for (let i = 0; i < buf.length; i++) {
      const v = Math.max(-1, Math.min(1, (R ? (L[i] + R[i]) * 0.5 : L[i]) * gain));
      pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    // 조각당 샘플 수 (여유 있게 92%)
    const bytesPerSec = (kbps * 1000) / 8;
    const secPerPart = Math.max(30, Math.floor((maxBytes * 0.92) / bytesPerSec));
    const samplesPerPart = secPerPart * sr;
    const parts: Blob[] = [];
    for (let start = 0; start < pcm.length; start += samplesPerPart) {
      const seg = pcm.subarray(start, Math.min(pcm.length, start + samplesPerPart));
      const enc = new Mp3Encoder(1, sr, kbps);
      const out: Uint8Array[] = [];
      for (let i = 0; i < seg.length; i += 1152) {
        const b = enc.encodeBuffer(seg.subarray(i, i + 1152));
        if (b.length) out.push(new Uint8Array(b.buffer, b.byteOffset, b.length));
      }
      const f = enc.flush();
      if (f.length) out.push(new Uint8Array(f.buffer, f.byteOffset, f.length));
      parts.push(new Blob(out as BlobPart[], { type: 'audio/mpeg' }));
    }
    return parts.length ? parts : [blob];
  } finally {
    ctx.close().catch(() => {});
  }
}

export interface TgSendInput {
  dept: string;
  blob: Blob;
  baseName: string; // 예: 창세기 1장
  caption: string;
  performer: string;
  onProgress?: (msg: string) => void;
}

export async function sendRecordingToTelegram(input: TgSendInput): Promise<{ ok: boolean; message: string; chatTitle?: string; notMapped?: boolean }> {
  const { dept, blob, baseName, caption, performer, onProgress } = input;
  onProgress?.('녹음 파일 준비 중...');
  let parts: Blob[];
  try {
    parts = await makeTelegramParts(blob);
  } catch {
    parts = [blob];
  }
  let chatTitle = '';
  for (let i = 0; i < parts.length; i++) {
    const n = parts.length;
    const suffix = n > 1 ? ` (${i + 1}/${n})` : '';
    onProgress?.(n > 1 ? `${dept} 방에 올리는 중... ${i + 1}/${n}` : `${dept} 방에 올리는 중...`);
    const qs = new URLSearchParams({
      action: 'send',
      dept,
      filename: `${baseName}${n > 1 ? `_${i + 1}` : ''}.mp3`,
      title: `${baseName}${suffix}`,
      performer,
      caption: i === 0 ? caption : `${baseName}${suffix}`,
      scriptUrl: decodeURIComponent(su()),
    });
    let j: any;
    try {
      const r = await fetch(`/api/telegram?${qs.toString()}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: parts[i],
      });
      j = await r.json().catch(() => ({ ok: false, message: `서버 오류 (HTTP ${r.status})` }));
    } catch {
      j = { ok: false, message: '인터넷 연결을 확인해 주세요.' };
    }
    if (!j.ok) return { ok: false, message: j.message || '전송 실패', notMapped: !!j.notMapped };
    chatTitle = j.chatTitle || chatTitle;
  }
  return { ok: true, message: `${chatTitle || dept} 방에 올렸습니다.`, chatTitle };
}
