// 녹음 중이거나 저장하지 않은 녹음이 있을 때, 자동 업데이트 새로고침으로 녹음이 사라지지 않게 막는 장치

const busyKeys = new Set<string>();
let reloadPending = false;

const warnBeforeUnload = (e: BeforeUnloadEvent) => {
  e.preventDefault();
  e.returnValue = '';
};

export function setRecordingBusy(key: string, busy: boolean): void {
  const before = busyKeys.size;
  if (busy) busyKeys.add(key);
  else busyKeys.delete(key);
  if (!before && busyKeys.size) window.addEventListener('beforeunload', warnBeforeUnload);
  if (before && !busyKeys.size) {
    window.removeEventListener('beforeunload', warnBeforeUnload);
    if (reloadPending) {
      reloadPending = false;
      // 화면 전환 사이에 잠깐 비는 경우를 거르고 새로고침
      setTimeout(() => reloadWhenIdle(), 1500);
    }
  }
}

export function isRecordingBusy(): boolean {
  return busyKeys.size > 0;
}

export const LEAVE_REQUEST_EVENT = 'superbible_recording_leave_request';

/** 하단 메뉴 등으로 나가려 할 때: 저장 안 한 녹음이 있으면 녹음 화면에 확인 창을 띄우고 false */
export function canLeaveRecording(): boolean {
  if (!isRecordingBusy()) return true;
  window.dispatchEvent(new CustomEvent(LEAVE_REQUEST_EVENT));
  return false;
}

/** 녹음 작업이 없으면 바로, 있으면 끝난 뒤에 새로고침 */
export function reloadWhenIdle(): void {
  if (isRecordingBusy()) {
    reloadPending = true;
    return;
  }
  window.location.reload();
}
