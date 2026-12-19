const SAMPLE_SLIDES = [
  {
    id: 'workshop-intro', title: 'Teach your computer to read your hand.',
    art: '✋', label: 'From pose to prediction',
    description: 'Turn four hand symbols into controls for a live experience.',
    demo: 'Show a symbol and watch how the four class scores change.',
    challengeTitle: 'Test the four symbols',
    challenge: 'Try each symbol in front of the camera. Compare the scores when you move your hand farther away, tilt it, or change the lighting.',
    minutes: 3,
  },
  {
    id: 'workshop-landmarks', title: 'From fingers to features.',
    art: '✌️', label: 'Hand landmarks',
    description: 'MediaPipe tracks 21 points. Each point contributes three coordinates to the classifier.',
    demo: 'Watch the 21 points in the camera preview, then compare the scores as you rotate a two-finger pose.',
    challengeTitle: 'Find an ambiguous pose',
    challenge: 'Start with a fist and slowly extend your fingers. Watch where the classifier changes its prediction. What landmark movements might explain the change?',
    minutes: 3,
  },
  {
    id: 'workshop-controls', title: 'Turn a prediction into an action.',
    art: '👍', label: 'Designing controls',
    description: 'A quiet pause or a short hold can turn a stream of predictions into a deliberate command.',
    demo: 'Try holding one symbol steady. The progress line fills once the prediction has stayed stable long enough.',
    challengeTitle: 'Design your gesture controls',
    challenge: 'Pick an everyday task and map all four symbols to actions. Decide how the user will confirm a command, undo it, and pause gesture input.',
    minutes: 5,
  },
];

