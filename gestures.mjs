export const SYMBOLS = Object.freeze({
  like: { name: 'Thumbs up', icon: '👍', key: '1', workshop: 'Next slide', game: 'Enter a lock symbol' },
  peace: { name: 'Two fingers', icon: '✌️', key: '2', workshop: 'Previous slide', game: 'Switch room versions' },
  palm: { name: 'Open palm', icon: '✋', key: '3', workshop: 'Show live demo', game: 'Reveal hidden writing' },
  fist: { name: 'Fist', icon: '✊', key: '4', workshop: 'Start challenge', game: 'Freeze the orrery' },
});

export const FEATURES = Array.from({ length: 21 }, (_, index) =>
  ['x', 'y', 'z'].map(axis => axis + index)
).flat();

export function predictForest(forest, input) {
  if (input.length !== FEATURES.length || !input.every(Number.isFinite)) {
    throw new Error('Expected 63 finite landmark coordinates.');
  }
  const values = input.map(Math.fround); // Match the sklearn forest's float32 input.
  const scores = forest.labels.map(() => 0);
  for (const tree of forest.trees) {
    let node = 0;
    while (tree.left[node] !== -1) {
      node = values[tree.feature[node]] <= tree.threshold[node] ? tree.left[node] : tree.right[node];
    }
    tree.value[node].forEach((score, index) => {
      scores[index] += score / forest.trees.length;
    });
  }
  const best = scores.indexOf(Math.max(...scores));
  return { label: forest.labels[best], score: scores[best], scores };
}

export class HeldGesture {
  constructor({ threshold = 0.65, holdMs = 420, releaseMs = 280 } = {}) {
    this.threshold = threshold;
    this.holdMs = holdMs;
    this.releaseMs = releaseMs;
    this.reset();
  }

  reset(requireRelease = false) {
    this.candidate = null;
    this.candidateSince = null;
    this.lastFrame = null;
    this.neutralSince = null;
    this.latched = null;
    this.requireRelease = requireRelease;
  }

  update({ prediction, handCount }, now) {
    if (this.lastFrame !== null && now - this.lastFrame > 350) {
      this.candidate = null;
      this.neutralSince = null;
    }
    this.lastFrame = now;

    if (handCount === 0) {
      this.neutralSince ??= now;
      if (now - this.neutralSince >= this.releaseMs) {
        this.latched = null;
        this.requireRelease = false;
      }
    } else {
      this.neutralSince = null;
    }

    const label = handCount === 1 && prediction?.score >= this.threshold ? prediction.label : null;
    if (label !== this.candidate) {
      this.candidate = label;
      this.candidateSince = now;
    }
    if (this.requireRelease) return { progress: 0, event: null, release: true };
    if (!label) return { progress: 0, event: null };
    if (label === this.latched) return { progress: 1, event: null };
    const progress = Math.min(1, (now - this.candidateSince) / this.holdMs);
    if (progress < 1) return { progress, event: null };

    this.latched = label;
    return { progress: 1, event: label };
  }
}

const scriptLoads = new Map();

function offlineAsset(name) {
  if (!scriptLoads.has(name)) {
    const promise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'assets/' + name + '.js';
      script.onload = () => {
        script.remove();
        const bytes = Uint8Array.from(atob(window.gestureAsset), char => char.charCodeAt(0));
        delete window.gestureAsset;
        resolve(bytes);
      };
      script.onerror = () => {
        script.remove();
        reject(new Error('The camera files are missing. Extract the entire app folder and reopen index.html.'));
      };
      document.head.append(script);
    }).catch(error => {
      scriptLoads.delete(name);
      throw error;
    });
    scriptLoads.set(name, promise);
  }
  return scriptLoads.get(name);
}

const assetURL = (bytes, type) => URL.createObjectURL(new Blob([bytes], { type }));
const fileMode = globalThis.location?.protocol === 'file:';
let offlineVision;

async function loadClassifierAssets() {
  if (fileMode) {
    if (!offlineVision) {
      offlineVision = (async () => {
        const runtimeURL = assetURL(await offlineAsset('vision_runtime'), 'text/javascript');
        try {
          const runtime = await import(runtimeURL);
          const forest = JSON.parse(new TextDecoder().decode(await offlineAsset('vision_forest')));
          const modelAssetBuffer = await offlineAsset('vision_hand_model');
          return { runtime, forest, model: { modelAssetBuffer } };
        } finally {
          URL.revokeObjectURL(runtimeURL);
        }
      })().catch(error => {
        offlineVision = null;
        throw error;
      });
    }
    return offlineVision;
  }

  const [response, runtime] = await Promise.all([
    fetch('assets/forest.json'),
    import('./assets/mediapipe/vision_bundle.mjs'),
  ]);
  if (!response.ok) throw new Error('The saved classifier could not load.');
  return { runtime, forest: await response.json(), model: { modelAssetPath: 'assets/hand_landmarker.task' } };
}

let offlineFiles;

