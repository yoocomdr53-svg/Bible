// 마이크를 쓸 수 없을 때 이유와 해결 방법을 알려 주는 안내문

/** 이보다 작으면 소리가 들어 있지 않은 녹음으로 봄 */
export const MIN_AUDIO_BYTES = 1000;

export const NO_SOUND_MESSAGE =
  '녹음된 소리가 없어 저장하지 않았습니다.\n\n마이크가 허용되어 있는지 확인하고 다시 녹음해 주세요.';

export function describeMicError(err: unknown): string {
  const name = (err as any)?.name || '';
  const head = '마이크를 사용할 수 없어 녹음을 시작하지 못했습니다.\n\n';
  if (/KAKAOTALK|Instagram|FBAN|FBAV|NAVER\(inapp|Line\//i.test(navigator.userAgent)) {
    return head + '카카오톡 같은 앱 안의 화면에서는 녹음이 안 될 수 있습니다. 오른쪽 메뉴에서 "다른 브라우저로 열기"를 눌러 크롬이나 사파리에서 열어 주세요.';
  }
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return head + '마이크가 차단되어 있습니다.\n주소창 왼쪽 아이콘(또는 휴대폰 설정 > 앱 > 권한)에서 마이크를 "허용"으로 바꾼 뒤 다시 눌러 주세요.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return head + '연결된 마이크를 찾지 못했습니다. 마이크나 이어폰 연결을 확인해 주세요.';
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return head + '다른 앱(통화, 화상회의 등)이 마이크를 쓰고 있습니다. 그 앱을 닫고 다시 눌러 주세요.';
  }
  return head + '이 브라우저는 녹음을 지원하지 않습니다. 크롬이나 사파리에서 열어 주세요.';
}