const $ = id => document.getElementById(id);

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error('Browser storage is unavailable.'));
      return;
    }
    const request = indexedDB.open('gesture-studio', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('workshops');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function accessDeck(mode, data) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('workshops', mode);
      const store = transaction.objectStore('workshops');
      const request = mode === 'readonly' ? store.get('current') : store.put(data, 'current');
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

function validDeck(slides) {
  return Array.isArray(slides) && slides.length > 0 && slides.every(slide =>
    slide && typeof slide.id === 'string' && typeof slide.title === 'string' &&
    typeof slide.challengeTitle === 'string' && Number.isInteger(slide.minutes) &&
    slide.minutes >= 1 && slide.minutes <= 90 && (!slide.image || slide.image instanceof Blob)
  );
}

export function createWorkshop() {
  let slides = structuredClone(SAMPLE_SLIDES);
  let index = 0;
  let view = 'slide';
  let viewedTimer = null;
  let objectURLs = new Map();
  let draft = null;
  let draftIndex = 0;
  let saving = false;
  let editing = false;
  let uploadGeneration = 0;
  let importPending = false;
  const timers = new Map();
  const editor = $('editor');
  const stage = $('presentation');
  const viewButtons = [...stage.querySelectorAll('[data-view]')];

  function status(message) {
    $('workshop-status').textContent = message;
  }

  function imageURL(image) {
    if (!objectURLs.has(image)) objectURLs.set(image, URL.createObjectURL(image));
    return objectURLs.get(image);
  }

  function renderDeck() {
    $('deck-strip').replaceChildren(...slides.map((slide, slideIndex) => {
      const button = document.createElement('button');
      button.className = 'deck-thumb';
      button.type = 'button';
      if (slideIndex === index) button.setAttribute('aria-current', 'true');
      const icon = document.createElement(slide.image ? 'img' : 'span');
      if (slide.image) {
        icon.src = imageURL(slide.image);
        icon.alt = '';
      } else {
        icon.className = 'thumb-index';
        icon.textContent = String(slideIndex + 1).padStart(2, '0');
      }
      const title = document.createElement('span');
      title.className = 'thumb-title';
      title.textContent = slide.label || slide.title;
      button.title = slide.title;
      button.append(icon, title);
      button.onclick = () => goTo(slideIndex);
      return button;
    }));
  }

  function timer() {
    const slide = slides[index];
    if (!timers.has(slide.id)) {
      timers.set(slide.id, { remaining: slide.minutes * 60_000, deadline: null });
    }
    return timers.get(slide.id);
  }

  function remaining(state) {
    return state.deadline === null ? state.remaining : Math.max(0, state.deadline - Date.now());
  }

  function pause(state) {
    state.remaining = remaining(state);
    state.deadline = null;
  }

  function renderTimer() {
    const state = timer();
    if (remaining(state) === 0) pause(state);
    const seconds = Math.ceil(remaining(state) / 1000);
    const time = [Math.floor(seconds / 60), seconds % 60].map(value => String(value).padStart(2, '0')).join(':');
    if ($('countdown').textContent !== time) $('countdown').textContent = time;
    const started = state.deadline !== null;
    const full = state.remaining === slides[index].minutes * 60_000;
    const status = !seconds ? 'Time’s up' : started ? 'Running' : full ? 'Ready' : 'Paused';
    if ($('timer-status').textContent !== status) $('timer-status').textContent = status;
    $('timer-toggle').textContent = started ? 'Pause' : full ? 'Start' : 'Resume';
    $('timer-toggle').disabled = !seconds;
  }

  function beginTimer() {
    const state = timer();
    if (state.deadline === null && state.remaining > 0) {
      state.deadline = Date.now() + state.remaining;
    }
    renderTimer();
  }

  function renderSlide() {
    const slide = slides[index];
    $('slide-title').textContent = slide.title;
    $('slide-description').textContent = slide.description || '';
    $('slide-art').querySelector('.art-symbol').textContent = slide.art ?? '✋';
    $('slide-copy').hidden = Boolean(slide.image);
    $('slide-art').hidden = Boolean(slide.image);
    $('slide-image').hidden = !slide.image;
    if (slide.image) {
      $('slide-image').src = imageURL(slide.image);
      $('slide-image').alt = slide.title;
    } else {
      $('slide-image').removeAttribute('src');
    }
    $('demo-notes').textContent = slide.demo;
    $('challenge-title').textContent = slide.challengeTitle;
    $('challenge-description').textContent = slide.challenge;
    $('slide-index').textContent = 'Slide ' + (index + 1) + ' of ' + slides.length;
    $('previous-slide').disabled = index === 0;
    $('next-slide').disabled = index >= slides.length - 1;
    viewedTimer = timer();
    renderTimer();
    renderDeck();
  }

  function showView(name) {
    view = name;
    for (const button of viewButtons) {
      const active = button.dataset.view === view;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', active);
      $(button.dataset.view + '-view').hidden = !active;
    }
    if (view === 'challenge') renderTimer();
  }

  function goTo(next) {
    if (next < 0 || next >= slides.length) {
      const atStart = next < 0;
      showView('slide');
      status(atStart ? 'You’re on the first slide.' : 'You’re on the last slide.');
      return;
    }
    if (next !== index && viewedTimer) pause(viewedTimer);
    index = next;
    renderSlide();
    showView('slide');
    status(slides[index].title);
  }

  function action(label) {
    switch (label) {
      case 'like': goTo(index + 1); break;
      case 'peace': goTo(index - 1); break;
      case 'palm':
        showView('demo');
        status('Showing the live classifier demo.');
        break;
      case 'fist':
        showView('challenge');
        beginTimer();
        status('Showing the audience challenge.');
        break;
    }
  }

  function captureFields() {
    if (!draft) return;
    const slide = draft[draftIndex];
    slide.title = $('edit-title').value;
    slide.demo = $('edit-demo').value;
    slide.challengeTitle = $('edit-challenge-title').value;
    slide.challenge = $('edit-challenge').value;
    slide.minutes = $('edit-duration').valueAsNumber;
  }

  function renderEditor() {
    const slide = draft[draftIndex];
    const options = draft.map((item, i) => new Option((i + 1) + '. ' + (item.title.trim() || 'Untitled slide'), i));
    $('edit-slide').replaceChildren(...options);
    $('edit-slide').value = draftIndex;
    $('edit-title').value = slide.title;
    $('edit-demo').value = slide.demo;
    $('edit-challenge-title').value = slide.challengeTitle;
    $('edit-challenge').value = slide.challenge;
    $('edit-duration').value = Number.isFinite(slide.minutes) ? slide.minutes : '';
    $('editor-count').textContent = draft.length + (draft.length === 1 ? ' slide' : ' slides');
    $('remove-slide').disabled = draft.length === 1;
    $('move-slide-up').disabled = draftIndex === 0;
    $('move-slide-down').disabled = draftIndex === draft.length - 1;
  }

  function moveDraft(offset) {
    captureFields();
    const target = draftIndex + offset;
    [draft[draftIndex], draft[target]] = [draft[target], draft[draftIndex]];
    draftIndex = target;
    renderEditor();
  }

  $('edit-deck').onclick = () => {
    editing = true;
    draft = structuredClone(slides);
    draftIndex = index;
    $('editor-message').textContent = '';
    renderEditor();
    editor.showModal();
  };
  $('edit-slide').onchange = event => {
    captureFields();
    draftIndex = Number(event.target.value);
    renderEditor();
  };
  $('remove-slide').onclick = () => {
    if (draft.length < 2) return;
    captureFields();
    draft.splice(draftIndex, 1);
    draftIndex = Math.min(draftIndex, draft.length - 1);
    renderEditor();
  };
  $('move-slide-up').onclick = () => moveDraft(-1);
  $('move-slide-down').onclick = () => moveDraft(1);
  $('slide-upload').onchange = async event => {
    const files = [...event.target.files];
    event.target.value = '';
    if (!files.length) return;
    const generation = ++uploadGeneration;
    importPending = true;
    $('save-workshop').disabled = true;
    $('editor-message').textContent = 'Reading slide images…';
    const valid = await Promise.all(files.map(async file => {
      if (!/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type) || file.size > 15 * 1024 * 1024) return false;
      try {
        const image = await createImageBitmap(file);
        image.close();
        return true;
      } catch {
        return false;
      }
    }));
    if (generation !== uploadGeneration || !editor.open) return;
    captureFields();
    const newIndex = draft.length;
    files.forEach((file, i) => {
      if (!valid[i]) return;
      draft.push({
        id: crypto.randomUUID(), title: file.name.replace(/\.[^.]+$/, '').slice(0, 100), image: file,
        demo: 'Try the four symbols and compare the live scores.', challengeTitle: 'Workshop challenge',
        challenge: '', minutes: 3,
      });
    });
    if (draft.length > newIndex) draftIndex = newIndex;
    importPending = false;
    $('save-workshop').disabled = false;
    $('editor-message').textContent = valid.every(Boolean) ? 'Images added. Edit each slide’s challenge before saving.' :
      'Some files could not be imported. Use a supported image up to 15 MB per file.';
    renderEditor();
  };

  $('editor-form').onsubmit = async event => {
    event.preventDefault();
    if (saving || importPending) return;
    captureFields();
    const invalid = draft.findIndex(slide => !slide.title.trim() || !slide.challengeTitle.trim() ||
      !Number.isInteger(slide.minutes) || slide.minutes < 1 || slide.minutes > 90);
    if (invalid !== -1) {
      draftIndex = invalid;
      renderEditor();
      $('editor-message').textContent = 'Give this slide and its challenge a title, and choose a duration of 1–90 minutes.';
      return;
    }

    const selected = slides[index].id;
    const updated = draft.map(({ title, challengeTitle, ...slide }) => ({
      ...slide, title: title.trim(), challengeTitle: challengeTitle.trim(),
    }));
    saving = true;
    $('editor-form').setAttribute('inert', '');
    $('editor-message').textContent = 'Saving workshop…';
    let stored = false;
    try {
      await accessDeck('readwrite', updated);
      stored = true;
    } catch (error) {
      console.warn('Browser storage could not save the workshop.', error);
    } finally {
      $('editor-form').removeAttribute('inert');
      saving = false;
    }
    slides = updated;
    index = Math.max(0, slides.findIndex(slide => slide.id === selected));
    timers.clear();
    for (const url of objectURLs.values()) URL.revokeObjectURL(url);
    objectURLs = new Map();
    renderSlide();
    showView('slide');
    editor.close();
    status(stored ? 'Workshop saved in this browser.' : 'Workshop updated for this session. Browser storage could not save it.');
  };

  $('editor-close').onclick = () => editor.close();
  editor.addEventListener('cancel', event => {
    if (saving) event.preventDefault();
  });
  editor.addEventListener('close', () => {
    uploadGeneration++;
    importPending = false;
    $('save-workshop').disabled = false;
    draft = null;
    editing = false;
  });

  for (const button of viewButtons) button.onclick = () => showView(button.dataset.view);
  $('previous-slide').onclick = () => action('peace');
  $('next-slide').onclick = () => action('like');
  $('timer-toggle').onclick = () => {
    const state = timer();
    if (state.deadline === null) beginTimer();
    else {
      pause(state);
      renderTimer();
    }
  };
  $('timer-reset').onclick = () => {
    timers.delete(slides[index].id);
    viewedTimer = timer();
    renderTimer();
  };
  $('present').onclick = async () => {
    try {
      await stage.requestFullscreen();
    } catch {
      status('Full screen is unavailable here. The stage controls still work.');
    }
  };
  $('exit-present').onclick = () => document.exitFullscreen();
  document.addEventListener('fullscreenchange', () => {
    $('exit-present').hidden = document.fullscreenElement !== stage;
  });

  renderSlide();
  accessDeck('readonly').then(saved => {
    if (!editing && validDeck(saved)) {
      slides = saved;
      index = 0;
      timers.clear();
      renderSlide();
    }
  }).catch(() => {});
  setInterval(() => {
    if (view === 'challenge') renderTimer();
  }, 150);
  return { action, status };
}
