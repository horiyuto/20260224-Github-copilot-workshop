(() => {
  'use strict';

  // --- 定数 ---
  const WORK_MINUTES = 25;
  const BREAK_MINUTES = 5;
  const WORK_SECONDS = WORK_MINUTES * 60;
  const BREAK_SECONDS = BREAK_MINUTES * 60;
  const CIRCUMFERENCE = 2 * Math.PI * 90; // SVG circle r=90

  const POMODOROS_PER_SET = 4;

  // --- 状態 ---
  let totalSeconds = WORK_SECONDS;
  let remainingSeconds = WORK_SECONDS;
  let isRunning = false;
  let isBreak = false;
  let timerId = null;
  let currentSession = 0; // 0-3 (現在のポモドーロ番号)

  // 統計（localStorage で永続化、日付でリセット）
  const STATS_KEY = 'pomodoro_stats';

  function getTodayKey() {
    return new Date().toISOString().slice(0, 10);
  }

  function loadStats() {
    try {
      const raw = localStorage.getItem(STATS_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        if (data.date === getTodayKey()) return data;
      }
    } catch { /* ignore */ }
    return { date: getTodayKey(), completed: 0, focusSeconds: 0 };
  }

  function saveStats(stats) {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  }

  // --- DOM 要素 ---
  const phaseLabel = document.getElementById('phaseLabel');
  const timerDisplay = document.getElementById('timerDisplay');
  const progressRing = document.getElementById('progressRing');
  const startStopBtn = document.getElementById('startStopBtn');
  const resetBtn = document.getElementById('resetBtn');
  const completedCount = document.getElementById('completedCount');
  const focusTime = document.getElementById('focusTime');
  const workTab = document.getElementById('workTab');
  const breakTab = document.getElementById('breakTab');
  const skipBtn = document.getElementById('skipBtn');
  const sessionDots = document.querySelectorAll('.session-dot');

  // --- 表示更新 ---
  function formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function formatFocusTime(totalSec) {
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    if (h > 0) return `${h}時間${m}分`;
    return `${m}分`;
  }

  function updateDisplay() {
    timerDisplay.textContent = formatTime(remainingSeconds);

    // プログレスリング: 残り時間に応じて dashoffset を計算
    const progress = remainingSeconds / totalSeconds;
    const offset = CIRCUMFERENCE * (1 - progress);
    progressRing.style.strokeDashoffset = offset;

    // フェーズラベル
    phaseLabel.textContent = isBreak ? '休憩中' : '作業中';
    phaseLabel.className = 'phase-label' + (isBreak ? ' break' : '');

    // プログレスリングの色
    progressRing.style.stroke = isBreak ? '#00b894' : '#6c5ce7';

    // モードタブ
    workTab.classList.toggle('active', !isBreak);
    breakTab.classList.toggle('active', isBreak);

    // スキップ・リセットボタンの色切替
    const outlineBtns = [resetBtn, skipBtn];
    outlineBtns.forEach(btn => {
      btn.classList.toggle('break-mode', isBreak);
    });

    // セッションインジケーター
    updateSessionDots();

    // ボタン
    if (isRunning) {
      startStopBtn.textContent = '停止';
      startStopBtn.classList.add('running');
    } else {
      startStopBtn.textContent = '開始';
      startStopBtn.classList.remove('running');
    }
  }

  function updateStats() {
    const stats = loadStats();
    completedCount.textContent = stats.completed;
    focusTime.textContent = formatFocusTime(stats.focusSeconds);
  }

  function updateSessionDots() {
    sessionDots.forEach((dot, i) => {
      dot.classList.remove('completed', 'current');
      if (i < currentSession) {
        dot.classList.add('completed');
      } else if (i === currentSession && !isBreak) {
        dot.classList.add('current');
      }
    });
  }

  // --- 通知 ---
  function requestNotificationPermission() {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }

  function sendNotification(title, body) {
    // ブラウザ通知
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body, icon: '/static/favicon.ico' });
    }

    // サウンド通知（Web Audio API）
    playNotificationSound();
  }

  function playNotificationSound() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      // ビープ音を生成
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);

      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.5);

      // 2回目のビープ
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(1046, ctx.currentTime + 0.6);
      gain2.gain.setValueAtTime(0.3, ctx.currentTime + 0.6);
      gain2.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 1.1);
      osc2.start(ctx.currentTime + 0.6);
      osc2.stop(ctx.currentTime + 1.1);
    } catch { /* Audio API unavailable */ }
  }

  // --- タイマーロジック ---
  function tick() {
    remainingSeconds--;

    if (remainingSeconds <= 0) {
      clearInterval(timerId);
      timerId = null;
      isRunning = false;

      if (!isBreak) {
        // 作業完了 → 統計更新
        const stats = loadStats();
        stats.completed++;
        stats.focusSeconds += WORK_SECONDS;
        saveStats(stats);
        updateStats();

        // セッション進行
        currentSession++;
        if (currentSession >= POMODOROS_PER_SET) {
          currentSession = 0;
        }

        sendNotification('🍅 ポモドーロ完了！', '休憩を取りましょう（5分）');

        // 休憩フェーズへ
        isBreak = true;
        totalSeconds = BREAK_SECONDS;
        remainingSeconds = BREAK_SECONDS;
      } else {
        // 休憩完了 → 作業フェーズへ
        sendNotification('⏰ 休憩終了！', '作業を再開しましょう（25分）');

        isBreak = false;
        totalSeconds = WORK_SECONDS;
        remainingSeconds = WORK_SECONDS;
      }

      updateDisplay();
      return;
    }

    updateDisplay();
  }

  function startTimer() {
    if (isRunning) return;
    isRunning = true;
    requestNotificationPermission();
    timerId = setInterval(tick, 1000);
    updateDisplay();
  }

  function stopTimer() {
    if (!isRunning) return;
    isRunning = false;
    clearInterval(timerId);
    timerId = null;
    updateDisplay();
  }

  function resetTimer() {
    stopTimer();
    isBreak = false;
    totalSeconds = WORK_SECONDS;
    remainingSeconds = WORK_SECONDS;
    updateDisplay();
  }

  // --- イベント ---
  startStopBtn.addEventListener('click', () => {
    if (isRunning) {
      stopTimer();
    } else {
      startTimer();
    }
  });

  resetBtn.addEventListener('click', resetTimer);

  // モードタブ切替
  workTab.addEventListener('click', () => {
    stopTimer();
    isBreak = false;
    totalSeconds = WORK_SECONDS;
    remainingSeconds = WORK_SECONDS;
    updateDisplay();
  });

  breakTab.addEventListener('click', () => {
    stopTimer();
    isBreak = true;
    totalSeconds = BREAK_SECONDS;
    remainingSeconds = BREAK_SECONDS;
    updateDisplay();
  });

  // スキップボタン
  skipBtn.addEventListener('click', () => {
    stopTimer();
    if (!isBreak) {
      // 作業→休憩（完了としてカウントしない）
      isBreak = true;
      totalSeconds = BREAK_SECONDS;
      remainingSeconds = BREAK_SECONDS;
    } else {
      // 休憩→作業
      isBreak = false;
      totalSeconds = WORK_SECONDS;
      remainingSeconds = WORK_SECONDS;
    }
    updateDisplay();
  });

  // --- 初期化 ---
  updateDisplay();
  updateStats();
})();
