import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.superbible.app',
  appName: 'SuperBible',
  webDir: 'dist',
  server: {
    // 앱이 항상 배포된 최신 웹(Vercel)을 불러오도록 설정 → 웹을 배포하면 폰·태블릿 앱도 자동 업데이트
    // (APK를 다시 만들 필요 없음. 인터넷이 끊기면 마지막으로 열었던 화면을 보여줌)
    url: 'https://bible-9lrz.vercel.app',
    androidScheme: 'https',
    cleartext: true,
    allowNavigation: ['bible-9lrz.vercel.app', '*.vercel.app', 'script.google.com', '*.googleusercontent.com'],
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#ffffff',
  },
};

export default config;
