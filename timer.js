'use strict';

const minute = 60_000;
const minutesPerHour = 60;
const minutesPerDay = 24 * minutesPerHour;
const dialIncrement = 5;
const sessionKey = 'visual-timer-state';
const dial = document.querySelector('.dial');
const dialMarks = dial.querySelector('.dial-marks');
const dialTooltip = dial.querySelector('.dial-tooltip');
const remainingOutput = document.querySelector('#remaining');
const status = document.querySelector('#status');
const indicator = document.querySelector('#status-indicator');
const start = document.querySelector('#start');
const reset = document.querySelector('#reset');
const announcement = document.querySelector('#announcement');
const viewSwitch = document.querySelector('#view-switch');
const duration = document.querySelector('#duration');
const minutes = document.querySelector('#minutes');
const seconds = document.querySelector('#seconds');
const error = document.querySelector('#error');

let configured = 20 * minute;
let remaining = configured;
let scaleMinutes = minutesPerHour;
let deadline = null;
let interval = null;
let state = 'ready';

function addMark(angle, radius, className, label = '') {
  const mark = document.createElement('span');
  mark.className = className;
  mark.textContent = label;
  mark.style.left = `${50 - radius * Math.sin(angle)}%`;
  mark.style.top = `${50 - radius * Math.cos(angle)}%`;
  dialMarks.append(mark);
}

function scaleLabel(mark) {
  if (scaleMinutes <= minutesPerHour) return String(mark);

  const hours = Math.floor(mark / minutesPerHour);
  const minutesLeft = mark % minutesPerHour;
  if (hours === 0) return `${minutesLeft}m`;
  if (minutesLeft === 0) return `${hours}h`;
  return `${hours}h ${minutesLeft}m`;
}

function scaleSpacing() {
  if (scaleMinutes <= minutesPerHour) return { tickStep: 1, labelStep: 5 };
  if (scaleMinutes <= 90) return { tickStep: 5, labelStep: 15 };
  if (scaleMinutes <= 180) return { tickStep: 10, labelStep: 30 };
  if (scaleMinutes <= 480) return { tickStep: 15, labelStep: 60 };
  return { tickStep: 30, labelStep: 120 };
}

function renderScale() {
  dialMarks.replaceChildren();
  const { tickStep, labelStep } = scaleSpacing();

  addMark(0, 50, 'tick major');
  addMark(0, 56, 'number', scaleLabel(scaleMinutes));

  for (let mark = tickStep; mark <= scaleMinutes - tickStep / 2; mark += tickStep) {
    const angle = mark * 2 * Math.PI / scaleMinutes;
    const labelled = mark % labelStep === 0 && scaleMinutes - mark >= labelStep / 2;
    addMark(angle, 50, labelled ? 'tick major' : 'tick');
    if (labelled) addMark(angle, 56, 'number', scaleLabel(mark));
  }
}

function renderTime(animate = false) {
  dial.classList.toggle('is-adjusting', animate);
  const filledFraction = Math.min(1, remaining / (scaleMinutes * minute));
  dial.style.setProperty('--empty', `${360 * (1 - filledFraction)}deg`);
  const wholeSeconds = Math.ceil(remaining / 1000);
  const text = `${Math.floor(wholeSeconds / 60)} min ${wholeSeconds % 60} sec remaining`;
  if (remainingOutput.textContent === text) return;

  remainingOutput.textContent = text;
  const hours = Math.floor(wholeSeconds / 3600);
  const minutesPart = Math.floor(wholeSeconds / 60) % 60;
  const secondsPart = wholeSeconds % 60;
  dialTooltip.textContent = [hours, minutesPart, secondsPart]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}

function saveTimer() {
  try {
    sessionStorage.setItem(sessionKey, JSON.stringify({
      configured,
      remaining,
      deadline,
      state,
      compact: duration.inert
    }));
  } catch {
    // The timer also runs when browser storage is unavailable.
  }
}

function setState(next) {
  state = next;
  const statusLabel = { ready: 'Ready', running: 'Running', paused: 'Paused', finished: 'Time is up' }[state];
  indicator.dataset.state = state;
  status.textContent = statusLabel;
  indicator.setAttribute('aria-label', statusLabel);
  indicator.title = statusLabel;
  announcement.textContent = statusLabel;
  const action = { ready: 'Start', running: 'Pause', paused: 'Resume', finished: 'Start' }[state];
  start.setAttribute('aria-label', action);
  start.title = action;
  start.classList.toggle('shows-pause', state === 'running');
  saveTimer();
}

function stopClock() {
  clearInterval(interval);
  interval = null;
  deadline = null;
}

function tick() {
  if (deadline === null) return;
  remaining = Math.max(0, deadline - Date.now());
  renderTime();
  if (remaining === 0) {
    stopClock();
    setState('finished');
  }
}

function resetTimer() {
  stopClock();
  remaining = configured;
  renderTime(true);
  setState('ready');
}

function setConfiguredDuration(value) {
  configured = value;
  const roundedMinutes = Math.ceil(value / (dialIncrement * minute)) * dialIncrement;
  const nextScale = Math.max(minutesPerHour, roundedMinutes);
  if (nextScale !== scaleMinutes) {
    scaleMinutes = nextScale;
    renderScale();
  }
  minutes.value = Math.floor(value / minute);
  seconds.value = (value % minute) / 1000;
}

