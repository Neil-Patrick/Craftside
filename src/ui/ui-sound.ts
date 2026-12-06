import { effectiveVolume, onVolumeChange } from '../settings';
import { asset } from './dom';

/**
 * UI sounds: a click on buttons and switches, a page turn when the enchanting guide opens. Own small Web Audio
 * graph (no phaser or three), created on the first user gesture. Files come from the local Minecraft install
 * (`npm run textures`; see scripts/textures.json); missing ones stay silent (one console warning).
 */
const SOUNDS = {
  // Minecraft's ui.button.click, played quiet.
  click: { volume: 0.5, variants: ['random/click_stereo'] },
  // The book's page flip (Minecraft plays it at volume 2, so ours is louder than the click).
  pageTurn: { volume: 1, variants: ['item/book/open_flip1', 'item/book/open_flip2', 'item/book/open_flip3'] },
} as const satisfies Record<string, { volume: number; variants: readonly string[] }>;

export type UiSoundName = keyof typeof SOUNDS;

/** Elements that make a click sound. Labels are left out: a label click makes a click on its input, which counts. */
const CLICKABLE = 'button, [role="button"], input[type="radio"], input[type="checkbox"], summary';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let loading: Promise<void> | null = null;
const buffers = new Map<string, AudioBuffer>();

const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

/** Creates the audio context (call from a user gesture); null if the browser has no Web Audio. */
function context(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  master = ctx.createGain();
  master.gain.value = effectiveVolume();
  master.connect(ctx.destination);
  onVolumeChange((v) => {
    if (master) master.gain.value = v;
  });
  return ctx;
}

function load(audio: AudioContext): Promise<void> {
  loading ??= (async () => {
    let missing = 0;
    const paths = Object.values(SOUNDS).flatMap((s) => s.variants);
    await Promise.all(
      paths.map(async (path) => {
        try {
          const res = await fetch(asset(`assets/mc/sounds/${path}.ogg`));
          if (!res.ok) throw new Error(String(res.status));
          buffers.set(path, await audio.decodeAudioData(await res.arrayBuffer()));
        } catch {
          missing++;
        }
      }),
    );
    if (missing) console.warn(`Craftside: ${missing} UI sounds are missing and stay silent. Run "npm run textures" (see README).`);
  })();
  return loading;
}

/**
 * ?e2e only: counts the plays attempted while not muted (even if the file did not load), so tests can check
 * that a click makes a sound and that muting stops them.
 */
const e2e = new URLSearchParams(window.location.search).has('e2e');
const counts = { played: { click: 0, pageTurn: 0 } };
if (e2e) (window as unknown as { __craftsideUiSound: typeof counts }).__craftsideUiSound = counts;

export function playUiSound(name: UiSoundName): void {
  if (effectiveVolume() <= 0) return;
  if (e2e) counts.played[name]++;
  const audio = context();
  if (!audio || !master) return;
  if (audio.state === 'suspended') void audio.resume();
  void load(audio).then(() => {
    const { volume, variants } = SOUNDS[name];
    const buffer = buffers.get(pick(variants));
    if (!buffer || !master) return;
    const source = audio.createBufferSource();
    const gain = audio.createGain();
    gain.gain.value = volume;
    source.buffer = buffer;
    source.connect(gain).connect(master);
    source.start();
  });
}

const isDisabled = (el: Element) => el.matches(':disabled') || el.closest('[aria-disabled="true"]') !== null;

/** One delegated listener for every button, switch, choice and slider in the page, now or added later. */
export function mountUiSounds(root: Document | HTMLElement): void {
  // Warm up on the first gesture so the first click is already audible.
  const warm = () => {
    const audio = context();
    if (audio) void load(audio);
  };
  root.addEventListener('pointerdown', warm, { once: true, capture: true });
  root.addEventListener('keydown', warm, { once: true, capture: true });

  root.addEventListener(
    'click',
    (e) => {
      const el = e.target instanceof Element ? e.target.closest(CLICKABLE) : null;
      if (el && !isDisabled(el)) playUiSound('click');
    },
    true,
  );
  // Sliders and number fields: one sound when the change is committed (on release).
  root.addEventListener(
    'change',
    (e) => {
      const t = e.target;
      if (t instanceof HTMLInputElement && (t.type === 'range' || t.type === 'number') && !t.disabled) playUiSound('click');
    },
    true,
  );
}
