import { SYMBOLS, GestureCamera, HeldGesture } from './gestures.mjs';
import { createWorkshop } from './workshop.mjs';
import { createObservatory } from './observatory.mjs';

const $ = id => document.getElementById(id);
const clock = new HeldGesture();
let mode = 'workshop';
let armed = false;
const views = Object.keys(SYMBOLS);
const scoreRows = new Map();
const gestureButtons = new Map();

$('workshop-camera').append($('camera-template').content.cloneNode(true));
const cameraCard = $('workshop-camera').firstElementChild;

for (const label of views) {
  const symbol = SYMBOLS[label];
  const row = document.createElement('div');
  row.className = 'score-row';
  const caption = document.createElement('span');
  caption.append(document.createTextNode(symbol.name));
  const value = document.createElement('b');
  value.textContent = '—';
  caption.append(value);
  const track = document.createElement('div');
  const bar = document.createElement('i');
  track.className = 'score-track';
  track.append(bar);
  row.append(caption, track);
  $('demo-scores').append(row);
  scoreRows.set(label, { value, bar });

  for (const scope of ['workshop', 'game']) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gesture-button';
    button.dataset.label = label;
    const icon = document.createElement('span');
    icon.className = 'gesture-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = symbol.icon;
    const copy = document.createElement('span');
    const name = document.createElement('strong');
    const action = document.createElement('small');
    name.textContent = symbol.name;
    action.textContent = symbol[scope];
    copy.append(name, action);
    const key = document.createElement('kbd');
    key.textContent = symbol.key;
    button.append(icon, copy, key);
    $(scope + '-gestures').append(button);
    button.onclick = () => dispatch(label);
    if (!gestureButtons.has(label)) gestureButtons.set(label, []);
    gestureButtons.get(label).push(button);
  }
}

const workshop = createWorkshop();
const game = createObservatory();

function setText(id, message) {
  const element = $(id);
  if (element.textContent !== message) element.textContent = message;
}

function setArmed(value, announce = true) {
  armed = value;
  $('arm').setAttribute('aria-pressed', armed);
  setText('arm-label', armed ? 'Controls active' : 'Controls paused');
  setText('arm-description', armed ? 'Click to pause gesture actions' : 'Click to arm gesture actions');
  $('stage-armed').hidden = !armed;
  clock.reset(armed && camera.state === 'live');
  if (announce) {
    workshop.status(armed ? (camera.state === 'live' ? 'Gesture controls active. Lower your hand, then hold a symbol.' : 'Gesture controls armed. Enable the camera to use your hand.') :
      'Gesture actions are paused. Press G to arm them.');
  }
}

function dispatch(label) {
  if (mode === 'workshop') workshop.action(label);
  else game.action(label);
}

function updateScores(labels, prediction, text) {
  for (const [label, { value, bar }] of scoreRows) {
    const score = prediction?.scores[labels.indexOf(label)];
    const pct = score === undefined ? null : Math.round(score * 100);
    const labelText = pct === null ? '—' : pct + '%';
    if (value.textContent !== labelText) value.textContent = labelText;
    bar.style.width = (pct ?? 0) + '%';
  }
  setText('demo-reading', text);
}

function showRecognition(label = null) {
  for (const [key, buttons] of gestureButtons) {
    for (const button of buttons) button.classList.toggle('recognized', key === label);
  }
}

function cameraState(state, message) {
  const names = { live: 'Live', off: 'Off', loading: 'Starting', error: 'Unavailable' };
  const label = names[state];
  if (state === 'live') clock.reset(mode === 'workshop' && armed);
  else clock.reset();
  $('camera-state').dataset.state = state;
  setText('camera-state', label);
  $('camera-placeholder').hidden = state === 'live';
  setText('camera-placeholder-label', state === 'loading' ? 'Starting camera' : state === 'error' ? 'Camera unavailable' : 'Camera off');
  setText('camera-readout', 'Waiting for a hand');
  setText('camera-score', '');
  setText('camera-message', message);
  $('camera-hold').style.width = '0%';
  setText('camera-toggle', state === 'live' ? 'Disable camera' : state === 'loading' ? 'Cancel camera setup' : 'Enable camera');
  showRecognition();
  updateScores([], null, state === 'live' ? 'Show one symbol' : 'Camera ' + label.toLowerCase());
}

