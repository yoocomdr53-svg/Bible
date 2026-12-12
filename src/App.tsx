import React, { useState, useEffect, Component, ReactNode, ErrorInfo } from 'react';
import { RefreshCw } from 'lucide-react';
import { User, ActiveTab, ActiveModal, BibleVerse, ReadingDayPlan, UserRecording } from './types';
import { REV_BOOK, recordRevelationReading } from './services/revelationService';
import { TODAY_VERSE, INITIAL_READING_PLANS, INITIAL_RECORDINGS, addTodayReadChapter, markChapterRangeCompleted } from './data/bibleData';
import { LoginView } from './components/LoginView';
import { BibleDashboard } from './components/BibleDashboard';
import { HelpModals } from './components/HelpModals';
import { VerseCardModal } from './components/VerseCardModal';
import { AudioRecordingModal } from './components/AudioRecordingModal';
import { AppInstallModal } from './components/AppInstallModal';
import { initAutoUpdateService } from './services/updateService';
import {
  initGoogleSheetConfigFromServer,
  pullMembersFromGoogleSheet,
  flushPendingSyncQueue,
} from './services/googleSheetsSync';
import {
  getActiveSession,
  saveActiveSession,
  reconcileSessionIdentity,
  clearActiveSession,
  updateMemberReadingProgress,
  addMemberRecordingToAdmin,
  getUserRecordings,
  saveUserRecordings,
  deleteUserRecordingFromStore,
  isAutoAdminSession,
} from './services/authService';
import { GUEST_USER, isGuestUser, startGuestTrial, getGuestTrialInfo } from './services/guestService';
import { GuestTrialBanner } from './components/GuestTrialBanner';

interface ErrorBoundaryProps {
  children: ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error?: Error;
}

class ErrorBoundary extends (Component as any) {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: any) {
    console.error('ErrorBoundary caught error:', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: undefined });
    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-6 bg-slate-900 text-white text-center">
          <div className="w-16 h-16 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center mb-4">
            <span className="text-3xl">📖</span>
          </div>
          <h2 className="text-lg font-black text-white mb-2">성경 읽기 화면 불러오기</h2>
          <p className="text-xs text-slate-400 mb-6 max-w-xs leading-relaxed">
            화면 전환 중 일시적 지연이 발생했습니다.<br />아래 버튼을 누르면 성경 첫 화면으로 즉시 연결됩니다.
          </p>
          <button
            type="button"
            onClick={this.handleReset}
            className="px-6 py-3 rounded-2xl bg-[#1b64b9] hover:bg-blue-600 active:scale-95 text-white font-black text-sm shadow-md transition cursor-pointer"
          >
            말씀 읽기 화면으로 이동
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const DEFAULT_CONNECTED_ADMIN_USER: User = {
  id: 'user-yoocomdr57',
  name: '로고스 관리자',
  email: 'yoocomdr57@gmail.com',
  avatarText: '관리',
  role: 'admin',
  provider: 'standard',
  schoolName: '로고스 수퍼바이블 공동체',
  department: '경영팀',
  consecutiveDays: 1,
  ntProgress: 0,
  todayVersesRead: 0,
  recordingsCount: 0,
};

function getSavedUser(): User {
  // 예전 버전이 로그인 없이 자동으로 만든 관리자 세션은 손님으로 바꿈 (관리자는 한 번 다시 로그인)
  const sessionUser = isAutoAdminSession() ? null : getActiveSession();
  if (sessionUser && sessionUser.id) {
    return sessionUser;
  }
  // 로그인하지 않은 사람은 손님으로 둘러보기 (10일 체험)
  startGuestTrial();
  saveActiveSession(GUEST_USER);
  return GUEST_USER;
}
void DEFAULT_CONNECTED_ADMIN_USER;

function getSavedView(): 'login' | 'dashboard' {
  // Always default directly to dashboard for immediate, frictionless Bible reading & devotion!
  // Only shows login screen when user explicitly clicks "나가기 / 로그아웃"
  const loggedOutFlag = typeof window !== 'undefined' ? sessionStorage.getItem('superbible_logged_out') : null;
  if (loggedOutFlag === 'true') {
    return 'login';
  }
  // 손님 체험 10일이 끝나면 로그인 화면으로
  const u = getSavedUser();
  if (isGuestUser(u) && getGuestTrialInfo().expired) return 'login';
  return 'dashboard';
}

