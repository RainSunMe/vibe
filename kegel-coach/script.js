const dom = {
  phaseText: document.getElementById('phaseText'),
  countText: document.getElementById('countText'),
  timerText: document.getElementById('timerText'),
  startPauseBtn: document.getElementById('startPauseBtn'),
  resetBtn: document.getElementById('resetBtn'),
  settingsForm: document.getElementById('settingsForm'),

  repsInput: document.getElementById('repsInput'),
  setsInput: document.getElementById('setsInput'),
  holdInput: document.getElementById('holdInput'),
  relaxInput: document.getElementById('relaxInput'),
  restInput: document.getElementById('restInput'),
  countdownToggle: document.getElementById('countdownToggle'),
  soundToggle: document.getElementById('soundToggle'),

  summaryText: document.getElementById('summaryText'),
  ringFg: document.querySelector('.ring-fg'),
};

const CIRCUMFERENCE = 2 * Math.PI * 52; // r=52, matches CSS

/** @typedef {'idle'|'running'|'paused'|'done'} AppState */
/** @typedef {'idle'|'countdown'|'hold'|'relax'|'rest'|'complete'} Phase */

let appState = /** @type {AppState} */ ('idle');
let phase = /** @type {Phase} */ ('idle');

let rafId = 0;
let phaseStartMs = 0;
let phaseDurationMs = 0;
let phaseRemainingMs = 0;
let pausedElapsedMs = 0;

let repIndex = 0; // 0-based within set
let setIndex = 0; // 0-based

let audioCtx = null;

function clampInt(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  const int = Math.trunc(num);
  if (int < min) return min;
  if (int > max) return max;
  return int;
}

function getSettings() {
  const reps = clampInt(dom.repsInput.value, 1, 60, 10);
  const sets = clampInt(dom.setsInput.value, 1, 10, 1);
  const holdSec = clampInt(dom.holdInput.value, 1, 20, 3);
  const relaxSec = clampInt(dom.relaxInput.value, 1, 20, 3);
  const restSec = clampInt(dom.restInput.value, 0, 120, 20);
  const useCountdown = Boolean(dom.countdownToggle.checked);
  const useSound = Boolean(dom.soundToggle.checked);

  return { reps, sets, holdSec, relaxSec, restSec, useCountdown, useSound };
}

function fmtMMSS(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function setRingProgress(fraction) {
  const f = Math.max(0, Math.min(1, fraction));
  const offset = CIRCUMFERENCE * (1 - f);
  dom.ringFg.style.strokeDasharray = String(CIRCUMFERENCE);
  dom.ringFg.style.strokeDashoffset = String(offset);
}

function setPulse(value) {
  document.documentElement.style.setProperty('--pulse', String(value));
}

function setPhaseUI(nextPhase, info = '') {
  phase = nextPhase;

  const { reps, sets } = getSettings();
  const repHuman = Math.min(reps, repIndex + 1);
  const setHuman = Math.min(sets, setIndex + 1);

  let phaseLabel = '就绪';
  let color = 'var(--primary)';
  let pulse = 1;

  if (nextPhase === 'idle') {
    phaseLabel = '就绪';
    color = 'var(--primary)';
    pulse = 1;
  } else if (nextPhase === 'countdown') {
    phaseLabel = '准备开始';
    color = 'var(--warn)';
    pulse = 1.02;
  } else if (nextPhase === 'hold') {
    phaseLabel = '收缩（提）';
    color = 'var(--good)';
  } else if (nextPhase === 'relax') {
    phaseLabel = '放松（松）';
    color = 'var(--primary)';
  } else if (nextPhase === 'rest') {
    phaseLabel = '组间休息';
    color = 'var(--warn)';
    pulse = 0.98;
  } else if (nextPhase === 'complete') {
    phaseLabel = '完成';
    color = 'var(--good)';
    pulse = 1;
  }

  dom.phaseText.textContent = info ? `${phaseLabel} · ${info}` : phaseLabel;
  if (nextPhase === 'idle') {
    dom.countText.textContent = '—';
  } else if (nextPhase === 'complete') {
    dom.countText.textContent = '本次训练完成';
  } else {
    dom.countText.textContent = `第 ${setHuman}/${sets} 组 · 第 ${repHuman}/${reps} 次`;
  }
  dom.ringFg.style.stroke = color;
  setPulse(pulse);
}

function computeTotalSeconds(settings) {
  const perRep = settings.holdSec + settings.relaxSec;
  const perSet = settings.reps * perRep;
  const restBetweenSets = Math.max(0, settings.sets - 1) * settings.restSec;
  const countdown = settings.useCountdown ? 3 : 0;
  return countdown + settings.sets * perSet + restBetweenSets;
}

function updateSummary() {
  const settings = getSettings();
  const total = computeTotalSeconds(settings);
  dom.summaryText.textContent = `预计时长：${fmtMMSS(total)}（约 ${total} 秒）`;
}

function beep(freq = 880, ms = 90, gain = 0.04) {
  const { useSound } = getSettings();
  if (!useSound) return;

  try {
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioContext();
    }

    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.value = freq;
    g.gain.value = gain;

    osc.connect(g);
    g.connect(audioCtx.destination);

    const now = audioCtx.currentTime;
    osc.start(now);
    osc.stop(now + ms / 1000);
  } catch {
    // Ignore audio errors (autoplay restrictions, etc.)
  }
}

function startPhase(nextPhase, durationMs) {
  phase = nextPhase;
  phaseDurationMs = Math.max(1, durationMs);
  phaseStartMs = performance.now();
  phaseRemainingMs = phaseDurationMs;
  setRingProgress(0);

  if (nextPhase === 'hold') beep(880);
  if (nextPhase === 'relax') beep(660);
  if (nextPhase === 'rest') beep(520, 120);

  tick();
}