function cameraFrame(frame, now) {
  const { prediction, handCount, labels } = frame;
  const { progress, event, release } = clock.update(frame, now);
  const ready = prediction?.score >= clock.threshold;
  const symbol = prediction ? SYMBOLS[prediction.label] : null;
  const reading = symbol?.name ?? (handCount > 1 ? 'Multiple hands' : 'Waiting for a hand');
  const score = prediction ? Math.round(prediction.score * 100) + '% RF score' : '';
  setText('camera-readout', reading);
  setText('camera-score', score);
  let message;
  if (release) message = 'Lower your hand to get ready.';
  else if (handCount > 1) message = 'Keep one hand in frame.';
  else if (!prediction) message = 'Show one hand to the camera.';
  else if (!ready) message = 'Low score. Try holding a clearer pose.';
  else if (progress < 1) message = 'Hold the symbol steady.';
  else message = mode === 'workshop' && !armed ? 'Recognized · controls paused' : 'Recognized · switch symbols or lower your hand.';
  setText('camera-message', message);
  $('camera-hold').style.width = Math.round(progress * 100) + '%';
  showRecognition(ready && progress === 1 ? prediction.label : null);
  updateScores(labels, prediction, symbol ? reading + ' · ' + score : reading);

  if (event && (mode === 'observatory' || (armed && !$('editor').open))) dispatch(event);
}

const camera = new GestureCamera($('camera-video'), $('camera-overlay'), cameraState, cameraFrame);

function route() {
  const next = location.hash === '#observatory' ? 'observatory' : 'workshop';
  if (next !== mode) {
    mode = next;
    setArmed(false, false);
    clock.reset(camera.state === 'live');
    window.scrollTo(0, 0);
  }
  $('workshop').hidden = mode !== 'workshop';
  $('observatory').hidden = mode !== 'observatory';
  for (const page of ['workshop', 'observatory']) {
    if (mode === page) $('nav-' + page).setAttribute('aria-current', 'page');
    else $('nav-' + page).removeAttribute('aria-current');
  }
  // Keep the same video element in its original container during initial setup.
  const destination = $(mode === 'workshop' ? 'workshop-camera' : 'game-camera');
  if (cameraCard.parentElement !== destination) destination.append(cameraCard);
}

$('arm').onclick = () => setArmed(!armed);
$('edit-deck').addEventListener('click', () => {
  if (armed) setArmed(false);
});
$('reset-game').addEventListener('click', () => clock.reset(camera.state === 'live'));
$('camera-toggle').onclick = () => {
  if (camera.state === 'live' || camera.state === 'loading') camera.stop();
  else camera.start();
};
window.addEventListener('hashchange', route);
window.addEventListener('keydown', event => {
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || $('editor').open ||
      event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement ||
      event.target instanceof HTMLSelectElement || event.target.isContentEditable) return;

  if (mode === 'workshop' && event.code === 'KeyG') {
    event.preventDefault();
    setArmed(!armed);
    return;
  }
  if (mode === 'workshop' && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
    event.preventDefault();
    dispatch(event.key === 'ArrowLeft' ? 'peace' : 'like');
    return;
  }
  const label = views.find(label => SYMBOLS[label].key === event.key);
  if (label) {
    event.preventDefault();
    dispatch(label);
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (camera.state === 'live' || camera.state === 'loading') camera.stop('Camera stopped when the tab was hidden.');
    if (armed) setArmed(false);
  }
});
window.addEventListener('pagehide', () => {
  if (camera.state === 'live' || camera.state === 'loading') camera.stop();
});
route();
