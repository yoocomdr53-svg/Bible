// 녹음 소리 찾기: 이 기기(IndexedDB) → 구글 드라이브(10일 보관) 순서
import { getAudioFromStorage, saveAudioToStorage } from '../utils/audioStorage';
import { sendPayloadToGoogleScript } from './googleSheetsSync';
import { getActiveSessionInfo } from './authService';

const DRIVE_IDS_KEY = 'superbible_drive_audio_ids_v1';

export const AUDIO_MISSING_MESSAGE =
  '이 녹음의 소리를 찾을 수 없습니다.\n\n다른 기기에서 녹음했고 드라이브 보관 기간(10일)이 지났거나, 마이크가 꺼진 채 녹음된 기록일 수 있습니다.';

export interface PlayableRecording {
  id: string;
  verseRef: string;
  audioBlobUrl?: string;
  memberName?: string; // 관리자 목록에서 다른 회원의 녹음일 때
  memberId?: string;
}

function readDriveIds(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(DRIVE_IDS_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

/** 드라이브에 올라간 파일 번호를 녹음 기록과 연결해 둠 */
export function rememberDriveFile(recordingId: string, fileId: string): void {
  try {
    const entries = Object.entries({ ...readDriveIds(), [recordingId]: fileId }).slice(-200);
    localStorage.setItem(DRIVE_IDS_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {}
}

const cleanName = (s: string) =>
  String(s || '')
    .replace(/ (성도|관리자)$/, '')
    .replace(/\s*\([^)]*\)$/, '')
    .trim();

/** 구글 시트 [낭독_음원검수]에서 드라이브 파일 찾기 (최근 것 우선) */
async function findDriveFileInSheet(match: (verseRef: string) => boolean, rec?: PlayableRecording): Promise<string | null> {
  const info = getActiveSessionInfo();
  let owns: (row: Record<string, any>) => boolean;
  if (rec?.memberName) {
    const name = cleanName(rec.memberName);
    owns = (r) => {
      const rowId = String(r['회원번호'] || '');
      if (rowId && rec.memberId && rowId === rec.memberId) return true;
      return cleanName(r['성명']) === name;
    };
  } else {
    if (!info || info.user.role === 'guest') return null;
    // 드라이브 폴더 이름 [이름_아이디] 가 같은 것만 = 본인 녹음
    const loginId = String(info.loginId || 'user').replace(/@.*$/, '').trim();
    const folder = `[${cleanName(info.user.name)}_${loginId}]`;
    owns = (r) => String(r['관리자피드백'] || '').includes(folder);
  }
  const res = await sendPayloadToGoogleScript(
    { action: 'dbList', table: '낭독_음원검수', limit: 5000 },
    undefined,
    { enqueueOnFail: false }
  );
  const rows: Record<string, any>[] = (res.data as any)?.rows || [];
  for (let i = rows.length - 1; i >= 0; i--) {
    const m = String(rows[i]['본문요약'] || '').match(/drive\.google\.com\/file\/d\/([\w-]+)/);
    if (m && owns(rows[i]) && match(String(rows[i]['성경구절'] || ''))) return m[1];
  }
  return null;
}

async function downloadDriveAudio(fileId: string): Promise<Blob | null> {
  try {
    const r = await fetch(`/api/audio?id=${encodeURIComponent(fileId)}`);
    if (!r.ok) return null;
    const b = await r.blob();
    return b.size > 1000 ? new Blob([b], { type: r.headers.get('Content-Type') || 'audio/mpeg' }) : null;
  } catch {
    return null;
  }
}

/** 녹음 기록 하나의 소리를 가져옴. 드라이브에서 받으면 이 기기에도 저장해 다음부터 바로 재생 */
export async function loadRecordingAudio(rec: PlayableRecording): Promise<Blob | null> {
  const local = await getAudioFromStorage(rec.id).catch(() => null);
  if (local && local.size > 0) return local;

  // 방금 녹음했지만 기기 저장에 실패한 경우 (새로고침 전까지만 유효)
  if (rec.audioBlobUrl) {
    try {
      const b = await (await fetch(rec.audioBlobUrl)).blob();
      if (b.size > 0) return b;
    } catch {}
  }

  const fileId = readDriveIds()[rec.id] || (await findDriveFileInSheet((v) => v.trim() === rec.verseRef.trim(), rec).catch(() => null));
  if (!fileId) return null;
  const blob = await downloadDriveAudio(fileId);
  if (blob) await saveAudioToStorage(rec.id, blob);
  return blob;
}

/** 내가 다른 기기에서 녹음한 소리를 드라이브에서 찾음 */
export async function loadMyDriveAudio(match: (verseRef: string) => boolean): Promise<Blob | null> {
  const fileId = await findDriveFileInSheet(match).catch(() => null);
  return fileId ? downloadDriveAudio(fileId) : null;
}

/** 재생 실패 이유 안내문 */
export function describePlayError(err: unknown): string {
  if ((err as any)?.name === 'NotAllowedError') return '녹음을 불러왔습니다. 재생 버튼을 한 번 더 눌러 주세요.';
  return '이 기기에서 녹음 파일을 재생하지 못했습니다. 공유 창에서 파일을 다운로드해 들어 보세요.';
}
