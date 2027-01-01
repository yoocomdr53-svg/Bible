import React, { useState, useEffect, useRef } from 'react';
import {
  LogOut,
  Search,
  BookOpen,
  BarChart2,
  CheckSquare,
  Mic,
  Home,
  Settings,
  ChevronRight,
  ChevronDown,
  Volume2,
  Music,
  RefreshCw,
  X,
  Sparkles,
  ChevronLeft,
  BarChart3,
} from 'lucide-react';
import { ActiveTab, ActiveModal, User, BibleVerse, ReadingDayPlan, UserRecording } from '../types';
import {
  TODAY_VERSE,
  POPULAR_VERSES,
  DAILY_GRACE_VERSES,
  getAutoDailyVerse,
  getBibleAbbreviation,
  getCurrentReadingLocation,
  saveCurrentReadingLocation,
  getCompletedChapters,
  getTodayDateString,
} from '../data/bibleData';
import { BibleReaderView } from './BibleReaderView';
import { canLeaveRecording } from '../utils/recordingGuard';
import { BibleRecordCard } from './BibleRecordCard';
import { getNextBibleRecording } from '../services/recordingTrackService';
import { getRevLog, getRevPlan, getRevSettings, REV_BOOK } from '../services/revelationService';
import { StatsView } from './StatsView';
import { RevelationReadingCard } from './RevelationReadingCard';
import { BibleSearchView } from './BibleSearchView';
import { ChallengeView } from './ChallengeView';
import { SettingsView } from './SettingsView';
import { BibleSelectorView } from './BibleSelectorView';
import { AdminBibleManagementView } from './AdminBibleManagementView';
import { HymnView } from './HymnView';
import { AppInstallModal } from './AppInstallModal';
import { APP_NAME, APP_VERSION } from '../version';
import { startProgressAutoUpload } from '../services/memberProgressService';
import { AdminManualCheckPanel } from './AdminManualCheckPanel';
import { StatsDashboardView } from './StatsDashboardView';

interface BibleDashboardProps {
  user: User;
  initialTab?: ActiveTab;
  onLogout: () => void;
  onToggleRole?: () => void;
  openModal: (modal: ActiveModal) => void;
  onOpenVerseCard: (verse: BibleVerse) => void;
  onOpenRecorder: (verse: BibleVerse) => void;
  readingPlans: ReadingDayPlan[];
  onTogglePlan: (day: number) => void;
  recordings: UserRecording[];
  onDeleteRecording: (id: string) => void;
  onOpenInstall?: () => void;
}

