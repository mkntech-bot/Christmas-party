import { useState, useEffect } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthProvider } from './contexts/AuthContext.tsx';
import { PlayerProgressProvider } from './contexts/PlayerProgressContext.tsx';
import { ChristmasVillage3D, type VillageCameraPreset } from './components/ChristmasVillage3D.tsx';
import { TopBar, type AppRoute } from './components/TopBar.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { OfflineIndicator, PWAUpdateToast } from './components/PWAComponents.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { GamesPage } from './pages/GamesPage.tsx';
import { MultiplayerPage } from './pages/MultiplayerPage.tsx';
import { GameDetailPage } from './pages/GameDetailPage.tsx';
import { TeamsPage } from './pages/TeamsPage.tsx';
import { LeaderboardsPage } from './pages/LeaderboardsPage.tsx';
import { RewardsPage } from './pages/RewardsPage.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { isMusicEnabled, isSfxMuted, setMusicEnabled, setSfxMuted, sfx } from './games/sfx.ts';
import { usePWAInstall } from './hooks/usePWAInstall.ts';

function getInitialRoute(): AppRoute {
  try {
    const params = new URLSearchParams(window.location.search);
    const rawRoom = params.get('room');
    if (rawRoom !== null) {
      const roomParam = rawRoom.trim().toUpperCase();
      return { page: 'multiplayer', roomCode: roomParam, joinOnly: true };
    }
  } catch {
    // Ignore URL errors
  }
  return { page: 'home' };
}

function getCameraPreset(route: AppRoute): VillageCameraPreset {
  if (route.page === 'home') return 'menu';
  if (route.page === 'games') return 'games';
  if (route.page === 'multiplayer') return 'multiplayer';
  if (route.page === 'teams') return 'teams';
  if (route.page === 'leaderboards') return 'leaderboards';
  if (route.page === 'rewards') return 'rewards';
  if (route.page === 'profile') return 'profile';
  if (route.page === 'settings') return 'settings';
  return 'games';
}

function AppShell() {
  // Keep install-prompt event listeners alive across in-app navigation.
  const pwaInstall = usePWAInstall();
  const [route, setRoute] = useState<AppRoute>(getInitialRoute);
  const [snowEnabled, setSnowEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('cp_snow_enabled');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [muted, setMuted] = useState<boolean>(() => isSfxMuted());
  const [musicOn, setMusicOn] = useState<boolean>(() => isMusicEnabled());
  const [inActiveGame, setInActiveGame] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    if (route.page !== 'game-detail' && route.page !== 'multiplayer') {
      setInActiveGame(false);
    }
  }, [route]);

  const toggleSnow = () => {
    setSnowEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('cp_snow_enabled', String(next));
      } catch {
        // Ignore storage errors in restricted iframes
      }
      return next;
    });
  };

  const toggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      setSfxMuted(next);
      if (!next) sfx.click();
      return next;
    });
  };

  const toggleMusic = () => {
    setMusicOn((prev) => {
      const next = !prev;
      if (next && muted) {
        setMuted(false);
        setSfxMuted(false);
      }
      setMusicEnabled(next);
      if (next) sfx.bell();
      return next;
    });
  };

  const isMenu = route.page === 'home';

  return (
    <div className="min-h-screen flex flex-col bg-[#0C1730] text-[#F4F7FB] relative overflow-x-hidden">
      {/* Persistent live 3D snowy Christmas village behind every screen */}
      <ChristmasVillage3D
        preset={getCameraPreset(route)}
        snowEnabled={snowEnabled}
        dimmed={!isMenu}
        paused={inActiveGame}
      />

      {!inActiveGame && (
        <TopBar
          route={route}
          onNavigate={setRoute}
          muted={muted}
          onToggleMute={toggleMute}
          musicOn={musicOn}
          onToggleMusic={toggleMusic}
        />
      )}

      <main className="flex-1 relative z-10">
        {route.page === 'home' && <HomePage onNavigate={setRoute} pwaInstall={pwaInstall} />}
        {route.page === 'games' && <GamesPage onNavigate={setRoute} />}
        {route.page === 'multiplayer' && (
          <MultiplayerPage
            initialRoomCode={route.roomCode}
            joinOnly={route.joinOnly}
            onNavigate={setRoute}
            onActiveGameChange={setInActiveGame}
          />
        )}
        {route.page === 'game-detail' && (
          <GameDetailPage
            slug={route.slug}
            autoPlay={route.autoPlay}
            initialRoomCode={route.roomCode}
            onNavigate={setRoute}
            onActiveGameChange={setInActiveGame}
          />
        )}
        {route.page === 'teams' && <TeamsPage />}
        {route.page === 'leaderboards' && <LeaderboardsPage />}
        {route.page === 'rewards' && <RewardsPage />}
        {route.page === 'profile' && <ProfilePage onNavigate={setRoute} />}
        {route.page === 'settings' && (
          <SettingsPage
            snowEnabled={snowEnabled}
            onToggleSnow={toggleSnow}
            muted={muted}
            onToggleMute={toggleMute}
            musicOn={musicOn}
            onToggleMusic={toggleMusic}
          />
        )}
      </main>

      {!inActiveGame && <AuthModal />}
      <OfflineIndicator />
      <PWAUpdateToast suppressed={inActiveGame} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <PlayerProgressProvider>
          <AppShell />
        </PlayerProgressProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
