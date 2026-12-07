// Short, locally hosted foley. Play only in response to a successful action.
const cues = {
  copy: {gain:.85, rate:1},
  lift: {gain:.22, rate:1},
  insert: {gain:.23, rate:1},
  eject: {gain:.23, rate:1},
  shelf: {gain:.30, rate:1},
};
// Resolve each file directly: the dev server normalizes directory URLs.
const assets = {
  copy: new URL("../images/portfolio/interaction-sfx/copy-switch.wav", import.meta.url),
  lift: new URL("../images/portfolio/interaction-sfx/shelf-pickup.wav", import.meta.url),
  insert: new URL("../images/portfolio/interaction-sfx/insert.wav", import.meta.url),
  eject: new URL("../images/portfolio/interaction-sfx/eject.wav", import.meta.url),
  shelf: new URL("../images/portfolio/interaction-sfx/shelf-setdown.wav", import.meta.url),
};
const recordings = new Map(Object.entries(assets).map(([name, url]) => [
  name, fetch(url)
    .then((res) => res.ok ? res.arrayBuffer() : null)
    .catch(() => null),
]));
const clips = new Map();
let context;

function prepare() {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  context ??= new Context();
  if (context.state === "suspended") context.resume().catch(() => {});
  if (!clips.size) {
    for (const [name, bytes] of recordings) {
      clips.set(name, bytes.then((data) => data && context.decodeAudioData(data)).catch(() => null));
    }
  }
}

const soundTargets = "[data-copy-email], .mixtape-tape, [data-tape-eject], [data-tape-reinsert], [data-tape-grip]";
function prime(event) {
  if (!event.target.closest?.(soundTargets)) return;
  try { prepare(); } catch {}
}
document.addEventListener("pointerdown", prime, {capture:true, passive:true});
document.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") prime(event);
}, {capture:true});

export async function playPortfolioSound(name, delay = 0) {
  const cue = cues[name];
  if (!cue) return;
  const intended = performance.now() + delay;
  try {
    prepare();
    const buffer = await clips.get(name);
    if (!buffer || context.state !== "running" || performance.now() - intended > 160) return;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.playbackRate.value = cue.rate;
    gain.gain.value = cue.gain;
    source.connect(gain).connect(context.destination);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start(context.currentTime + Math.max(0, intended - performance.now()) / 1000);
  } catch {
    // A blocked audio device or missing effect must never block the controls.
  }
}