export const BibleDashboard: React.FC<BibleDashboardProps> = ({
  user,
  initialTab,
  onLogout,
  onToggleRole,
  openModal,
  onOpenVerseCard,
  onOpenRecorder,
  readingPlans,
  onTogglePlan,
  recordings,
  onDeleteRecording,
  onOpenInstall,
}) => {
  const [activeTab, setActiveTab] = useState<ActiveTab>(initialTab || 'home');

  // 개인 상세 진도를 구글 시트에 자동 업로드 (관리자 회원별 진도표용)
  useEffect(() => {
    startProgressAutoUpload();
  }, []);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  const [showInstallModal, setShowInstallModal] = useState(false);
  // 홈 안의 관리 메뉴 화면: 'main' = 홈, 'bibleManage' = 성경 낭독 관리, 'revManage' = 요한계시록 낭독
  const [homeSub, setHomeSub] = useState<'main' | 'bibleManage' | 'revManage'>('main');
  const completedChapterCount = (() => {
    try {
      return getCompletedChapters(user?.email).size;
    } catch {
      return 0;
    }
  })();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // 'selector' = 3-step selection screen (성경 -> 장 -> 절)
  // 'reader' = scripture verse reading screen
  const [bibleSubView, setBibleSubView] = useState<'selector' | 'reader'>('selector');
  const [bibleSelectorStep, setBibleSelectorStep] = useState<'book' | 'chapter' | 'verse'>('book');
  const [openInRecordingMode, setOpenInRecordingMode] = useState(false);
  const [readerLocation, setReaderLocation] = useState<{
    book: string;
    chapter: number;
    verse: number;
  }>(() => {
    const loc = getCurrentReadingLocation();
    return {
      book: loc.book || '출애굽기',
      chapter: loc.chapter || 24,
      verse: 1,
    };
  });

  // Today's Verse (오늘의 말씀 - 날짜별 자동 수정/갱신 및 순환 관리)
  const [todayVerse, setTodayVerse] = useState<BibleVerse>(() => {
    try {
      const todayStr = getTodayDateString();
      const saved = localStorage.getItem('superbible_today_verse_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.date === todayStr && parsed.verse) {
          return parsed.verse;
        }
      }
    } catch (e) {}
    return getAutoDailyVerse();
  });

  // 매일 자정 또는 날짜 변경 시 오늘의 말씀 자동 갱신
  useEffect(() => {
    const updateAutoDailyVerse = () => {
      const todayStr = getTodayDateString();
      try {
        const saved = localStorage.getItem('superbible_today_verse_v1');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.date === todayStr && parsed.verse) {
            setTodayVerse(parsed.verse);
            return;
          }
        }
      } catch (e) {}
      setTodayVerse(getAutoDailyVerse());
    };

    updateAutoDailyVerse();
    const interval = setInterval(updateAutoDailyVerse, 60000); // 1분마다 자정 전환 체크
    return () => clearInterval(interval);
  }, []);

  // 다른 은혜의 말씀으로 교체 (자동 추천 목록 순환)
  const handleCycleTodayVerse = () => {
    const currentIndex = DAILY_GRACE_VERSES.findIndex(
      (v) => v.book === todayVerse.book && v.chapter === todayVerse.chapter && v.verse === todayVerse.verse
    );
    const nextIndex = (currentIndex + 1) % DAILY_GRACE_VERSES.length;
    const nextVerse = DAILY_GRACE_VERSES[nextIndex];
    setTodayVerse(nextVerse);
    try {
      const todayStr = getTodayDateString();
      localStorage.setItem('superbible_today_verse_v1', JSON.stringify({ date: todayStr, verse: nextVerse }));
    } catch (e) {}
  };

  // ChallengeView initial screen & book state
  const [challengeInitialSubScreen, setChallengeInitialSubScreen] = useState<
    'main' | 'matrix' | 'plan' | 'create-plan' | 'edit-plan' | 'total-progress' | 'chapter-grid'
  >('main');
  const [challengeSelectedBook, setChallengeSelectedBook] = useState('창세기');
  // Key to force remount/reset of ChallengeView when tapping bottom tab or home button
  const [challengeKey, setChallengeKey] = useState(0);

  // Navigation history stack for global back navigation
  const [navHistory, setNavHistory] = useState<
    {
      tab: ActiveTab;
      bibleSubView?: 'selector' | 'reader';
      challengeSubScreen?: 'main' | 'matrix' | 'plan' | 'create-plan' | 'edit-plan' | 'total-progress' | 'chapter-grid';
      challengeBook?: string;
    }[]
  >([]);

  const pushHistory = (entry: {
    tab: ActiveTab;
    bibleSubView?: 'selector' | 'reader';
    challengeSubScreen?: 'main' | 'matrix' | 'plan' | 'create-plan' | 'edit-plan' | 'total-progress' | 'chapter-grid';
    challengeBook?: string;
  }) => {
    setNavHistory((prev) => [...prev, entry]);
  };

  const handleBackFromReader = () => {
    if (navHistory.length > 0) {
      const prev = navHistory[navHistory.length - 1];
      setNavHistory((p) => p.slice(0, -1));
      setActiveTab(prev.tab);
      if (prev.tab === 'challenge') {
        setChallengeInitialSubScreen(prev.challengeSubScreen || 'chapter-grid');
        if (prev.challengeBook) {
          setChallengeSelectedBook(prev.challengeBook);
        }
      } else if (prev.tab === 'bible') {
        setBibleSubView('selector');
      }
    } else {
      // If no history, default back to challenge main
      setChallengeInitialSubScreen('main');
      setActiveTab('challenge');
    }
  };

  // Tapping "도전!일독" (from Home icon OR bottom nav bar)
  // ALWAYS resets directly to the root 도전!일독 main screen (Image 0/3)
  const handleOpenChallenge = () => {
    setChallengeInitialSubScreen('main');
    setChallengeKey((k) => k + 1);
    setActiveTab('challenge');
  };

  // Tapping "성경" (from Home icon OR bottom nav bar)
  // IMMEDIATELY opens the 3-step selection screen (성경화면 -> 장화면 -> 절화면)
  const handleOpenBibleSelector = () => {
    if (activeTab !== 'bible') {
      pushHistory({
        tab: activeTab,
        challengeSubScreen: challengeInitialSubScreen,
        challengeBook: challengeSelectedBook,
      });
    }
    setOpenInRecordingMode(false);
    setBibleSubView('selector');
    setBibleSelectorStep('book');
    setActiveTab('bible');
  };

  const navigateToPortion = (portion: string, chapter?: number, verse?: number) => {
    const book = portion.split(' ')[0] || '출애굽기';
    const ch = chapter || Number(portion.split(' ')[1]) || 1;
    const v = verse || 1;
    saveCurrentReadingLocation(book, ch);
    pushHistory({
      tab: activeTab,
      bibleSubView,
      challengeSubScreen: challengeInitialSubScreen,
      challengeBook: challengeSelectedBook,
    });
    setReaderLocation({ book, chapter: ch, verse: v });
    setOpenInRecordingMode(false);
    setActiveTab('bible');
    setBibleSubView('reader');
  };

  // 녹음 시작: 성경과 요한계시록은 각각 따로 이어짐
  const startRecording = (book: string, chapter: number) => {
    navigateToPortion(book, chapter);
    setOpenInRecordingMode(true);
  };
  const startBibleRecording = () => {
    const next = getNextBibleRecording(user?.email);
    startRecording(next.book, next.chapter);
  };
  const revNextRef = useRef<number | null>(null); // 계시록 화면에 표시된 다음 장 (다른 기기 기록 포함)
  const startRevRecording = () =>
    startRecording(REV_BOOK, revNextRef.current || getRevPlan(getRevLog(user?.email), getRevSettings(user?.email).section).start);
  const onRevScreen = activeTab === 'home' && homeSub === 'revManage';

  return (
    <div
      id="dashboardView"
      className="w-full h-full flex flex-col relative overflow-hidden select-none z-20 text-slate-800"
    >
      {/* Top App Header (Brand Logo, Search, User Avatar) */}
      {activeTab !== 'bible' && activeTab !== 'admin' && activeTab !== 'hymn' && (
        <header className="flex-shrink-0 bg-white/85 backdrop-blur-md border-b border-slate-200/70 z-30 px-4 sm:px-5 pt-2.5 pb-2 flex items-center justify-between">
          {/* Brand: SuperBible Ver with High Quality App Icon */}
          <button
            onClick={() => { setHomeSub('main'); setActiveTab('home'); }}
            className="flex items-center gap-2 cursor-pointer focus:outline-none text-left"
          >
            <img
              src="/icon-192.png"
              alt="SuperBible"
              className="w-8 h-8 rounded-xl shadow-xs object-cover border border-blue-100 flex-shrink-0"
            />
            <div className="flex flex-col items-start leading-none">
              <span className="text-[18px] sm:text-[19px] font-black tracking-tight text-[#0083e3]">
                {APP_NAME}
              </span>
              <span className="text-[10px] font-extrabold text-blue-500/85 mt-0.5 tracking-wide">
                {APP_VERSION}
              </span>
            </div>
          </button>

          {/* Header Action Icons */}
          <div className="flex items-center gap-2">
            {/* Back to ERP / Logout */}
            <button
              id="logoutBackBtn"
              type="button"
              onClick={() => {
                if (window.confirm('SuperBible 앱에서 나가시겠습니까? (로그아웃)')) {
                  onLogout();
                }
              }}
              title="앱에서 나가기 (로그아웃)"
              className="p-1.5 text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
            >
              <LogOut className="w-5 h-5 stroke-slate-700" />
            </button>

            {/* Search Button */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="성경 구절 및 묵상 검색"
              className="p-1.5 text-slate-700 hover:text-blue-600 transition-colors cursor-pointer"
            >
              <Search className="w-5 h-5 stroke-slate-800" />
            </button>

            {/* User Profile Avatar with Google Badge */}
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              aria-label="내 계정 설정"
              className="relative flex items-center justify-center p-0.5 group cursor-pointer"
            >
              <div className="w-8 h-8 rounded-full p-[1.5px] bg-gradient-to-r from-red-500 via-amber-500 to-blue-500 shadow-xs">
                <div className="w-full h-full rounded-full bg-white flex items-center justify-center overflow-hidden">
                  <span className="text-xs font-black text-[#0083e3]">
                    {user.name.charAt(0).toUpperCase()}
                  </span>
                </div>
              </div>
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-600 rounded-full border-2 border-white" />
            </button>
          </div>
        </header>
      )}

      {/* Main Tab Content */}
      {activeTab === 'home' && homeSub !== 'main' && (
        <main className="flex-1 overflow-y-auto smooth-scroll no-scrollbar bg-[#f8fafc] pb-24">
          <div className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-100 px-3 py-2.5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setHomeSub('main')}
              aria-label="홈으로"
              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <h2 className="text-[15px] font-black text-slate-900 tracking-tight">
              {homeSub === 'bibleManage' ? '성경 낭독 관리' : '요한계시록 낭독 관리'}
            </h2>
          </div>
          <div className="px-4 py-3 space-y-3.5">
            {homeSub === 'bibleManage' ? (
              <>
                <BibleRecordCard email={user?.email} onRecord={(r) => startRecording(r.book, r.chapter)} />
                <StatsView
                  user={user}
                  recordings={recordings}
                  onDeleteRecording={onDeleteRecording}
                  onNavigateToRecord={startBibleRecording}
                  isEmbedded={true}
                  section="progress"
                />
                <AdminManualCheckPanel adminEmail={user.email} adminName={user.name} isAdmin={user.role === 'admin'} />
              </>
            ) : (
              <RevelationReadingCard
                userEmail={user?.email}
                onReadChapter={(ch) => startRecording(REV_BOOK, ch)}
                onNextChapter={(ch) => (revNextRef.current = ch)}
                inline
              />
            )}
          </div>
        </main>
      )}

      {activeTab === 'home' && homeSub === 'main' && (
        <main className="flex-1 overflow-y-auto smooth-scroll no-scrollbar bg-[#f8fafc] pb-24">
          {/* Cards & Content Area */}
          <div className="px-4 sm:px-6 py-3 space-y-3.5">
            {/* 인사말 */}
            <div className="flex items-end justify-between gap-3 pt-1">
              <div className="min-w-0">
                <p className="text-[12.5px] font-semibold text-slate-500">
                  {new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })}
                </p>
                <h1 className="text-[21px] sm:text-[24px] font-extrabold tracking-tight text-slate-900 leading-tight truncate">
                  {user.name}님, 오늘도 말씀과 함께해요
                </h1>
              </div>
            </div>
            {/* Top Sponsor Card: 갑자기 날아든 폭탄 */}
            <section className="bg-slate-100 rounded-xl border border-slate-200 overflow-hidden shadow-soft">
              <div className="px-3.5 py-2.5 flex items-center justify-between bg-white relative">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-10 rounded bg-slate-200 flex-shrink-0 overflow-hidden relative flex items-center justify-center border border-slate-200">
                    <svg className="w-7 h-7 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.5"
                      />
                    </svg>
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[14.5px] font-black text-slate-900 tracking-tight leading-tight">
                        갑자기 날아든 <span className="text-red-600">폭탄</span>
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 font-medium">무너져버린 40년의 시골교회</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => openModal('sponsor')}
                  className="bg-red-700 hover:bg-red-800 text-white px-2.5 py-1.5 rounded text-[11px] font-bold flex items-center gap-1 shadow-xs flex-shrink-0 active:scale-95 transition cursor-pointer"
                >
                  <span>후원하기</span>
                  <span>→</span>
                </button>
              </div>
            </section>

            {/* 성경 관리 메뉴 · 계시록 관리 메뉴 */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setHomeSub('bibleManage')}
                className="text-left rounded-2xl p-3.5 bg-gradient-to-br from-[#2b2f7a] via-[#2a2466] to-[#4b1f6f] border border-indigo-400/40 shadow-md text-white active:scale-[0.98] transition cursor-pointer flex flex-col justify-between min-h-[132px] shadow-[0_8px_24px_rgba(43,47,122,0.25)] hover:-translate-y-0.5"
              >
                <div className="flex items-start justify-between gap-1">
                  <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center flex-shrink-0">
                    <BookOpen className="w-5 h-5 text-white" />
                  </div>
                  <span className="text-[10px] font-black bg-indigo-500/80 text-white px-2 py-0.5 rounded-full border border-indigo-300/50 whitespace-nowrap">
                    {completedChapterCount.toLocaleString()}장 완독
                  </span>
                </div>
                <div className="mt-3">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[15px] font-extrabold tracking-tight whitespace-nowrap truncate">성경 낭독 관리</span>
                    <ChevronRight className="w-4 h-4 text-white/70 flex-shrink-0" />
                  </div>
                  <p className="text-[11px] text-indigo-100/80 mt-0.5 truncate">신약·구약 통독 진행현황</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setHomeSub('revManage')}
                className="text-left rounded-2xl p-3.5 bg-gradient-to-br from-[#4a1d7a] via-[#3a1a63] to-[#24124a] border border-fuchsia-400/40 shadow-md text-white active:scale-[0.98] transition cursor-pointer flex flex-col justify-between min-h-[132px] shadow-[0_8px_24px_rgba(43,47,122,0.25)] hover:-translate-y-0.5"
              >
                <div className="flex items-start justify-between gap-1">
                  <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center flex-shrink-0">
                    <Sparkles className="w-5 h-5 text-amber-300" />
                  </div>
                  <span className="text-[10px] font-black bg-fuchsia-600/90 text-white px-2 py-0.5 rounded-full border border-fuchsia-300/50 whitespace-nowrap">
                    계시록 22장
                  </span>
                </div>
                <div className="mt-3">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[15px] font-extrabold tracking-tight whitespace-nowrap truncate">요한계시록 낭독</span>
                    <ChevronRight className="w-4 h-4 text-white/70 flex-shrink-0" />
                  </div>
                  <p className="text-[11px] text-fuchsia-100/80 mt-0.5 truncate">서버 실시간 저장</p>
                </div>
              </button>
            </div>

            <div className="grid gap-3.5 lg:grid-cols-2 lg:items-start">
            {/* 일일 통독 현황 (신약·구약 진행현황은 성경 낭독 관리로, 녹음 보관함은 맨 아래로 이동) */}
            <StatsView
              user={user}
              recordings={recordings}
              onDeleteRecording={onDeleteRecording}
              onNavigateToRecord={startBibleRecording}
              isEmbedded={true}
              section="daily"
            />

            {/* Daily Verse Section (오늘의 말씀 - 날짜별 365일 자동 갱신 및 순환 교체) */}
            <section className="bg-white rounded-3xl p-4 sm:p-5 shadow-soft border border-slate-100 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-bold text-white bg-[#0083e3] px-2 py-0.5 rounded-full shadow-2xs">
                      매일 자동 갱신
                    </span>
                    <span className="text-xs font-bold text-slate-500 truncate">
                      {user.name} 성도님을 위한 오늘의 은혜
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <h2 className="text-base font-extrabold text-slate-900 tracking-tight">
                      오늘의 말씀
                    </h2>
                    <button
                      type="button"
                      onClick={() => navigateToPortion(todayVerse.book, todayVerse.chapter, todayVerse.verse)}
                      className="text-sm font-black text-[#0083e3] hover:underline cursor-pointer flex items-center gap-1 transition"
                      title={`${todayVerse.book} ${todayVerse.chapter}장으로 이동`}
                    >
                      <span>{getBibleAbbreviation(todayVerse.book)} {todayVerse.chapter}:{todayVerse.verse}</span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <button
                    type="button"
                    onClick={handleCycleTodayVerse}
                    className="px-3 py-1.5 bg-sky-50 hover:bg-sky-100 text-[#0083e3] rounded-full text-xs font-bold flex items-center gap-1 whitespace-nowrap flex-shrink-0 transition cursor-pointer active:scale-95 border border-sky-100"
                    title="다른 은혜의 말씀으로 자동 교체"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>다른 말씀</span>
                  </button>
                </div>
              </div>

              <blockquote className="text-[15.5px] leading-[1.65] font-normal text-slate-800 tracking-normal border-l-3 border-[#0083e3] pl-3.5 py-1 bg-slate-50/50 rounded-r-xl">
                {todayVerse.text}
              </blockquote>

              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 pt-2 border-t border-slate-100">
                <span className="flex items-center gap-1">
                  <span>📅</span>
                  <span>{new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })} 말씀</span>
                </span>
                <button
                  type="button"
                  onClick={() => navigateToPortion(todayVerse.book, todayVerse.chapter, todayVerse.verse)}
                  className="text-xs text-[#0083e3] font-bold hover:underline flex items-center gap-0.5 cursor-pointer whitespace-nowrap min-w-0 truncate"
                >
                  <span className="truncate">본문 읽기 ({todayVerse.book} {todayVerse.chapter}장) &gt;</span>
                </button>
              </div>
            </section>
            </div>

            {/* 3. 로고스 관리자 프로필 카드 (맨 아래쪽으로 이동) */}
            <section className="bg-gradient-to-r from-blue-50 via-white to-indigo-50/60 p-3.5 rounded-2xl border border-blue-100 shadow-soft">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative flex-shrink-0">
                    <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-[#0083e3] font-bold text-sm border border-blue-200 shadow-inner">
                      {user.avatarText}
                    </div>
                    <div className="absolute -bottom-0.5 -right-0.5 w-4 h-4 bg-white rounded-full flex items-center justify-center shadow-xs border border-slate-200">
                      <svg className="w-2.5 h-2.5" viewBox="0 0 24 24">
                        <path
                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"
                          fill="#4285F4"
                        />
                        <path
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.26v3.15C3.25 21.36 7.31 24 12 24z"
                          fill="#34A853"
                        />
                        <path
                          d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.26C.46 8.16 0 9.97 0 12s.46 3.84 1.26 5.42l4.02-3.15z"
                          fill="#FBBC05"
                        />
                        <path
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.25 2.64 1.26 6.58l4.02 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
                          fill="#EA4335"
                        />
                      </svg>
                    </div>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-extrabold text-slate-900 leading-snug">
                        {(user.name || '성도').replace(/\s*\([^)]*@?[^)]*\)$/, '').trim()}
                      </span>
                      <span className="inline-flex items-center bg-blue-100 text-[#0083e3] text-[10px] font-bold px-1.5 py-0.5 rounded flex-shrink-0">
                        Google 연동
                      </span>
                      {user.role === 'admin' && (
                        <span className="inline-flex items-center bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-black px-1.5 py-0.5 rounded flex-shrink-0">
                          👑 관리자
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5" id="dashboardUserEmail">
                      {user.email}
                    </p>
                    <p className="text-[10px] text-emerald-600 font-medium flex items-center gap-1 mt-0.5 whitespace-nowrap">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-ping flex-shrink-0" />
                      클라우드 자동 동기화됨 · 방금 동기화
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('SuperBible 앱에서 나가시겠습니까? (로그아웃)')) {
                        onLogout();
                      }
                    }}
                    className="px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:text-rose-600 bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 rounded-lg transition active:scale-95 cursor-pointer flex items-center gap-1 shadow-2xs"
                    title="앱에서 나가기 (로그아웃)"
                  >
                    <LogOut className="w-3.5 h-3.5 text-slate-500" />
                    <span>나가기</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('settings')}
                    aria-label="계정 설정"
                    className="p-1 text-slate-400 hover:text-blue-600 transition-colors flex-shrink-0 cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5 text-slate-400 hover:translate-x-0.5 transition-transform" />
                  </button>
                </div>
              </div>
            </section>

            {/* 나의 낭독 녹음 보관함 (홈 맨 아래) */}
            <StatsView
              user={user}
              recordings={recordings}
              onDeleteRecording={onDeleteRecording}
              isEmbedded={true}
              section="recordings"
            />
          </div>
        </main>
      )}

      {activeTab === 'bible' && (
        bibleSubView === 'selector' ? (
          <BibleSelectorView
            initialBook={readerLocation.book}
            initialChapter={readerLocation.chapter}
            initialVerse={readerLocation.verse}
            initialStep={bibleSelectorStep}
            onClose={() => setActiveTab('home')}
            onSelectVerse={(book, chapter, verse) => {
              setReaderLocation({ book, chapter, verse });
              setBibleSubView('reader');
            }}
            onGoToReading={(book, chapter, verse) => {
              setReaderLocation({ book, chapter, verse });
              setBibleSubView('reader');
            }}
          />
        ) : (
          <BibleReaderView
            initialBook={readerLocation.book}
            initialChapter={readerLocation.chapter}
            initialVerse={readerLocation.verse}
            initialRecordingMode={openInRecordingMode}
            onBack={handleBackFromReader}
            onBackToHome={() => setActiveTab('home')}
            onGoToChallenge={() => setActiveTab('challenge')}
            onBackToSelector={() => {
              setBibleSelectorStep('book');
              setBibleSubView('selector');
            }}
            onOpenVerseCard={onOpenVerseCard}
            onOpenRecorder={onOpenRecorder}
            onOpenSearch={() => setSearchOpen(true)}
          />
        )
      )}

      {activeTab === 'hymn' && (
        <HymnView
          onBackToHome={() => setActiveTab('home')}
          onNavigateToBible={(book, chapter, verse) => {
            setReaderLocation({ book, chapter: chapter || 1, verse: verse || 1 });
            setBibleSubView('reader');
            setActiveTab('bible');
          }}
        />
      )}

      {activeTab === 'stats' && <StatsDashboardView user={user} />}

      {activeTab === 'challenge' && (
        <ChallengeView
          key={challengeKey}
          user={user}
          plans={readingPlans}
          onTogglePlan={onTogglePlan}
          onNavigateToBible={navigateToPortion}
          initialSubScreen={challengeInitialSubScreen}
          initialBook={challengeSelectedBook}
          onSubScreenChange={(screen, book) => {
            setChallengeInitialSubScreen(screen);
            if (book) setChallengeSelectedBook(book);
          }}
          onBackToHome={() => setActiveTab('home')}
          onOpenAdminManagement={() => {
            pushHistory({
              tab: 'challenge',
              challengeSubScreen: challengeInitialSubScreen,
              challengeBook: challengeSelectedBook,
            });
            setActiveTab('admin');
          }}
        />
      )}

      {/* 시스템 및 계정 설정: 모든 성도 이용, [관리자 성경관리]는 관리자에게만 표시 */}
      {activeTab === 'settings' && (
        <SettingsView
          user={user}
          onLogout={onLogout}
          onBackToHome={() => setActiveTab('home')}
          onOpenAdmin={
            user.role === 'admin'
              ? () => {
                  pushHistory({ tab: 'settings' });
                  setActiveTab('admin');
                }
              : undefined
          }
        />
      )}

      {/* Admin Bible & Recitation Management View (관리자 전용 접근 보호) */}
      {activeTab === 'admin' && (
        user.role === 'admin' ? (
          <AdminBibleManagementView
            user={user}
            onBack={() => {
              if (navHistory.length > 0) {
                const prev = navHistory[navHistory.length - 1];
                setNavHistory((p) => p.slice(0, -1));
                setActiveTab(prev.tab);
                if (prev.challengeSubScreen) {
                  setChallengeInitialSubScreen(prev.challengeSubScreen);
                }
                if (prev.challengeBook) {
                  setChallengeSelectedBook(prev.challengeBook);
                }
              } else {
                setActiveTab('home');
              }
            }}
            onNavigateToBible={navigateToPortion}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-[#f8fafc]">
            <div className="w-16 h-16 rounded-3xl bg-rose-50 border border-rose-200 flex items-center justify-center text-3xl mb-3 shadow-inner">
              🔒
            </div>
            <h3 className="text-base font-black text-slate-900 mb-1">관리자 전용 메뉴입니다</h3>
            <p className="text-xs text-slate-500 mb-6 max-w-xs leading-relaxed">
              성경낭독 관리는 교회 관리자 및 목회자 계정으로 접속했을 때만 열람하실 수 있습니다.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('home')}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl transition cursor-pointer"
              >
                홈으로 돌아가기
              </button>
            </div>
          </div>
        )
      )}

      {/* Floating Microphone Button with Badge 'N' (홈·도전일독에서만) */}
      {(activeTab === 'home' || activeTab === 'challenge') && (
        <aside className="absolute right-4 sm:right-6 bottom-[86px] z-40">
          <div className="relative">
            <button
              type="button"
              onClick={onRevScreen ? startRevRecording : startBibleRecording}
              aria-label={onRevScreen ? '요한계시록 낭독 녹음 시작' : '빠른 음성 낭독녹음 시작'}
              className={`w-13 h-13 p-3.5 rounded-full ${onRevScreen ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-[#0083e3] hover:bg-blue-600'} active:scale-90 text-white shadow-xl flex items-center justify-center transition-all cursor-pointer`}
            >
              <Mic className="w-6 h-6" />
            </button>
            <span className="absolute -top-1.5 -right-1.5 h-[18px] px-1.5 bg-red-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center shadow-xs pointer-events-none">
              {onRevScreen ? '계시록' : '성경'}
            </span>
          </div>
        </aside>
      )}

      {/* 하단 메뉴: 홈 | 성경 · 찬송 · 도전일독 · 통계 | 설정 */}
      {activeTab !== 'admin' && (
        <nav className="flex-shrink-0 z-30 px-2.5 sm:px-4 pt-1.5 safe-bottom bg-gradient-to-t from-white via-white/95 to-white/70">
          <div className="mx-auto max-w-xl grid grid-cols-6 items-center gap-0.5 rounded-2xl bg-white/90 backdrop-blur-md border border-slate-200/80 shadow-[0_6px_24px_rgba(15,23,42,0.08)] px-1 py-1">
            {(
              [
                { key: 'home', label: '홈', Icon: Home, onClick: () => { setHomeSub('main'); setActiveTab('home'); } },
                { key: 'bible', label: '성경', Icon: BookOpen, onClick: handleOpenBibleSelector },
                { key: 'hymn', label: '찬송', Icon: Music, onClick: () => setActiveTab('hymn') },
                { key: 'challenge', label: '도전일독', Icon: CheckSquare, onClick: handleOpenChallenge },
                { key: 'stats', label: '통계', Icon: BarChart3, onClick: () => setActiveTab('stats') },
                { key: 'settings', label: '설정', Icon: Settings, onClick: () => setActiveTab('settings') },
              ] as const
            ).map(({ key, label, Icon, onClick }) => {
              const on = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    if (canLeaveRecording()) onClick();
                  }}
                  aria-label={label}
                  aria-current={on ? 'page' : undefined}
                  className={`group flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition-all cursor-pointer min-w-0 ${
                    on ? 'bg-blue-50 text-[#1663e0]' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <Icon className={`w-[21px] h-[21px] transition-transform ${on ? 'scale-105' : 'group-active:scale-90'}`} strokeWidth={on ? 2.4 : 2} />
                  <span className={`text-[11px] leading-none whitespace-nowrap tracking-tight ${on ? 'font-extrabold' : 'font-semibold'}`}>
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* 성경 검색 (개역한글 본문 전체 검색) */}
      {searchOpen && (
        <BibleSearchView
          currentBook={getCurrentReadingLocation().book}
          onClose={() => setSearchOpen(false)}
          onOpen={(book, ch, v) => {
            setSearchOpen(false);
            setOpenInRecordingMode(false);
            navigateToPortion(book, ch, v);
          }}
        />
      )}

      {/* SuperBible App Installation & APK Modal */}
      <AppInstallModal
        isOpen={showInstallModal}
        onClose={() => setShowInstallModal(false)}
      />
    </div>
  );
};
