import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { achievements, DIFFICULTIES, formatTime, isValidGame, levelInfo, makeGame, MAX_HINTS, sees } from './engine.js';
import { clearGame, exportBackup, importBackup, loadAll, markIntroSeen, resetProgress, saveGame, saveSettings, saveStats } from './storage.js';
import AccountPanel from './AccountPanel.jsx';
import { supabase } from './supabaseClient.js';

const DEFAULT_SETTINGS = { palette: 'Burgundy', themeMode: 'System', musicOn: true, musicStyle: 'Cyberpunk', soundOn: true, playerName: '', vibrationOn: true, showTimer: true, mistakeLimit: -1, dailyGoal: 1 };
const DEFAULT_STATS = { started: 0, solved: 0, streak: 0, lastDaily: '', best: [-1, -1, -1], xp: 0, rating: 800, flawless: 0, goalDate: '', goalCount: 0 };
const PALETTES = ['Mint', 'Olive', 'Orange', 'Burgundy'];
const THEMES = ['System', 'Light', 'Dark'];
const MUSIC_STYLES = ['Cyberpunk', 'MellowJazz', 'LoFi', 'Ambient'];

const dateKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function useAudioController() {
  const ctx = useRef(null);
  const master = useRef(null);
  const timer = useRef(null);
  const active = useRef([]);
  const step = useRef(0);
  const musicRun = useRef(0);

  const getContext = () => {
    if (typeof window === 'undefined') return null;

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;

    // Re-create the context if a browser has closed it. Do not close it in
    // the effect cleanup below: React StrictMode replays effect cleanup in
    // development, and closing this ref there would permanently mute audio.
    if (!ctx.current || ctx.current.state === 'closed') {
      ctx.current = new AudioContextClass();
      master.current = ctx.current.createGain();
      master.current.gain.value = 0.22;
      master.current.connect(ctx.current.destination);
    }

    return ctx.current;
  };

  const unlockAudio = () => {
    try {
      const context = getContext();
      if (!context) return Promise.resolve(null);

      // Call resume immediately while still inside the user's interaction.
      if (context.state !== 'running') {
        return context.resume().then(() => context).catch(() => context);
      }

      return Promise.resolve(context);
    } catch {
      return Promise.resolve(null);
    }
  };

  const stopMusic = () => {
    musicRun.current += 1;

    if (timer.current !== null) {
      window.clearInterval(timer.current);
      timer.current = null;
    }

    active.current.forEach((node) => {
      try {
        node.stop();
      } catch {}
      try {
        node.disconnect();
      } catch {}
    });

    active.current = [];
  };

  const beep = async (kind = 'correct') => {
    try {
      let context = getContext();
      if (!context || !master.current) return;

      if (context.state !== 'running') {
        context = await unlockAudio();
      }
      if (!context || context.state !== 'running' || !master.current) return;

      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const now = context.currentTime;

      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(
        kind === 'wrong' ? 185 : kind === 'win' ? 740 : 520,
        now
      );

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(
        kind === 'wrong' ? 0.07 : 0.06,
        now + 0.02
      );
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + (kind === 'win' ? 0.5 : 0.22)
      );

      oscillator.connect(gain);
      gain.connect(master.current);
      oscillator.start(now);
      oscillator.stop(now + (kind === 'win' ? 0.52 : 0.24));

      oscillator.onended = () => {
        try {
          oscillator.disconnect();
          gain.disconnect();
        } catch {}
      };
    } catch (error) {
      console.warn('Sudoku Master sound effect could not play:', error);
    }
  };

  const startMusic = async (style) => {
    stopMusic();
    const runId = musicRun.current;

    try {
      const context = await unlockAudio();
      if (!context || !master.current || context.state !== 'running') return;
      if (runId !== musicRun.current) return;

      const patterns = {
        Cyberpunk: [110, 164.81, 220, 164.81, 130.81, 196, 261.63, 196],
        MellowJazz: [174.61, 207.65, 233.08, 261.63, 233.08, 207.65, 196, 207.65],
        LoFi: [130.81, 155.56, 196, 155.56, 116.54, 146.83, 174.61, 146.83],
        Ambient: [196, 246.94, 293.66, 246.94, 174.61, 220, 261.63, 220]
      };

      const notes = patterns[style] || patterns.Ambient;
      const wave = style === 'Cyberpunk' ? 'triangle' : 'sine';
      const interval = style === 'MellowJazz' ? 650 : style === 'Ambient' ? 850 : style === 'LoFi' ? 700 : 500;
      step.current = 0;

      const playNote = () => {
        if (runId !== musicRun.current || context.state !== 'running' || !master.current) return;

        try {
          const now = context.currentTime;
          const frequency = notes[step.current % notes.length];
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          const filter = context.createBiquadFilter();

          oscillator.type = wave;
          oscillator.frequency.setValueAtTime(frequency, now);
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(
            style === 'Cyberpunk' ? 1100 : style === 'MellowJazz' ? 750 : style === 'LoFi' ? 550 : 420,
            now
          );

          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.exponentialRampToValueAtTime(style === 'Cyberpunk' ? 0.12 : 0.09, now + 0.08);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + (style === 'Ambient' ? 1.1 : 0.58));

          oscillator.connect(filter);
          filter.connect(gain);
          gain.connect(master.current);
          oscillator.start(now);
          oscillator.stop(now + (style === 'Ambient' ? 1.15 : 0.65));

          oscillator.onended = () => {
            try {
              oscillator.disconnect();
              filter.disconnect();
              gain.disconnect();
            } catch {}
            active.current = active.current.filter((node) => node !== oscillator);
          };

          active.current.push(oscillator);
          step.current += 1;
        } catch (error) {
          console.warn('Sudoku Master background music could not play:', error);
        }
      };

      playNote();
      if (runId === musicRun.current) {
        timer.current = window.setInterval(playNote, interval);
      }
    } catch (error) {
      console.warn('Sudoku Master could not start background music:', error);
      stopMusic();
    }
  };

  useEffect(() => {
    // Stop scheduled notes when the component unmounts. Keep the AudioContext
    // open so StrictMode's development effect replay cannot leave a closed,
    // permanently unusable context in the hook's ref.
    return () => stopMusic();
  }, []);

  return { beep, startMusic, stopMusic, unlockAudio };
}
function Modal({ title, onClose, children, wide = false }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;

    const focusable = () => [
      ...(dialog?.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href]') || [])
    ];

    focusable()[0]?.focus();

    const onKey = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
        return;
      }

      if (e.key === 'Tab') {
        const items = focusable();
        if (!items.length) return;

        const first = items[0];
        const last = items[items.length - 1];

        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div
      className="modal-scrim"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <section
        ref={dialogRef}
        tabIndex={-1}
        className={`modal-card ${wide ? 'modal-wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-button" aria-label="Close dialog" onClick={onClose}>×</button>
        </div>
        <div className="modal-content">{children}</div>
      </section>
    </div>
  );
}

function Button({ children, onClick, primary = false, disabled = false, className = '', title }) {
  return (
    <button
      title={title}
      className={`brutal-button ${primary ? 'primary' : ''} ${className}`}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

function Toast({ toast }) {
  return toast ? (
    <div className={`toast ${toast.type || ''}`} role="status" aria-live="polite">
      {toast.message}
    </div>
  ) : null;
}

export default function App() {
  const audio = useAudioController();

  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [stats, setStats] = useState(DEFAULT_STATS);
  const [game, setGame] = useState(null);
  const [introSeen, setIntroSeen] = useState(false);
  const [screen, setScreen] = useState('menu');
  const [showIntro, setShowIntro] = useState(false);
  const [selected, setSelected] = useState(-1);
  const [notesMode, setNotesMode] = useState(false);
  const [paused, setPaused] = useState(false);
  const [outcome, setOutcome] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [modal, setModal] = useState('');
  const [toast, setToast] = useState(null);
  const [undoStack, setUndoStack] = useState([]);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [installReminderOpen, setInstallReminderOpen] = useState(false);

  const [isInstalled, setIsInstalled] = useState(() =>
    Boolean(
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.navigator.standalone ||
      localStorage.getItem('sudoku-master-installed') === 'true'
    )
  );

  const [installDismissed, setInstallDismissed] = useState(() =>
    localStorage.getItem('sudoku-master-install-dismissed') === 'true'
  );

  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [authReady, setAuthReady] = useState(!supabase);
  const [entryComplete, setEntryComplete] = useState(() =>
    localStorage.getItem('sudoku-master-entry-complete') === 'true'
  );
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [foreground, setForeground] = useState(!document.hidden);
  const [lastXpGain, setLastXpGain] = useState(0);
  const [tourIndex, setTourIndex] = useState(0);

  const importRef = useRef(null);
  const toastTimer = useRef(null);

  const [errorMessage, setErrorMessage] = useState('');
  const [session, setSession] = useState(null);
  const [recoveryMode, setRecoveryMode] = useState(false);

  useEffect(() => {
    loadAll()
      .then(async (data) => {
        setSettings(data.settings);
        setStats(data.stats);

        if (isValidGame(data.game)) {
          setGame(data.game);
        } else if (data.game) {
          await clearGame().catch(() => {});
          setErrorMessage('An invalid saved game was discarded. Your other local settings and statistics were kept.');
        }

        setIntroSeen(data.introSeen);
        setShowIntro(!data.introSeen);
        setReady(true);
      })
      .catch((e) => {
        setErrorMessage(e.message || 'Local storage could not be opened.');
        setReady(true);
      });
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }

    let alive = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;

      const current = data.session || null;
      setSession(current);

      if (current) setEntryComplete(true);

      setAuthReady(true);
    }).catch(() => {
      if (alive) setAuthReady(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);

      if (nextSession) setEntryComplete(true);

      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true);
        setModal('account');
      }
    });

    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const notify = useCallback((message, type = '') => {
    setToast({ message, type });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const syncProgress = useCallback(async () => {
    if (!supabase || !session?.user?.id || !navigator.onLine) return;

    try {
      const previousOwner = localStorage.getItem('sudoku-master-cloud-owner');
      const accountChanged = Boolean(previousOwner && previousOwner !== session.user.id);

      const { data: cloud, error } = await supabase
        .from('player_progress')
        .select('progress, updated_at')
        .eq('user_id', session.user.id)
        .maybeSingle();

      if (error) throw error;

      const local = await loadAll();

      if (cloud?.progress && typeof cloud.progress === 'object') {
        if (accountChanged) {
          const remote = cloud.progress;

          if (remote.settings) setSettings(remote.settings);
          if (remote.stats) setStats(remote.stats);

          if (remote.game && isValidGame(remote.game)) {
            setGame(remote.game);
          } else if (remote.game === null) {
            setGame(null);
          }

          await Promise.all([
            remote.settings ? saveSettings(remote.settings) : Promise.resolve(),
            remote.stats ? saveStats(remote.stats) : Promise.resolve(),
            remote.game && isValidGame(remote.game)
              ? saveGame(remote.game)
              : remote.game === null
                ? clearGame()
                : Promise.resolve()
          ]);

          notify('Your account progress has been restored on this device.');
        } else {
          const remote = cloud.progress;
          const rs = remote.stats || DEFAULT_STATS;

          const best = (local.stats.best || [-1, -1, -1]).map((v, i) =>
            v < 0
              ? (rs.best?.[i] ?? -1)
              : (rs.best?.[i] < 0 ? v : Math.min(v, rs.best[i]))
          );

          const mergedStats = {
            ...rs,
            ...local.stats,
            started: Math.max(local.stats.started, rs.started || 0),
            solved: Math.max(local.stats.solved, rs.solved || 0),
            xp: Math.max(local.stats.xp, rs.xp || 0),
            rating: Math.max(local.stats.rating, rs.rating || 800),
            flawless: Math.max(local.stats.flawless, rs.flawless || 0),
            streak: Math.max(local.stats.streak, rs.streak || 0),
            best
          };

          const mergedGame = local.game || (
            remote.game && isValidGame(remote.game) ? remote.game : null
          );

          const merged = {
            settings: local.settings,
            stats: mergedStats,
            game: mergedGame
          };

          const { error: upsertError } = await supabase
            .from('player_progress')
            .upsert({
              user_id: session.user.id,
              progress: merged,
              updated_at: new Date().toISOString()
            });

          if (upsertError) throw upsertError;

          setStats(mergedStats);
          setGame(mergedGame);

          await Promise.all([
            saveStats(mergedStats),
            mergedGame ? saveGame(mergedGame) : clearGame()
          ]);

          notify('Your local and cloud progress have been combined.');
        }
      } else {
        if (accountChanged) {
          await resetProgress();
          setStats(DEFAULT_STATS);
          setGame(null);
          local.stats = DEFAULT_STATS;
          local.game = null;
        }

        const { error: upsertError } = await supabase
          .from('player_progress')
          .upsert({
            user_id: session.user.id,
            progress: {
              settings: local.settings,
              stats: local.stats,
              game: local.game
            },
            updated_at: new Date().toISOString()
          });

        if (upsertError) throw upsertError;
      }

      localStorage.setItem('sudoku-master-cloud-owner', session.user.id);
    } catch (e) {
      notify(e.message || 'Cloud sync could not complete. Your local progress is safe.', 'warning');
    } finally {
      /* Local-first play remains available if cloud sync fails. */
    }
  }, [session?.user?.id, notify]);

  useEffect(() => {
    if (ready && session?.user?.id && online) syncProgress();
  }, [ready, session?.user?.id, online, syncProgress]);

  useEffect(() => {
    if (!ready || !session?.user?.id || !online) return;

    const id = setTimeout(async () => {
      try {
        const data = await loadAll();

        const { error } = await supabase
          .from('player_progress')
          .upsert({
            user_id: session.user.id,
            progress: {
              settings: data.settings,
              stats: data.stats,
              game: outcome ? null : game
            },
            updated_at: new Date().toISOString()
          });

        if (error) throw error;
      } catch (e) {
        console.warn('Cloud sync deferred; local save remains available.', e);
      }
    }, 1800);

    return () => clearTimeout(id);
  }, [ready, session?.user?.id, settings, stats, game, outcome, online]);

  useEffect(() => {
    if (!ready) return;

    document.documentElement.dataset.palette = settings.palette.toLowerCase();

    const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)')?.matches;

    document.documentElement.dataset.theme =
      settings.themeMode === 'System'
        ? (systemDark ? 'dark' : 'light')
        : settings.themeMode.toLowerCase();
  }, [settings.palette, settings.themeMode, ready]);

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!media) return;

    const update = () => {
      if (settings.themeMode === 'System') {
        document.documentElement.dataset.theme = media.matches ? 'dark' : 'light';
      }
    };

    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, [settings.themeMode]);

  useEffect(() => {
    const updateReady = () => setUpdateAvailable(true);
    const onBefore = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };

    const onInstalled = () => {
      localStorage.setItem('sudoku-master-installed', 'true');
      localStorage.removeItem('sudoku-master-install-dismissed');
      setInstallPrompt(null);
      setIsInstalled(true);
      setInstallReminderOpen(false);
      notify('Sudoku Master is installed.');
    };

    window.addEventListener('sudoku-sw-update', updateReady);
    window.addEventListener('beforeinstallprompt', onBefore);
    window.addEventListener('appinstalled', onInstalled);

    const standalone = Boolean(
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.navigator.standalone
    );

    if (standalone) {
      localStorage.setItem('sudoku-master-installed', 'true');
      setIsInstalled(true);
    }

    return () => {
      window.removeEventListener('sudoku-sw-update', updateReady);
      window.removeEventListener('beforeinstallprompt', onBefore);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [notify]);

  // Unlock audio on the first real user interaction. The AudioContext resume
  // request is made immediately inside the interaction handler for browsers
  // that enforce autoplay restrictions.
  useEffect(() => {
    let unlocked = false;

    const unlock = async () => {
      if (unlocked) return;
      unlocked = true;
      await audio.unlockAudio();
      setAudioUnlocked(true);
    };

    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true });
    window.addEventListener('touchstart', unlock, { once: true, passive: true });

    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('touchstart', unlock);
    };
  }, []);

  // Keep the app's foreground state in sync with browser/tab visibility.
  useEffect(() => {
    const updateForeground = () => setForeground(!document.hidden);
    document.addEventListener('visibilitychange', updateForeground);
    window.addEventListener('focus', updateForeground);
    window.addEventListener('blur', updateForeground);
    return () => {
      document.removeEventListener('visibilitychange', updateForeground);
      window.removeEventListener('focus', updateForeground);
      window.removeEventListener('blur', updateForeground);
    };
  }, []);

  // Start, change or stop background music.
  useEffect(() => {
    if (!ready || !audioUnlocked) return;

    if (
      settings.musicOn &&
      foreground &&
      (screen !== 'game' || !paused)
    ) {
      audio.startMusic(settings.musicStyle);
    } else {
      audio.stopMusic();
    }

    return () => {
      audio.stopMusic();
    };
  }, [
    settings.musicOn,
    settings.musicStyle,
    screen,
    paused,
    foreground,
    ready,
    audioUnlocked
  ]);

  useEffect(() => {
    if (!game || screen !== 'game' || paused || outcome || !foreground) return;

    const id = setTimeout(() => {
      const next = { ...game, elapsed: game.elapsed + 1 };
      setGame(next);

      if (settings.showTimer && next.elapsed >= DIFFICULTIES[next.difficulty].time) {
        setOutcome('TimeUp');
        clearGame().catch(() => {});
        setPaused(true);

        if (settings.vibrationOn && navigator.vibrate) {
          navigator.vibrate(350);
        }
      }
    }, 1000);

    return () => clearTimeout(id);
  }, [game, screen, paused, outcome, settings.showTimer, settings.vibrationOn, foreground]);

  useEffect(() => {
    if (game && ready && !outcome) {
      saveGame(game).catch(() =>
        setErrorMessage('Your saved game could not be written to this browser. Export a backup or check available storage.')
      );
    }
  }, [game, ready, outcome]);

  useEffect(() => {
    return () => clearTimeout(toastTimer.current);
  }, []);

  const updateSettings = async (patch) => {
    const next = { ...settings, ...patch };
    setSettings(next);

    try {
      await saveSettings(next);
    } catch {
      notify('Settings could not be saved on this device.', 'warning');
    }
  };

  const finishIntro = async (takeTour) => {
    setShowIntro(false);
    setIntroSeen(true);
    await markIntroSeen().catch(() => {});

    if (takeTour) {
      setTourIndex(0);
      setScreen('rules');
    } else {
      setScreen('menu');
    }
  };

  const continueAsGuest = async () => {
    try {
      if (supabase) {
        const { error } = await supabase.auth.signOut({ scope: 'local' });
        if (error) throw error;
      }

      setSession(null);
      localStorage.removeItem('sudoku-master-cloud-owner');
      localStorage.setItem('sudoku-master-entry-complete', 'true');
      setEntryComplete(true);
      setModal('');
    } catch (error) {
      notify(error?.message || 'Could not switch to guest mode. Please try again.', 'error');
    }
  };

  const finishInstall = async () => {
    if (!installPrompt) {
      localStorage.setItem('sudoku-master-install-dismissed', 'true');
      setInstallDismissed(true);
      setInstallReminderOpen(false);
      setModal('install-help');
      return;
    }

    try {
      installPrompt.prompt();
      const choice = await installPrompt.userChoice;

      if (choice?.outcome === 'accepted') {
        setIsInstalled(true);
      }
    } catch {
      setModal('install-help');
    }

    setInstallPrompt(null);
    setInstallReminderOpen(false);
  };

  const dismissInstallReminder = () => {
    localStorage.setItem('sudoku-master-install-dismissed', 'true');
    setInstallDismissed(true);
    setInstallReminderOpen(false);
  };

  const startNewGame = async (difficulty, daily = false) => {
    if (generating) return;

    setGenerating(true);
    setModal('');
    setPaused(false);
    setOutcome(null);
    setSelected(-1);
    setNotesMode(false);
    setUndoStack([]);

    await new Promise((resolve) => setTimeout(resolve, 25));

    try {
      const next = makeGame(difficulty, daily);

      setGame(next);
      setScreen('game');

      const updatedStats = { ...stats, started: stats.started + 1 };
      setStats(updatedStats);

      saveStats(updatedStats).catch(() => {});
      await saveGame(next);
    } catch (e) {
      notify('Puzzle generation failed. Please try again.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const snapshot = () => {
    if (!game) return;

    setUndoStack((old) => [
      ...old.slice(-199),
      { values: [...game.values], notes: [...game.notes] }
    ]);
  };

  const clearPeerNotes = (notes, cell, digit) => {
    for (let i = 0; i < 81; i++) {
      if (sees(cell, i)) notes[i] &= ~(1 << digit);
    }
  };

  const finishWin = (g) => {
    setOutcome('Won');
    clearGame().catch(() => {});

    if (settings.soundOn) audio.beep('win');
    if (settings.vibrationOn && navigator.vibrate) navigator.vibrate(220);

    const today = dateKey();
    const firstDaily = g.daily && stats.lastDaily !== g.date;
    const xpGain = DIFFICULTIES[g.difficulty].xp + (firstDaily ? 25 : 0);

    setLastXpGain(xpGain);

    const ratingGain = DIFFICULTIES[g.difficulty].rating + (firstDaily ? 10 : 0);
    const goalCount = (stats.goalDate === today ? stats.goalCount : 0) + 1;

    let next = {
      ...stats,
      solved: stats.solved + 1,
      xp: stats.xp + xpGain,
      rating: stats.rating + ratingGain,
      flawless: stats.flawless + (g.errors === 0 ? 1 : 0),
      goalDate: today,
      goalCount
    };

    const idx = ['Easy', 'Medium', 'Difficult'].indexOf(g.difficulty);
    next.best = [...next.best];

    if (next.best[idx] < 0 || g.elapsed < next.best[idx]) {
      next.best[idx] = g.elapsed;
    }

    if (g.daily) {
      const yesterday = new Date(`${g.date}T12:00:00`);
      yesterday.setDate(yesterday.getDate() - 1);

      const y = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;

      next.streak =
        next.lastDaily === g.date
          ? next.streak
          : next.lastDaily === y
            ? next.streak + 1
            : 1;

      next.lastDaily = g.date;
    }

    setStats(next);
    saveStats(next).catch(() => notify('Your result could not be saved.', 'warning'));
  };

  const commitGame = (next) => {
    setGame(next);

    if (next.values.every((v, i) => v === next.solution[i])) {
      finishWin(next);
    } else {
      const limit = settings.mistakeLimit === -1
        ? DIFFICULTIES[next.difficulty].errors
        : settings.mistakeLimit;

      if (limit > 0 && next.errors >= limit) {
        setOutcome('OutOfLives');
        clearGame().catch(() => {});
        setPaused(true);

        if (settings.vibrationOn && navigator.vibrate) {
          navigator.vibrate(350);
        }
      }
    }
  };

  const enterDigit = (digit) => {
    if (!game || selected < 0 || paused || outcome) return;

    if (game.puzzle[selected] !== 0 || game.values[selected] === game.solution[selected]) {
      return;
    }

    if (notesMode) {
      if (game.values[selected] !== 0) return;

      snapshot();

      const notes = [...game.notes];
      notes[selected] ^= (1 << digit);

      commitGame({ ...game, notes });
      return;
    }

    if (game.values[selected] === digit) return;

    snapshot();

    const values = [...game.values];
    const notes = [...game.notes];

    values[selected] = digit;
    notes[selected] = 0;

    let errors = game.errors;

    if (digit === game.solution[selected]) {
      clearPeerNotes(notes, selected, digit);
      if (settings.soundOn) audio.beep('correct');
    } else {
      errors++;

      if (settings.soundOn) audio.beep('wrong');
      if (settings.vibrationOn && navigator.vibrate) navigator.vibrate(65);
    }

    commitGame({ ...game, values, notes, errors });
  };

  const erase = () => {
    if (
      !game ||
      selected < 0 ||
      paused ||
      outcome ||
      game.puzzle[selected] ||
      game.values[selected] === game.solution[selected] ||
      (!game.values[selected] && !game.notes[selected])
    ) {
      return;
    }

    snapshot();

    const values = [...game.values];
    const notes = [...game.notes];

    values[selected] = 0;
    notes[selected] = 0;

    commitGame({ ...game, values, notes });
  };

  const undo = () => {
    if (!game || paused || outcome || !undoStack.length) return;

    const prev = undoStack[undoStack.length - 1];

    setUndoStack((old) => old.slice(0, -1));

    commitGame({
      ...game,
      values: [...prev.values],
      notes: [...prev.notes]
    });
  };

  const hint = () => {
    if (!game || game.hintsLeft <= 0 || paused || outcome) return;

    let target = selected;

    if (target < 0 || game.values[target] === game.solution[target]) {
      const open = game.values
        .map((v, i) => v !== game.solution[i] ? i : -1)
        .filter((i) => i >= 0);

      if (!open.length) return;

      target = open[Math.floor(Math.random() * open.length)];
    }

    snapshot();

    const values = [...game.values];
    const notes = [...game.notes];

    values[target] = game.solution[target];
    notes[target] = 0;

    clearPeerNotes(notes, target, game.solution[target]);
    setSelected(target);

    commitGame({
      ...game,
      values,
      notes,
      hintsLeft: game.hintsLeft - 1
    });
  };

  const openMenu = () => {
    setPaused(false);

    if (outcome) {
      setOutcome(null);
      setGame(null);
    }

    setScreen('menu');
  };

  const currentStreak = () => {
    if (!stats.lastDaily) return 0;

    const d = new Date(`${stats.lastDaily}T12:00:00`);
    const today = new Date(`${dateKey()}T12:00:00`);
    const delta = Math.round((today - d) / 86400000);

    return delta <= 1 ? stats.streak : 0;
  };

  const dailyProgress = Math.min(
    stats.goalDate === dateKey() ? stats.goalCount : 0,
    settings.dailyGoal
  );

  const exportData = async () => {
    try {
      const data = await exportBackup();

      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json'
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');

      a.href = url;
      a.download = `sudoku-master-backup-${dateKey()}.json`;
      a.click();

      URL.revokeObjectURL(url);
      notify('Backup exported. Keep it somewhere safe.');
    } catch {
      notify('Backup could not be created.', 'error');
    }
  };

  const chooseImport = () => importRef.current?.click();

  const importFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file) return;

    if (file.size > 1024 * 1024) {
      notify('Backup file is too large (1 MB maximum).', 'error');
      return;
    }

    try {
      const payload = JSON.parse(await file.text());
      const data = await importBackup(payload, isValidGame);

      setSettings(data.settings);
      setStats(data.stats);
      setGame(data.game);
      setIntroSeen(data.introSeen);
      setShowIntro(!data.introSeen);
      setScreen(data.game ? 'game' : 'menu');
      setUndoStack([]);

      notify('Backup restored successfully.');
      setModal('');
    } catch (e) {
      notify(e.message || 'That backup could not be imported.', 'error');
    }
  };

  const install = finishInstall;

  if (!ready || !authReady) {
    return <div className="boot-screen">Loading Sudoku Master…</div>;
  }

  if (!entryComplete) {
    return (
      <div className="app-shell entry-shell">
        <div className="ambient-pattern" aria-hidden="true" />
        <main className="screen entry-screen">
          <img className="entry-app-icon" src="/icons/icon-192.png" alt="Sudoku Master app icon" />
          <div className="eyebrow">SUDOKU MASTER</div>
          <h1>Welcome back</h1>
          <p>Sign in to sync your Sudoku progress across devices, or continue as a guest and play on this device.</p>

          <AccountPanel
            session={session}
            recoveryMode={recoveryMode}
            onRecoveryComplete={() => setRecoveryMode(false)}
            onClose={continueAsGuest}
            onSync={syncProgress}
            onSignOut={async () => {
              await supabase.auth.signOut();
              setSession(null);
            }}
          />

          <button className="text-action entry-guest" onClick={continueAsGuest}>
            Continue as guest
          </button>
        </main>
      </div>
    );
  }

  if (window.location.pathname !== '/' && window.location.pathname !== '/index.html') {
    return (
      <main className="not-found">
        <div className="brand-tile">404</div>
        <h1>Page not found</h1>
        <p>That page is not part of Sudoku Master.</p>
        <Button
          primary
          onClick={() => {
            window.history.replaceState({}, '', '/');
            setScreen('menu');
          }}
        >
          Back to Sudoku Master
        </Button>
      </main>
    );
  }

  const maxErrors = game
    ? (settings.mistakeLimit === -1 ? DIFFICULTIES[game.difficulty].errors : settings.mistakeLimit)
    : 0;

  const limit = game && settings.showTimer
    ? DIFFICULTIES[game.difficulty].time
    : 0;

  return (
    <div className="app-shell">
      <div className="ambient-pattern" aria-hidden="true" />

      {!online && (
        <div className="offline-banner" role="status">
          You're offline · Your local game is still available
        </div>
      )}

      {updateAvailable && (
        <div className="offline-banner update-banner" role="status">
          A Sudoku Master update is ready.
          <button onClick={() => window.location.reload()}>Reload now</button>
        </div>
      )}

      {errorMessage && (
        <div className="storage-warning" role="alert">
          Local storage warning: {errorMessage} Your game may not persist until browser storage is available.
        </div>
      )}

      {showIntro ? (
        <Intro onFinish={finishIntro} />
      ) : screen === 'rules' ? (
        <Rules
          key={tourIndex}
          index={tourIndex}
          setIndex={setTourIndex}
          onDone={() => setScreen('menu')}
        />
      ) : screen === 'menu' ? (
        <Menu
          settings={settings}
          stats={stats}
          game={game}
          streak={currentStreak()}
          dailyProgress={dailyProgress}
          onNew={() => setModal('new')}
          onContinue={() => {
            setScreen('game');
            setPaused(false);
          }}
          onDaily={() => startNewGame('Medium', true)}
          onRules={() => {
            setTourIndex(0);
            setScreen('rules');
          }}
          onStats={() => setModal('stats')}
          onAchievements={() => setModal('achievements')}
          onSettings={() => setModal('settings')}
          onAccount={() => setModal('account')}
          accountLabel={session?.user?.email || 'Guest player'}
        />
      ) : (
        <GameScreen
          game={game}
          settings={settings}
          selected={selected}
          setSelected={setSelected}
          notesMode={notesMode}
          setNotesMode={setNotesMode}
          paused={paused}
          outcome={outcome}
          maxErrors={maxErrors}
          limit={limit}
          undoCount={undoStack.length}
          onDigit={enterDigit}
          onUndo={undo}
          onErase={erase}
          onHint={hint}
          onPause={() => setPaused(true)}
          onResume={() => setPaused(false)}
          onNew={() => setModal('new')}
          onDaily={() => startNewGame('Medium', true)}
          onPalette={() => setModal('palette')}
          onSettings={() => setModal('gameSettings')}
          onMenu={openMenu}
        />
      )}

      <Toast toast={toast} />

      {installReminderOpen && !isInstalled && (
        <Modal title="Install Sudoku Master" onClose={dismissInstallReminder}>
          <div className="install-reminder">
            <img src="/icons/icon-192.png" alt="" />
            <p>Keep Sudoku Master on your home screen for quick access and a full-screen app experience.</p>
            <Button primary onClick={install}>Install app</Button>
            <Button onClick={dismissInstallReminder}>Not now</Button>
          </div>
        </Modal>
      )}

      {modal === 'install-help' && (
        <Modal title="Add Sudoku Master to your device" onClose={() => setModal('')}>
          <p className="muted">Your browser did not provide an automatic install prompt. Use its menu instead:</p>
          <ul className="install-steps">
            <li><b>Android / Chrome:</b> tap ⋮ and choose Install app or Add to Home screen.</li>
            <li><b>iPhone / Safari:</b> tap Share and choose Add to Home Screen.</li>
            <li><b>Desktop Chrome / Edge:</b> use the install icon in the address bar or the browser menu.</li>
          </ul>
          <Button primary onClick={() => setModal('')}>Got it</Button>
        </Modal>
      )}

      {(modal === 'account' || modal === 'account-settings') && (
        <Modal
          title="My Account"
          onClose={() => setModal(modal === 'account-settings' ? 'settings' : '')}
        >
          <AccountPanel
            session={session}
            recoveryMode={recoveryMode}
            onRecoveryComplete={() => setRecoveryMode(false)}
            onClose={() => setModal(modal === 'account-settings' ? 'settings' : '')}
            onSync={syncProgress}
            onSignOut={async () => {
              const { error } = await supabase.auth.signOut();
              if (error) throw error;

              setModal('');
              localStorage.removeItem('sudoku-master-entry-complete');
              setEntryComplete(false);

              notify('You have signed out. Your local progress remains on this device.');
            }}
          />
        </Modal>
      )}

      {modal === 'new' && (
        <Modal title="New game" onClose={() => setModal('')}>
          <p className="muted">Choose your challenge. Starting a new puzzle replaces the saved game.</p>

          {Object.entries(DIFFICULTIES).map(([name, d]) => (
            <Button key={name} onClick={() => startNewGame(name)}>
              {name}
              <span className="button-meta">
                {settings.showTimer ? `${d.time / 60} min` : 'No timer'} ·
                {(settings.mistakeLimit === -1 ? d.errors : settings.mistakeLimit) === 0
                  ? 'Unlimited mistakes'
                  : `${settings.mistakeLimit === -1 ? d.errors : settings.mistakeLimit} mistakes`}
              </span>
            </Button>
          ))}

          <Button onClick={() => setModal('')}>Cancel</Button>
        </Modal>
      )}

      {modal === 'palette' && (
        <Modal title="Colours & appearance" onClose={() => setModal('')}>
          <p className="field-label">Colour palette</p>
          <div className="choice-row">
            {PALETTES.map((p) => (
              <button
                key={p}
                className={`choice ${settings.palette === p ? 'selected' : ''}`}
                onClick={() => updateSettings({ palette: p })}
              >
                {p}
              </button>
            ))}
          </div>

          <p className="field-label">Appearance</p>
          <div className="choice-row">
            {THEMES.map((t) => (
              <button
                key={t}
                className={`choice ${settings.themeMode === t ? 'selected' : ''}`}
                onClick={() => updateSettings({ themeMode: t })}
              >
                {t}
              </button>
            ))}
          </div>

          <Button primary onClick={() => setModal('')}>Done</Button>
        </Modal>
      )}

      {(modal === 'settings' || modal === 'gameSettings') && (
        <Modal title="Settings" onClose={() => setModal('')} wide>
          <SettingsPanel
            settings={settings}
            update={updateSettings}
            onAccount={() => setModal('account-settings')}
            accountLabel={session?.user?.email || 'Guest player'}
            showBackToMenu={modal === 'gameSettings'}
            onMenu={() => {
              setModal('');
              openMenu();
            }}
            onRules={() => {
              setModal('');
              setTourIndex(0);
              setScreen('rules');
            }}
            onReplayIntro={() => {
              setModal('');
              setShowIntro(true);
            }}
            onReset={async () => {
              await resetProgress();
              setStats(DEFAULT_STATS);
              setGame(null);
              setOutcome(null);
              setUndoStack([]);
              setScreen('menu');
              setModal('');
              notify('Progress reset. Your settings and player name were kept.');
            }}
            onExport={exportData}
            onImport={chooseImport}
          />
        </Modal>
      )}

      {modal === 'stats' && (
        <Modal title="Profile & stats" onClose={() => setModal('')}>
          <StatsPanel stats={stats} />
        </Modal>
      )}

      {modal === 'achievements' && (
        <Modal title="Achievements" onClose={() => setModal('')}>
          <div className="achievement-list">
            {achievements(stats).map((a) => (
              <div className={`achievement ${a.unlocked ? 'unlocked' : ''}`} key={a.title}>
                <span>{a.unlocked ? '🏆' : '🔒'}</span>
                <div>
                  <b>{a.title}</b>
                  <small>{a.desc}</small>
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}

      {paused && screen === 'game' && !outcome && (
        <Modal title="Game paused" onClose={() => setPaused(false)}>
          <p className="muted">Take a break. Your timer is paused and your progress is saved locally.</p>
          <Button primary onClick={() => setPaused(false)}>Continue</Button>
          <Button onClick={() => {
            setPaused(false);
            setScreen('menu');
          }}>
            Main menu
          </Button>
          <Button onClick={() => {
            setPaused(false);
            setModal('new');
          }}>
            New game
          </Button>
          <Button onClick={() => {
            setPaused(false);
            setModal('gameSettings');
          }}>
            Settings
          </Button>
          <Button onClick={() => {
            setPaused(false);
            setTourIndex(0);
            setScreen('rules');
          }}>
            Rules
          </Button>
        </Modal>
      )}

      {outcome && (
        <Modal
          title={outcome === 'Won' ? 'Puzzle complete!' : outcome === 'TimeUp' ? 'Time is up' : 'Out of lives'}
          onClose={openMenu}
        >
          <div className="outcome-mark">{outcome === 'Won' ? '★' : '↻'}</div>
          <h3>
            {outcome === 'Won'
              ? 'Brilliant work!'
              : outcome === 'TimeUp'
                ? 'The clock ran out.'
                : 'You used all your lives.'}
          </h3>
          {outcome === 'Won' ? (
            <p>You earned {lastXpGain} XP. Keep your daily streak going!</p>
          ) : (
            <p>Your puzzle has ended. Start another challenge when you're ready.</p>
          )}
          <Button primary onClick={openMenu}>Back to menu</Button>
          <Button onClick={() => {
            setOutcome(null);
            setPaused(false);
            setModal('new');
          }}>
            New game
          </Button>
        </Modal>
      )}

      {generating && (
        <div className="generating">
          <div className="spinner" />
          <b>Shuffling a fresh grid…</b>
        </div>
      )}

      <input
        ref={importRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={importFile}
      />

      <footer className="app-footer">Sudoku Master&nbsp;&nbsp; W.A</footer>
    </div>
  );
}

function Intro({ onFinish }) {
  const pages = [
    ['9', 'Welcome to Sudoku Master', 'Fill the grid so every row, column and 3×3 box holds 1 to 9 once. It is all logic, no guessing.'],
    ['6·4·2', 'Lives and time', 'Every wrong number costs a life: 6 on Easy, 4 on Medium and 2 on Difficult. Each level has a clock. Notes and tips are there to help you.'],
    ['✓', 'Learn in two minutes', 'Take a quick hands-on guide to the rules, or jump straight into a puzzle.']
  ];

  const [page, setPage] = useState(0);

  return (
    <section className="intro-screen">
      <div className="intro-mark">{pages[page][0]}</div>
      <div className="eyebrow">SUDOKU MASTER</div>
      <h1>{pages[page][1]}</h1>
      <p>{pages[page][2]}</p>

      <div className="dots">
        {pages.map((_, i) => (
          <span key={i} className={page === i ? 'active' : ''} />
        ))}
      </div>

      <div className="intro-actions">
        <Button onClick={() => onFinish(false)}>
          {page === 2 ? 'Not now' : 'Skip'}
        </Button>
        <Button primary onClick={() => page === 2 ? onFinish(true) : setPage(page + 1)}>
          {page === 2 ? 'Take the tour' : 'Next'}
        </Button>
      </div>
    </section>
  );
}

function Menu({ settings, stats, game, streak, dailyProgress, onNew, onContinue, onDaily, onRules, onStats, onAchievements, onSettings, onAccount, accountLabel }) {
  const level = levelInfo(stats.xp);
  const name = settings.playerName.trim() || 'Player';
  const unlocked = achievements(stats).filter((a) => a.unlocked).length;

  return (
    <main className="screen menu-screen">
      <header className="brand">
        <div className="brand-topline">
          <span />
          <button
            className="profile-icon-button"
            aria-label={`My Account: ${accountLabel}`}
            title="My Account"
            onClick={onAccount}
          >
            <span>{(settings.playerName.trim()[0] || accountLabel[0] || 'P').toUpperCase()}</span>
          </button>
        </div>

        <div className="brand-master">MASTER</div>

        <div className="brand-tiles">
          {'SUDOKU'.split('').map((ch, i) => (
            <span key={i} className={`tile tile-${i % 3}`}>{ch}</span>
          ))}
        </div>

        <p>Think clearly. One square at a time.</p>
      </header>

      <section className="player-card">
        <div className="avatar">{name[0].toUpperCase()}</div>
        <div className="player-info">
          <div className="player-line">
            <b>{name}</b>
            <span>Level {level.level}</span>
          </div>
          <div className="xp-track">
            <i style={{ width: `${(level.into / level.need) * 100}%` }} />
          </div>
          <small>{level.into} / {level.need} XP to level {level.level + 1}</small>
        </div>
      </section>

      <section className="home-stats">
        <Stat value={`🔥 ${streak}`} label="Day streak" />
        <Stat value={stats.rating} label="Solver rating" />
        <Stat value={`${dailyProgress}/${settings.dailyGoal}`} label="Daily goal" />
      </section>

      <div className="menu-actions">
        {game && (
          <Button primary onClick={onContinue}>
            Continue game
            <span className="button-meta">
              {game.daily ? 'DAILY' : game.difficulty.toUpperCase()} · {formatTime(game.elapsed)}
            </span>
          </Button>
        )}

        <Button primary={!game} onClick={onNew}>
          New game <span className="button-meta">Choose difficulty</span>
        </Button>

        <Button onClick={onDaily}>
          Daily challenge <span className="button-meta">A fresh challenge every day</span>
        </Button>

        <div className="menu-two">
          <Button onClick={onRules}>Rules of the game</Button>
          <Button onClick={onAchievements}>
            Achievements <span className="button-meta">{unlocked}/9</span>
          </Button>
        </div>

        <div className="menu-two">
          <Button onClick={onStats}>Profile & stats</Button>
          <Button onClick={onSettings}>Settings</Button>
        </div>
      </div>
    </main>
  );
}

function Stat({ value, label }) {
  return (
    <div className="home-stat">
      <b>{value}</b>
      <small>{label}</small>
    </div>
  );
}

function GameScreen({ game, settings, onDaily, selected, setSelected, notesMode, setNotesMode, paused, outcome, maxErrors, limit, undoCount, onDigit, onUndo, onErase, onHint, onPause, onResume, onNew, onPalette, onSettings, onMenu }) {
  if (!game) {
    return (
      <main className="screen">
        <p>No active game. Return to the menu to start one.</p>
        <Button onClick={onMenu}>Main menu</Button>
      </main>
    );
  }

  const given = game.puzzle.map((v) => v !== 0);
  const selectedValue = selected >= 0 ? game.values[selected] : 0;

  return (
    <main className="screen game-screen">
      <header className="game-top">
        <Button className="small-button" onClick={onNew}>＋ New</Button>

        <div className="top-tools">
          <button className="icon-button" aria-label="Colours" onClick={onPalette}>◐</button>
          <button className="icon-button" aria-label="Daily challenge" onClick={onDaily}>▦</button>
          <button className="icon-button" aria-label={paused ? 'Resume' : 'Pause'} onClick={onPause}>
            {paused ? '▶' : 'Ⅱ'}
          </button>
          <button className="icon-button" aria-label="Settings" onClick={onSettings}>⚙</button>
        </div>
      </header>

      <div className="game-meta">
        <span className="chip">{game.daily ? 'Daily challenge' : game.difficulty}</span>
        <span className={`chip ${maxErrors > 0 && game.errors >= maxErrors - 1 ? 'alert' : ''}`}>
          Errors {game.errors}{maxErrors ? `/${maxErrors}` : ''}
        </span>
        {settings.showTimer && (
          <span className={`chip ${limit && limit - game.elapsed <= 30 ? 'alert' : ''}`}>
            {formatTime(game.elapsed)}{limit ? ` / ${formatTime(limit)}` : ''}
          </span>
        )}
      </div>

      <section className={`board-wrap ${paused ? 'board-hidden' : ''}`} aria-label="Sudoku board">
        <div className="sudoku-board" role="grid" aria-label="9 by 9 Sudoku grid">
          {game.values.map((v, i) => {
            const wrong = v !== 0 && v !== game.solution[i];
            const peer = selected >= 0 && (i === selected || sees(selected, i));
            const same = selectedValue !== 0 && v === selectedValue;

            return (
              <button
                key={i}
                role="gridcell"
                aria-label={`Row ${Math.floor(i / 9) + 1}, column ${i % 9 + 1}, ${v ? `value ${v}` : 'empty'}${given[i] ? ', given' : ''}`}
                aria-selected={selected === i}
                className={`cell ${i % 3 === 2 && i % 9 !== 8 ? 'box-right' : ''} ${Math.floor(i / 9) % 3 === 2 && i < 72 ? 'box-bottom' : ''} ${selected === i ? 'selected' : ''} ${peer && selected !== i ? 'peer' : ''} ${same ? 'same' : ''} ${wrong ? 'wrong' : ''} ${given[i] ? 'given' : ''}`}
                onClick={() => setSelected(i)}
                disabled={paused || outcome}
              >
                {v ? (
                  <span>{v}</span>
                ) : game.notes[i] ? (
                  <span className="notes-grid">
                    {Array.from({ length: 9 }, (_, n) => (
                      <i key={n} className={game.notes[i] & (1 << (n + 1)) ? 'note-on' : ''}>
                        {game.notes[i] & (1 << (n + 1)) ? n + 1 : ''}
                      </i>
                    ))}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {paused && (
          <div className="pause-cover">
            <b>PAUSED</b>
            <Button primary onClick={onResume}>Resume</Button>
          </div>
        )}
      </section>

      <div className="action-row">
        <ToolButton label="Revoke" icon="↶" onClick={onUndo} disabled={!undoCount} />
        <ToolButton label="Rubber" icon="⌫" onClick={onErase} />
        <ToolButton label={notesMode ? 'Note ON' : 'Note'} icon="✎" onClick={() => setNotesMode(!notesMode)} active={notesMode} />
        <ToolButton label={`Tips ${game.hintsLeft}`} icon="✧" onClick={onHint} disabled={game.hintsLeft <= 0} />
      </div>

      <div className="digit-pad">
        {Array.from({ length: 9 }, (_, n) => n + 1).map((d) => {
          const count = game.values.filter((v, i) => v === d && v === game.solution[i]).length;

          return (
            <button key={d} disabled={count >= 9 || paused || outcome} onClick={() => onDigit(d)}>
              <b>{d}</b>
              <small>{9 - count}</small>
            </button>
          );
        })}
      </div>

      <div className="game-bottom">
        <Button onClick={onMenu}>Main menu</Button>
        <span>{game.daily ? 'Daily challenge' : `${game.difficulty} puzzle`}</span>
      </div>
    </main>
  );
}

function ToolButton({ label, icon, onClick, disabled, active }) {
  return (
    <button className={`tool-button ${active ? 'active' : ''}`} onClick={onClick} disabled={disabled}>
      <b>{icon}</b>
      <span>{label}</span>
    </button>
  );
}

function SettingsPanel({ settings, update, showBackToMenu, onMenu, onRules, onReplayIntro, onReset, onExport, onImport, onAccount, accountLabel }) {
  const [name, setName] = useState(settings.playerName);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => setName(settings.playerName), [settings.playerName]);

  return (
    <div className="settings-panel">
      <label className="field-label" htmlFor="player-name">Player name</label>
      <input
        id="player-name"
        maxLength={14}
        value={name}
        onChange={(e) => setName(e.target.value.replace(/[<>\u0000-\u001f]/g, '').slice(0, 14))}
        onBlur={() => update({ playerName: name.trim() })}
        placeholder="Your name"
      />

      <SettingToggle label="Sound effects" value={settings.soundOn} onChange={(v) => update({ soundOn: v })} />
      <SettingToggle label="Vibration" value={settings.vibrationOn} onChange={(v) => update({ vibrationOn: v })} />
      <SettingToggle label="Show timer (also removes time limit when off)" value={settings.showTimer} onChange={(v) => update({ showTimer: v })} />
      <SettingToggle label="Background music" value={settings.musicOn} onChange={(v) => update({ musicOn: v })} />

      <label className="field-label" htmlFor="music-style">Music style</label>
      <select id="music-style" value={settings.musicStyle} onChange={(e) => update({ musicStyle: e.target.value })}>
        {MUSIC_STYLES.map((v) => <option key={v}>{v}</option>)}
      </select>

      <label className="field-label" htmlFor="mistakes">Mistake limit</label>
      <select id="mistakes" value={settings.mistakeLimit} onChange={(e) => update({ mistakeLimit: Number(e.target.value) })}>
        <option value="-1">By level (6 / 4 / 2)</option>
        <option value="3">3 mistakes</option>
        <option value="5">5 mistakes</option>
        <option value="0">Unlimited</option>
      </select>

      <label className="field-label" htmlFor="daily-goal">Daily goal</label>
      <select id="daily-goal" value={settings.dailyGoal} onChange={(e) => update({ dailyGoal: Number(e.target.value) })}>
        <option value="1">1 puzzle</option>
        <option value="2">2 puzzles</option>
        <option value="3">3 puzzles</option>
      </select>

      <label className="field-label">Colour palette</label>
      <div className="choice-row">
        {PALETTES.map((p) => (
          <button key={p} className={`choice ${settings.palette === p ? 'selected' : ''}`} onClick={() => update({ palette: p })}>
            {p}
          </button>
        ))}
      </div>

      <label className="field-label">Appearance</label>
      <div className="choice-row">
        {THEMES.map((t) => (
          <button key={t} className={`choice ${settings.themeMode === t ? 'selected' : ''}`} onClick={() => update({ themeMode: t })}>
            {t}
          </button>
        ))}
      </div>

      <div className="settings-separator" />

      <Button onClick={onAccount}>
        ♙ My Account <span className="button-meta">{accountLabel}</span>
      </Button>
      <Button onClick={onRules}>Rules of the game</Button>
      <Button onClick={onReplayIntro}>Replay intro</Button>
      <Button onClick={onExport}>Export backup (JSON)</Button>
      <Button onClick={onImport}>Import backup (JSON)</Button>

      {showBackToMenu && <Button onClick={onMenu}>Back to menu</Button>}

      <p className="privacy-note">
        Guest progress stays on this device. Sign in under My Account to sync progress across devices when online.
      </p>

      {confirmReset ? (
        <>
          <p className="privacy-note">
            This clears XP, level, streak, achievements, statistics and the saved game. Your settings and player name are kept.
          </p>
          <Button className="danger-button" onClick={onReset}>Confirm reset</Button>
          <Button onClick={() => setConfirmReset(false)}>Cancel</Button>
        </>
      ) : (
        <Button className="danger-button" onClick={() => setConfirmReset(true)}>Reset progress</Button>
      )}
    </div>
  );
}

function SettingToggle({ label, value, onChange }) {
  return (
    <label className="setting-toggle">
      <span>{label}</span>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function StatsPanel({ stats }) {
  const winRate = stats.started ? Math.round(stats.solved / stats.started * 100) : 0;
  const level = levelInfo(stats.xp).level;

  return (
    <div className="stats-grid">
      <Stat value={level} label="Level" />
      <Stat value={stats.rating} label="Solver rating" />
      <Stat value={stats.started} label="Started" />
      <Stat value={stats.solved} label="Solved" />
      <Stat value={`${winRate}%`} label="Win rate" />
      <Stat value={stats.streak} label="Daily streak" />
      <Stat value={stats.xp} label="Total XP" />
      <Stat value={stats.flawless} label="Flawless wins" />

      <div className="best-times">
        <b>Best times</b>
        {['Easy', 'Medium', 'Difficult'].map((d, i) => (
          <div key={d}>
            <span>{d}</span>
            <strong>{stats.best[i] < 0 ? '—' : formatTime(stats.best[i])}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

function Rules({ index, setIndex, onDone }) {
  const solutionText = '534678912672195348198342567859761423426853791713924856961537284287419635345286179';
  const solution = useMemo(() => [...solutionText].map(Number), []);

  const lessons = [
    {
      title: 'Rows',
      body: 'Every row must hold the digits 1 to 9 exactly once. The highlighted row has one empty square. Tap it, then choose the missing number.',
      task: 'place',
      blank: [40],
      target: 40,
      region: Array.from({ length: 9 }, (_, i) => 36 + i),
      expected: 5,
      success: 'Yes! 5 was the only digit missing from that row.'
    },
    {
      title: 'Columns',
      body: 'Columns follow the same rule: 1 to 9, top to bottom, no repeats. Find the number missing from the highlighted column.',
      task: 'place',
      blank: [65],
      target: 65,
      region: Array.from({ length: 9 }, (_, i) => i * 9 + 2),
      expected: 7,
      success: 'Correct, 7. Rows and columns never repeat a digit.'
    },
    {
      title: '3×3 boxes',
      body: 'The grid is cut into nine 3×3 boxes, and each box needs every digit from 1 to 9 once too. Complete the highlighted box.',
      task: 'place',
      blank: [16],
      target: 16,
      region: Array.from({ length: 81 }, (_, i) => i).filter(i => Math.floor(i / 9) < 3 && i % 9 >= 6),
      expected: 4,
      success: 'Correct! Row, column and box all agree now.'
    },
    {
      title: 'Notes',
      body: 'Not sure yet? Pencil in candidates. Tap Note to switch notes on, then tap 3 and 5, the two numbers this row is still missing.',
      task: 'notes',
      blank: [0, 1],
      target: 0,
      region: Array.from({ length: 9 }, (_, i) => i),
      success: 'Nice pencil work. Notes clear on their own once you place a number nearby.'
    },
    {
      title: 'Mistakes',
      body: 'Lives depend on the level: 6 on Easy, 4 on Medium and 2 on Difficult. Wrong numbers turn red and add to the Error counter. Try it: pick a number that does NOT belong in the pulsing square.',
      task: 'wrong',
      blank: [20],
      target: 20,
      region: Array.from({ length: 9 }, (_, i) => 18 + i),
      success: 'Ouch, that’s a mistake. It turned red and the Error counter went up. Run out of lives and the game ends.'
    },
    {
      title: 'Rubber',
      body: 'Wrong number on the board? Select it and tap Rubber to wipe it away.',
      task: 'erase',
      blank: [20],
      prefill: { 20: 3 },
      target: 20,
      region: Array.from({ length: 9 }, (_, i) => 18 + i),
      success: 'Gone. The square is empty again, ready for another try.'
    },
    {
      title: 'Revoke',
      body: 'Placed something by accident? Revoke takes back your last move. Put any number in the square, then tap Revoke.',
      task: 'undo',
      blank: [40],
      target: 40,
      region: Array.from({ length: 9 }, (_, i) => 36 + i),
      success: 'Undone! Revoke can step back through many moves.'
    },
    {
      title: 'Tips',
      body: 'Really stuck? Tips fills the selected square with the right number. You get 3 per game, so use them wisely. Tap Tips now.',
      task: 'hint',
      blank: [65],
      target: 65,
      region: Array.from({ length: 9 }, (_, i) => i * 9 + 2),
      success: 'Filled in for you. In a real game the counter shows how many Tips are left.'
    },
    {
      title: 'You’re ready',
      body: 'Fill the grid so every row, column and 3×3 box holds 1 to 9 once. Beat the clock (15, 10 or 5 minutes on Easy, Medium and Difficult), stay under the mistake limit (6, 4 or 2), and use Notes for the tough spots. Win games to earn XP, level up and keep your Daily challenge streak alive.',
      task: 'info',
      blank: [],
      target: -1,
      region: [],
      success: ''
    }
  ];

  const lesson = lessons[index];

  const [values, setValues] = useState(() =>
    solution.map((v, i) => lesson.blank.includes(i) ? (lesson.prefill?.[i] || 0) : v)
  );

  const [notes, setNotes] = useState(() => Array(81).fill(0));
  const [selected, setSelected] = useState(lesson.target);
  const [notesOn, setNotesOn] = useState(false);
  const [done, setDone] = useState(lesson.task === 'info');
  const [feedback, setFeedback] = useState('');
  const [errors, setErrors] = useState(0);
  const [history, setHistory] = useState([]);

  const given = useMemo(
    () => Array.from({ length: 81 }, (_, i) => !lesson.blank.includes(i)),
    [index]
  );

  const push = () => {
    setHistory((old) => [
      ...old.slice(-30),
      { values: [...values], notes: [...notes] }
    ]);
  };

  const finish = (message) => {
    setDone(true);
    setFeedback(message);
  };

  const place = (digit) => {
    const cell = selected;

    if (cell < 0 || given[cell]) {
      setFeedback('Tap one of the empty squares first.');
      return;
    }

    if (notesOn) {
      if (values[cell] !== 0) {
        setFeedback('Erase the number first, then add notes.');
        return;
      }

      const next = [...notes];
      next[cell] ^= (1 << digit);
      setNotes(next);

      if (lesson.task === 'notes' && cell === lesson.target) {
        const want = (1 << 3) | (1 << 5);

        if (next[cell] === want) {
          finish(lesson.success);
        } else {
          setFeedback(
            `Pencilled: ${Array.from({ length: 9 }, (_, i) => i + 1)
              .filter(d => next[cell] & (1 << d))
              .join(', ') || 'nothing yet'}. You want exactly 3 and 5.`
          );
        }
      }

      return;
    }

    if (lesson.task === 'notes') {
      setFeedback('Switch Note on first, then tap 3 and 5.');
      return;
    }

    if (lesson.task === 'hint') {
      setFeedback('Try the Tips button instead. It fills the square for you.');
      return;
    }

    if (lesson.task === 'erase') {
      setFeedback('Use the Rubber button to wipe the wrong number.');
      return;
    }

    if (lesson.task === 'wrong') {
      if (digit === solution[cell]) {
        setFeedback('That one is actually right! Pick a different number to see what a mistake looks like.');
        return;
      }

      push();

      const next = [...values];
      next[cell] = digit;

      setValues(next);
      setErrors((n) => n + 1);
      finish(lesson.success);
      return;
    }

    if (lesson.task === 'undo') {
      push();

      const next = [...values];
      next[cell] = digit;

      setValues(next);
      setFeedback('Placed. Now tap Revoke to take it back.');
      return;
    }

    if (lesson.task === 'place') {
      push();

      const next = [...values];
      next[cell] = digit;

      setValues(next);

      if (digit === lesson.expected) {
        finish(lesson.success);
      } else {
        const clash = lesson.region.some(i => i !== cell && next[i] === digit);

        setFeedback(
          clash
            ? `Not quite. ${digit} is already in the highlighted area. Look for the digit that is missing.`
            : 'Not quite, try another number.'
        );
      }
    }
  };

  const erase = () => {
    if (selected < 0 || given[selected] || (!values[selected] && !notes[selected])) {
      setFeedback('Nothing to erase here.');
      return;
    }

    push();

    const v = [...values];
    const n = [...notes];

    v[selected] = 0;
    n[selected] = 0;

    setValues(v);
    setNotes(n);

    if (lesson.task === 'erase' && selected === lesson.target) {
      finish(lesson.success);
    }
  };

  const undo = () => {
    if (!history.length) {
      setFeedback('Nothing to revoke yet. Place a number first.');
      return;
    }

    const last = history[history.length - 1];

    setHistory((old) => old.slice(0, -1));
    setValues(last.values);
    setNotes(last.notes);

    if (lesson.task === 'undo') {
      finish(lesson.success);
    }
  };

  const hint = () => {
    if (lesson.task !== 'hint') {
      setFeedback('Tips are introduced in the Tips lesson.');
      return;
    }

    const cell = lesson.target;
    const next = [...values];

    next[cell] = solution[cell];
    setValues(next);
    finish(lesson.success);
  };

  const region = new Set(lesson.region);

  return (
    <main className="screen rules-screen">
      <div className="rules-head">
        <Button onClick={onDone}>← Back</Button>
        <span>HOW TO PLAY · {index + 1}/{lessons.length}</span>
      </div>

      <div className="lesson-number">{String(index + 1).padStart(2, '0')}</div>
      <h1>{lesson.title}</h1>
      <p>{lesson.body}</p>

      {lesson.task !== 'info' && (
        <>
          <section className="lesson-board">
            <div className="sudoku-board mini-interactive" role="grid" aria-label="Interactive tutorial Sudoku board">
              {values.map((v, i) => (
                <button
                  key={i}
                  className={`cell ${i % 3 === 2 && i % 9 !== 8 ? 'box-right' : ''} ${Math.floor(i / 9) % 3 === 2 && i < 72 ? 'box-bottom' : ''} ${selected === i ? 'selected' : ''} ${region.has(i) && selected !== i ? 'peer' : ''} ${lesson.task === 'wrong' && i === lesson.target && v !== solution[i] ? 'wrong' : ''}`}
                  onClick={() => setSelected(i)}
                  aria-label={`Row ${Math.floor(i / 9) + 1}, column ${i % 9 + 1}, ${v || 'empty'}`}
                >
                  {v || (
                    notes[i] ? (
                      <span className="notes-grid">
                        {Array.from({ length: 9 }, (_, n) => (
                          <i key={n} className={notes[i] & (1 << (n + 1)) ? 'note-on' : ''}>
                            {notes[i] & (1 << (n + 1)) ? n + 1 : ''}
                          </i>
                        ))}
                      </span>
                    ) : ''
                  )}
                </button>
              ))}
            </div>
          </section>

          <div className="lesson-feedback" role="status">
            {feedback || (done ? 'Step complete.' : 'Tap the highlighted empty square, then use the controls below.')}
          </div>

          <div className="action-row">
            <ToolButton label="Revoke" icon="↶" onClick={undo} disabled={!history.length} />
            <ToolButton label="Rubber" icon="⌫" onClick={erase} />
            <ToolButton label={notesOn ? 'Note ON' : 'Note'} icon="✎" onClick={() => setNotesOn(!notesOn)} active={notesOn} />
            <ToolButton label="Tips" icon="✧" onClick={hint} />
          </div>

          <div className="digit-pad">
            {Array.from({ length: 9 }, (_, n) => n + 1).map((d) => (
              <button key={d} onClick={() => place(d)}>
                <b>{d}</b>
              </button>
            ))}
          </div>
        </>
      )}

      <div className="lesson-dots">
        {lessons.map((_, i) => (
          <i key={i} className={i === index ? 'active' : ''} />
        ))}
      </div>

      <div className="lesson-actions">
        <Button disabled={index === 0} onClick={() => setIndex(index - 1)}>Back</Button>

        {done ? (
          <Button primary onClick={() => index === lessons.length - 1 ? onDone() : setIndex(index + 1)}>
            {index === lessons.length - 1 ? 'Start playing' : 'Next'}
          </Button>
        ) : (
          <Button onClick={() => setIndex(index + 1)}>Skip step</Button>
        )}
      </div>
    </main>
  );
}