function applyDuration(value) {
  setConfiguredDuration(value);
  error.hidden = true;
  resetTimer();
}

function startClock(endTime) {
  deadline = endTime;
  setState('running');
  tick();
  if (state === 'running') interval = setInterval(tick, 125);
}

function toggleTimer() {
  if (state === 'running') {
    tick();
    if (state === 'finished') return;
    stopClock();
    setState('paused');
    return;
  }

  if (state === 'finished') remaining = configured;
  startClock(Date.now() + remaining);
}

start.addEventListener('click', toggleTimer);
reset.addEventListener('click', resetTimer);
document.addEventListener('visibilitychange', tick);
window.addEventListener('pageshow', tick);

duration.addEventListener('submit', (event) => {
  event.preventDefault();
  const value = minutes.valueAsNumber * minute + seconds.valueAsNumber * 1000;
  if (!Number.isFinite(value) || value < 1000 || value > minutesPerDay * minute) {
    error.textContent = 'Enter a duration between 1 second and 1,440 minutes (24 hours).';
    error.hidden = false;
    minutes.focus();
    return;
  }
  applyDuration(value);
});

duration.addEventListener('input', () => { error.hidden = true; });

for (const preset of document.querySelectorAll('[data-minutes]')) {
  preset.addEventListener('click', () => applyDuration(Number(preset.dataset.minutes) * minute));
}

function setCompactView(compact) {
  duration.inert = compact;
  viewSwitch.setAttribute('aria-expanded', String(!compact));
  const label = compact ? 'Full view' : 'Clock only';
  viewSwitch.setAttribute('aria-label', label);
  viewSwitch.title = label;
}

viewSwitch.addEventListener('click', () => {
  setCompactView(!duration.inert);
  saveTimer();
  updateInfoVisibility();
});

const clockPanel = document.querySelector('.clock-panel');
const pageInfo = document.querySelector('.page-info');
const infoButton = document.querySelector('#info-button');
const infoNote = document.querySelector('#info-note');
let infoPinned = false;

function showInfo(open) {
  infoNote.hidden = !open;
  infoButton.setAttribute('aria-expanded', String(open));
}

function updateInfoVisibility() {
  const clock = clockPanel.getBoundingClientRect();
  const icon = infoButton.getBoundingClientRect();
  const formVisible = !duration.inert || getComputedStyle(duration).visibility === 'visible';
  const timerBottom = formVisible ? duration.getBoundingClientRect().bottom : clock.bottom;
  const clearance = 6;
  const obscured = icon.left < clock.right + clearance &&
    icon.right > clock.left - clearance &&
    icon.top < timerBottom + clearance &&
    icon.bottom > clock.top - clearance;
  pageInfo.classList.toggle('is-obscured', obscured);

  if (obscured) {
    if (pageInfo.contains(document.activeElement)) viewSwitch.focus({ preventScroll: true });
    infoPinned = false;
    showInfo(false);
  }
}

window.addEventListener('resize', updateInfoVisibility);
window.addEventListener('scroll', updateInfoVisibility, { passive: true });
duration.addEventListener('transitionend', updateInfoVisibility);
const timerResizeObserver = new ResizeObserver(updateInfoVisibility);
timerResizeObserver.observe(clockPanel);
timerResizeObserver.observe(duration);

pageInfo.addEventListener('pointerenter', (event) => {
  if (event.pointerType === 'mouse' || event.pointerType === 'pen') showInfo(true);
});

pageInfo.addEventListener('pointerleave', () => {
  if (!infoPinned && document.activeElement !== infoNote) showInfo(false);
});

infoButton.addEventListener('click', () => {
  infoPinned = !infoPinned;
  showInfo(infoPinned);
});

document.addEventListener('click', (event) => {
  if (!infoNote.hidden && !pageInfo.contains(event.target)) {
    infoPinned = false;
    showInfo(false);
  }
});

dial.addEventListener('pointerenter', () => dial.classList.remove('tooltip-dismissed'));
dial.addEventListener('focus', () => dial.classList.remove('tooltip-dismissed'));

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && dial.matches(':hover, :focus-visible')) {
    dial.classList.add('tooltip-dismissed');
  }
  if (event.key === 'Escape' && !infoNote.hidden) {
    if (document.activeElement === infoNote) infoButton.focus();
    infoPinned = false;
    showInfo(false);
  }
});
function restoreTimer() {
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem(sessionKey));
  } catch {
    return;
  }

  if (!saved || !Number.isInteger(saved.configured) || saved.configured < 1000 ||
      saved.configured > minutesPerDay * minute ||
      !['ready', 'running', 'paused', 'finished'].includes(saved.state)) return;
  if (saved.state === 'running' && !Number.isFinite(saved.deadline)) return;
  if (saved.state === 'paused' && (!Number.isFinite(saved.remaining) || saved.remaining <= 0)) return;

  setConfiguredDuration(saved.configured);
  setCompactView(saved.compact === true);

  if (saved.state === 'running') {
    if (saved.deadline > Date.now()) {
      startClock(saved.deadline);
      return;
    }
    remaining = 0;
    setState('finished');
    return;
  }

  remaining = saved.state === 'paused' ? saved.remaining : configured;
  if (saved.state === 'finished') remaining = 0;
  setState(saved.state);
}

renderScale();
restoreTimer();
renderTime();
updateInfoVisibility();