function nextStep() {
  const settings = getSettings();

  // Done?
  if (setIndex >= settings.sets) {
    appState = 'done';
    setPhaseUI('complete');
    setRingProgress(1);
    dom.timerText.textContent = '00:00';
    dom.startPauseBtn.textContent = '再来一次';
    return;
  }

  // Within a set
  if (repIndex < settings.reps) {
    if (phase === 'hold') {
      setPhaseUI('relax');
      startPhase('relax', settings.relaxSec * 1000);
      return;
    }

    // When starting a rep, or after relax finishes
    setPhaseUI('hold');
    startPhase('hold', settings.holdSec * 1000);
    return;
  }

  // End of set -> rest if more sets remain
  if (setIndex < settings.sets - 1) {
    setPhaseUI('rest');
    startPhase('rest', settings.restSec * 1000);
    return;
  }

  // Otherwise move to done
  setIndex = settings.sets;
  nextStep();
}

function finishCurrentPhaseAndAdvance() {
  const settings = getSettings();

  if (phase === 'countdown') {
    repIndex = 0;
    setIndex = 0;
    phase = 'relax';
    nextStep();
    return;
  }

  if (phase === 'hold') {
    // nextStep will switch to relax
    nextStep();
    return;
  }

  if (phase === 'relax') {
    // Relax finished => count a rep, then continue
    repIndex += 1;
    if (repIndex >= settings.reps) {
      // finish set
      setIndex += 1;
      repIndex = 0;
    }
    nextStep();
    return;
  }

  if (phase === 'rest') {
    // start next set
    repIndex = 0;
    nextStep();
    return;
  }
}

function tick() {
  if (appState !== 'running') return;

  const now = performance.now();
  const elapsed = now - phaseStartMs;
  const remaining = Math.max(0, phaseDurationMs - elapsed);

  phaseRemainingMs = remaining;

  const frac = Math.min(1, elapsed / phaseDurationMs);
  setRingProgress(frac);

  // Phase timer display
  const secondsLeft = Math.ceil(remaining / 1000);
  dom.timerText.textContent = fmtMMSS(secondsLeft);

  // Phase-specific animation
  if (phase === 'hold') {
    // ease-out expand
    const eased = 1 - Math.pow(1 - frac, 2);
    setPulse(1 + eased * 0.18);
  } else if (phase === 'relax') {
    // ease-in contract
    const eased = Math.pow(frac, 2);
    setPulse(1.18 - eased * 0.18);
  } else if (phase === 'rest') {
    setPulse(0.98);
  } else if (phase === 'countdown') {
    setPulse(1.02);
    setPhaseUI('countdown', `${secondsLeft}s`);
  }

  if (remaining <= 0) {
    setRingProgress(1);
    finishCurrentPhaseAndAdvance();
    return;
  }

  rafId = requestAnimationFrame(tick);
}

function startWorkout() {
  updateSummary();
  appState = 'running';
  dom.startPauseBtn.textContent = '暂停';
  dom.settingsForm.classList.add('disabled');

  const settings = getSettings();

  repIndex = 0;
  setIndex = 0;

  if (settings.useCountdown) {
    setPhaseUI('countdown', '3s');
    startPhase('countdown', 3000);
  } else {
    phase = 'relax';
    nextStep();
  }
}

function pauseWorkout() {
  if (appState !== 'running') return;
  appState = 'paused';
  dom.startPauseBtn.textContent = '继续';
  if (rafId) cancelAnimationFrame(rafId);
  rafId = 0;
  pausedElapsedMs = Math.max(0, phaseDurationMs - phaseRemainingMs);
  setRingProgress(1 - phaseRemainingMs / phaseDurationMs);
  if (!dom.phaseText.textContent.includes('（已暂停）')) {
    dom.phaseText.textContent = `${dom.phaseText.textContent}（已暂停）`;
  }
}

function resumeWorkout() {
  if (appState !== 'paused') return;
  appState = 'running';
  dom.startPauseBtn.textContent = '暂停';

  // Restore progress & timing
  phaseStartMs = performance.now() - pausedElapsedMs;
  pausedElapsedMs = 0;

  // Restore UI label without “已暂停”尾巴（tick 会补充倒计时信息）
  setPhaseUI(phase);

  tick();
}

function resetWorkout() {
  appState = 'idle';
  phase = 'idle';

  repIndex = 0;
  setIndex = 0;

  if (rafId) cancelAnimationFrame(rafId);
  rafId = 0;

  phaseStartMs = 0;
  phaseDurationMs = 0;
  phaseRemainingMs = 0;

  dom.startPauseBtn.textContent = '开始';
  dom.timerText.textContent = '00:00';
  setPhaseUI('idle');
  setRingProgress(0);
  setPulse(1);

  dom.settingsForm.classList.remove('disabled');
  updateSummary();
}

function onStartPauseClick() {
  if (appState === 'idle') {
    resetWorkout();
    startWorkout();
    return;
  }

  if (appState === 'done') {
    resetWorkout();
    startWorkout();
    return;
  }

  if (appState === 'running') {
    pauseWorkout();
    return;
  }

  if (appState === 'paused') {
    resumeWorkout();
  }
}

// --- wire up ---

dom.startPauseBtn.addEventListener('click', onStartPauseClick);
dom.resetBtn.addEventListener('click', resetWorkout);

dom.settingsForm.addEventListener('input', () => {
  if (appState !== 'idle' && appState !== 'done') return;
  updateSummary();
});

// Initialize
updateSummary();
resetWorkout();