export default function App() {
  const [currentView, setCurrentView] = useState<'login' | 'dashboard'>(getSavedView);
  const [activeModal, setActiveModal] = useState<ActiveModal>('none');
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [updatingVersion, setUpdatingVersion] = useState<string | null>(null);

  // Initialize real-time auto-update system (PC desktop and mobile PWA)
  useEffect(() => {
    const cleanup = initAutoUpdateService((newVer) => {
      setUpdatingVersion(newVer);
    });
    return cleanup;
  }, []);

  // 계시록 낭독관리: 요한계시록 장을 낭독하면 기록 (이 기기 + 구글 시트)
  useEffect(() => {
    const onChapterRead = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      if (d.book === REV_BOOK) recordRevelationReading(Number(d.chapter));
    };
    window.addEventListener('superbible_chapter_read', onChapterRead);
    return () => window.removeEventListener('superbible_chapter_read', onChapterRead);
  }, []);

  // Synchronize Google Sheet config & cloud member roster across PC, Tablet, and Mobile
  useEffect(() => {
    initGoogleSheetConfigFromServer();
    pullMembersFromGoogleSheet();
    flushPendingSyncQueue().catch(() => {});

    // Auto-refresh when user returns to window / tab
    const handleFocus = () => {
      flushPendingSyncQueue().catch(() => {});
      pullMembersFromGoogleSheet().catch(() => {});
    };
    window.addEventListener('focus', handleFocus);

    // Auto-flush when network goes online
    const handleOnline = () => {
      flushPendingSyncQueue().catch(() => {});
      pullMembersFromGoogleSheet().catch(() => {});
    };
    window.addEventListener('online', handleOnline);

    // Real-time automatic background synchronization every 8 seconds
    // Ensures member signups on Smartphone immediately appear on PC & Tablet and retries any pending syncs
    const autoSyncTimer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        flushPendingSyncQueue().catch(() => {});
        pullMembersFromGoogleSheet().catch(() => {});
      }
    }, 8000);

    return () => {
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      clearInterval(autoSyncTimer);
    };
  }, []);

  // User session state
  const [user, setUser] = useState<User>(getSavedUser);

  // 로그인 회원을 회원 명부와 맞춤 (아이디 로그인 시 임시 이메일 → 명부의 실제 이메일·이름)
  useEffect(() => {
    const fix = () => {
      const next = reconcileSessionIdentity();
      if (next) setUser(next);
    };
    fix();
    const t = setInterval(fix, 10000);
    window.addEventListener('focus', fix);
    return () => {
      clearInterval(t);
      window.removeEventListener('focus', fix);
    };
  }, []);

  const [readingPlans, setReadingPlans] = useState<ReadingDayPlan[]>(INITIAL_READING_PLANS);
  const [recordings, setRecordings] = useState<UserRecording[]>(() => {
    return getUserRecordings(getSavedUser()?.email);
  });
  const [verseForCard, setVerseForCard] = useState<BibleVerse>(TODAY_VERSE);
  const [verseForRecorder, setVerseForRecorder] = useState<BibleVerse>(TODAY_VERSE);

  // Sync recordings when user email changes or recording events trigger
  useEffect(() => {
    if (user?.email) {
      setRecordings(getUserRecordings(user.email));
    }
  }, [user?.email]);

  useEffect(() => {
    const handleRecChanged = () => {
      if (user?.email) {
        setRecordings(getUserRecordings(user.email));
      }
    };
    window.addEventListener('superbible_recordings_changed', handleRecChanged);
    return () => window.removeEventListener('superbible_recordings_changed', handleRecChanged);
  }, [user?.email]);

  // Handlers
  const handleOpenModal = (modal: ActiveModal) => {
    setActiveModal(modal);
  };

  const handleCloseModal = () => {
    setActiveModal('none');
  };

  const [dashboardInitialTab, setDashboardInitialTab] = useState<ActiveTab>('home');

  // Direct login from standard form or simple sign-up form
  const handleLoginSuccess = (authenticatedUser: User) => {
    try { sessionStorage.removeItem('superbible_logged_out'); } catch {}
    setUser(authenticatedUser);
    saveActiveSession(authenticatedUser);
    setRecordings(getUserRecordings(authenticatedUser.email));
    setDashboardInitialTab('home');
    setCurrentView('dashboard');
  };

  // 로그인 없이 손님으로 둘러보기 (10일 체험)
  const handleGuestBrowse = () => {
    const info = getGuestTrialInfo();
    if (info.expired) return;
    startGuestTrial();
    try { sessionStorage.removeItem('superbible_logged_out'); } catch {}
    setUser(GUEST_USER);
    saveActiveSession(GUEST_USER);
    setRecordings(getUserRecordings(GUEST_USER.email));
    setDashboardInitialTab('home');
    setCurrentView('dashboard');
  };

  // 손님 체험이 쓰는 도중 끝나면 로그인 화면으로
  useEffect(() => {
    const check = () => {
      if (isGuestUser(user) && getGuestTrialInfo().expired) {
        clearActiveSession();
        setCurrentView('login');
      }
    };
    check();
    const t = setInterval(check, 60000);
    return () => clearInterval(t);
  }, [user]);

  // Open settings with admin authentication
  const handleOpenSettingsAsAdmin = (adminUser: User) => {
    try { sessionStorage.removeItem('superbible_logged_out'); } catch {}
    setUser(adminUser);
    saveActiveSession(adminUser);
    setRecordings(getUserRecordings(adminUser.email));
    setDashboardInitialTab('settings');
    setCurrentView('dashboard');
  };

  // Logout back to ERP Login & clear session
  const handleLogout = () => {
    clearActiveSession();
    try { sessionStorage.setItem('superbible_logged_out', 'true'); } catch {}
    setDashboardInitialTab('home');
    setCurrentView('login');
  };

  // Toggle user role between admin & saint for easy testing
  const handleToggleRole = () => {
    setUser((u) => {
      const isAdmin = u.role === 'admin';
      const updated: User = {
        ...u,
        role: isAdmin ? 'saint' : 'admin',
        name: isAdmin ? '일반 성도' : '로고스 관리자',
        avatarText: isAdmin ? '성도' : '관리',
        email: isAdmin ? 'member@superbible.kr' : 'yoocomdr57@gmail.com',
      };
      saveActiveSession(updated);
      return updated;
    });
  };

  // Toggle reading plan completion
  const handleTogglePlan = (day: number) => {
    setReadingPlans((prev) =>
      prev.map((p) => {
        if (p.day === day) {
          const updated = !p.completed;
          setUser((u) => {
            const nextCount = updated ? u.todayVersesRead + 1 : Math.max(0, u.todayVersesRead - 1);
            const nextUser = { ...u, todayVersesRead: nextCount };
            saveActiveSession(nextUser);
            return nextUser;
          });
          if (updated) {
            updateMemberReadingProgress(user.email, p.portion.split(' ')[0] || '창세기', 1);
          }
          return { ...p, completed: updated };
        }
        return p;
      })
    );
  };

  // Save new audio recording (사용자별 격리 보관)
  const handleSaveRecording = (newRec: UserRecording) => {
    setRecordings((prev) => {
      const updated = [newRec, ...prev];
      saveUserRecordings(user.email, updated);
      return updated;
    });
    setUser((u) => {
      const nextUser = { ...u, recordingsCount: u.recordingsCount + 1 };
      saveActiveSession(nextUser);
      return nextUser;
    });
    // Extract book, start chapter, end chapter from newRec.verseRef to register in Bible reading & management data
    try {
      const rangeMatch = newRec.verseRef.match(/^([^\d]+)\s*(\d+)(?:[~-](\d+))?/);
      if (rangeMatch) {
        const book = rangeMatch[1].trim();
        const startCh = parseInt(rangeMatch[2], 10);
        const endCh = rangeMatch[3] ? parseInt(rangeMatch[3], 10) : startCh;
        markChapterRangeCompleted(book, startCh, endCh, true);
        for (let c = startCh; c <= endCh; c++) {
          addTodayReadChapter(book, c);
        }
        updateMemberReadingProgress(user.email, book, endCh, Math.max(1, endCh - startCh + 1));
        window.dispatchEvent(new CustomEvent('superbible_verse_read_changed'));
        window.dispatchEvent(new CustomEvent('superbible_today_read_changed'));
        window.dispatchEvent(new CustomEvent('superbible_members_changed'));
      }
    } catch (e) {}
    // Sync recording to Admin Inspection List in real-time
    addMemberRecordingToAdmin(user, newRec);
  };

  // Delete recording
  const handleDeleteRecording = (id: string) => {
    setRecordings((prev) => {
      const updated = prev.filter((r) => r.id !== id);
      saveUserRecordings(user.email, updated);
      return updated;
    });
    deleteUserRecordingFromStore(id, user.email);
    setUser((u) => ({ ...u, recordingsCount: Math.max(0, u.recordingsCount - 1) }));
  };

  const handleOpenVerseCard = (verse: BibleVerse) => {
    setVerseForCard(verse);
    setActiveModal('verse-card');
  };

  const handleOpenRecorder = (verse: BibleVerse) => {
    setVerseForRecorder(verse);
    setActiveModal('quick-record');
  };

  return (
    <div className="w-full min-h-screen bg-slate-950 flex flex-col items-center justify-center relative select-none">
      {/* Real-time Auto-Update Notice (PC 데스크톱 및 모바일 자동 갱신 알림) */}
      {updatingVersion && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-slate-900/95 text-white rounded-2xl shadow-2xl flex items-center gap-2.5 text-xs font-bold border border-amber-400/80 animate-in fade-in slide-in-from-top duration-300">
          <RefreshCw className="w-4 h-4 animate-spin text-amber-400" />
          <span>SuperBible {updatingVersion} 최신 버전으로 자동 갱신 중...</span>
        </div>
      )}

      {/* Main Viewport Container: Smartphone / Tablet / Computer Auto-Responsive */}
      <div
        id="appViewport"
        className="w-full h-[100dvh] min-h-screen bg-slate-900 flex flex-col relative overflow-hidden transition-all duration-300 md:max-w-5xl lg:max-w-7xl 2xl:max-w-full md:mx-auto md:shadow-2xl md:border-x md:border-slate-800"
      >
        {currentView === 'login' ? (
          <LoginView
            onLoginSuccess={handleLoginSuccess}
            onGuestBrowse={handleGuestBrowse}
            openModal={handleOpenModal}
            onOpenSettings={handleOpenSettingsAsAdmin}
            onOpenInstall={() => setShowInstallModal(true)}
          />
        ) : (
          <ErrorBoundary>
            <div className="w-full h-full flex flex-col">
            {isGuestUser(user) && <GuestTrialBanner onLogin={handleLogout} />}
            <div className="flex-1 min-h-0">
            <BibleDashboard
              user={user}
              initialTab={dashboardInitialTab}
              onLogout={handleLogout}
              onToggleRole={user.role === 'admin' ? handleToggleRole : undefined}
              openModal={handleOpenModal}
              onOpenVerseCard={handleOpenVerseCard}
              onOpenRecorder={handleOpenRecorder}
              readingPlans={readingPlans}
              onTogglePlan={handleTogglePlan}
              recordings={recordings}
              onDeleteRecording={handleDeleteRecording}
              onOpenInstall={() => setShowInstallModal(true)}
            />
            </div>
            </div>
          </ErrorBoundary>
        )}
      </div>

      {/* Modals */}
      <HelpModals modal={activeModal} onClose={handleCloseModal} />

      <VerseCardModal
        isOpen={activeModal === 'verse-card'}
        onClose={handleCloseModal}
        verse={verseForCard}
      />

      <AudioRecordingModal
        isOpen={activeModal === 'quick-record'}
        onClose={handleCloseModal}
        verse={verseForRecorder}
        onSaveRecording={handleSaveRecording}
      />

      {/* SuperBible App Installation & APK Modal (로그인 및 대시보드 전 화면 공용) */}
      <AppInstallModal
        isOpen={showInstallModal}
        onClose={() => setShowInstallModal(false)}
      />
    </div>
  );
}