function loadVisionFiles(runtime) {
  if (!fileMode) return runtime.FilesetResolver.forVisionTasks('assets/mediapipe/wasm');
  if (!offlineFiles) {
    offlineFiles = (async () => {
      const files = await runtime.FilesetResolver.forVisionTasks('assets');
      const runtimeName = files.wasmBinaryPath.split('/').pop().replace('.wasm', '');
      const wasmLoaderPath = assetURL(await offlineAsset(runtimeName + '_loader'), 'text/javascript');
      const wasmBinaryPath = assetURL(await offlineAsset(runtimeName + '_bytes'), 'application/wasm');
      return { wasmLoaderPath, wasmBinaryPath };
    })().catch(error => {
      offlineFiles = null;
      throw error;
    });
  }
  return offlineFiles;
}

const HAND_EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15],
  [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

export class GestureCamera {
  constructor(video, canvas, onState, onFrame) {
    this.video = video;
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.onState = onState;
    this.onFrame = onFrame;
    this.run = 0;
    this.state = 'off';
  }

  setState(state, message) {
    this.state = state;
    this.onState(state, message);
  }

  stop(message = 'Hold one symbol briefly to register it.', state = 'off') {
    this.run++;
    cancelAnimationFrame(this.animation);
    this.stream?.getTracks().forEach(track => {
      track.onended = null;
      track.stop();
    });
    this.stream = null;
    this.video.srcObject = null;
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.setState(state, message);
  }

  async start() {
    const run = ++this.run;
    this.setState('loading', 'Requesting camera access…');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser has no accessible camera API. Open the app in Chrome to use the camera.');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });
      if (run !== this.run) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      this.stream = stream;
      stream.getVideoTracks()[0].onended = () => this.stop('Camera disconnected. Enable it to reconnect.', 'error');
      this.video.srcObject = stream;
      await this.video.play();
      if (run !== this.run) return;
      this.setState('loading', 'Loading the Workshop 3 classifier…');

      if (!this.forest || !this.detector) {
        const { runtime, forest, model } = await loadClassifierAssets();
        if (run !== this.run) return;
        if (JSON.stringify(forest.features) !== JSON.stringify(FEATURES) ||
            forest.labels.length !== 4 || new Set(forest.labels).size !== 4 ||
            !forest.labels.every(label => Object.hasOwn(SYMBOLS, label))) {
          throw new Error('The saved classifier uses unexpected labels or feature order.');
        }
        const files = await loadVisionFiles(runtime);
        if (run !== this.run) return;
        const detector = await runtime.HandLandmarker.createFromOptions(files, {
          baseOptions: { ...model, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
        if (run !== this.run) {
          detector.close();
          return;
        }
        this.detector = detector;
        this.forest = forest;
      }

      this.setState('live', 'Show one hand to the camera.');
      this.track(run);
    } catch (error) {
      if (run !== this.run) return;
      const messages = {
        NotAllowedError: 'Camera access was denied. Allow it in your browser settings to retry.',
        NotFoundError: 'No camera was found. You can use the on-screen controls.',
        NotReadableError: 'The camera is unavailable. Close other apps using it and retry.',
      };
      this.stop(messages[error.name] ?? error.message, 'error');
    }
  }

  track(run) {
    let lastMediaTime = -1;
    let lastProcessed = -Infinity;
    const tick = now => {
      if (run !== this.run) return;
      if (this.video.readyState >= 2 && now - lastProcessed >= 70 && this.video.currentTime !== lastMediaTime) {
        lastProcessed = now;
        lastMediaTime = this.video.currentTime;
        try {
          const hands = this.detector.detectForVideo(this.video, performance.now()).landmarks;
          const hand = hands.length === 1 ? hands[0] : null;
          const prediction = hand ? predictForest(this.forest, hand.flatMap(({ x, y, z }) => [x, y, z])) : null;
          this.draw(hand);
          this.onFrame({ prediction, handCount: hands.length, labels: this.forest.labels }, now);
        } catch (error) {
          this.stop('Camera tracking stopped. Enable the camera to retry.', 'error');
          console.error('Gesture tracking failed', error);
          return;
        }
      }
      this.animation = requestAnimationFrame(tick);
    };
    this.animation = requestAnimationFrame(tick);
  }

  draw(hand) {
    const { canvas, context, video } = this;
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    context.clearRect(0, 0, width, height);
    if (!hand) return;

    context.strokeStyle = '#d7c2ff';
    context.fillStyle = '#fff5e0';
    context.lineWidth = 2;
    context.beginPath();
    for (const [from, to] of HAND_EDGES) {
      context.moveTo(hand[from].x * width, hand[from].y * height);
      context.lineTo(hand[to].x * width, hand[to].y * height);
    }
    context.stroke();
    for (const point of hand) {
      context.beginPath();
      context.arc(point.x * width, point.y * height, 3, 0, 2 * Math.PI);
      context.fill();
    }
  }
}
