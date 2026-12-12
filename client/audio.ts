let ctx: AudioContext | undefined,
  muted = false;
let music: AudioBufferSourceNode | undefined;
let musicGain: GainNode | undefined;
let musicLoading = false;
let effectsGain: GainNode | undefined;
const musicMaximumGain = 0.7;
export const volumes = { music: 0.55, effects: 1 };
try {
  const saved = JSON.parse(localStorage.getItem("sowrdio.volumes") || "{}");
  for (const key of ["music", "effects"] as const) {
    if (typeof saved[key] === "number" && Number.isFinite(saved[key]))
      volumes[key] = Math.max(0, Math.min(1, saved[key]));
  }
} catch {}

export function setVolume(channel: keyof typeof volumes, value: number) {
  if (!Number.isFinite(value)) return;
  volumes[channel] = Math.max(0, Math.min(1, value));
  const node = channel === "music" ? musicGain : effectsGain;
  if (node && ctx)
    node.gain.setTargetAtTime(volumes[channel] * (channel === "music" ? musicMaximumGain : 1), ctx.currentTime, 0.02);
  try {
    localStorage.setItem("sowrdio.volumes", JSON.stringify(volumes));
  } catch {}
}

async function loadMusic(context: AudioContext) {
  if (music || musicLoading) return;
  musicLoading = true;
  try {
    const response = await fetch(import.meta.env.BASE_URL + "music.ogg");
    if (!response.ok) throw new Error("Background music unavailable");
    const buffer = await context.decodeAudioData(await response.arrayBuffer());
    // Smooth codec rounding at the boundary without a pause between cycles.
    const edge = Math.round(buffer.sampleRate * 0.003);
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const samples = buffer.getChannelData(channel);
      for (let i = 0; i < edge; i++) {
        const gain = Math.sin(((i / edge) * Math.PI) / 2);
        samples[i] *= gain;
        samples[samples.length - 1 - i] *= gain;
      }
    }
    musicGain = context.createGain();
    musicGain.gain.value = volumes.music * musicMaximumGain;
    musicGain.connect(context.destination);
    music = context.createBufferSource();
    music.buffer = buffer;
    music.loop = true;
    music.connect(musicGain);
    music.start();
  } catch (error) {
    console.warn(error);
  } finally {
    musicLoading = false;
  }
}
type Effect = "dash" | "swing" | "splat";
const buffers = new Map<Effect, AudioBuffer>();
const loading = new Set<Effect>();

async function loadEffect(context: AudioContext, effect: Effect) {
  if (buffers.has(effect) || loading.has(effect)) return;
  loading.add(effect);
  try {
    const response = await fetch(import.meta.env.BASE_URL + effect + ".wav");
    if (!response.ok) throw new Error(effect + " unavailable");
    buffers.set(
      effect,
      await context.decodeAudioData(await response.arrayBuffer()),
    );
  } catch (error) {
    console.warn(error);
  } finally {
    loading.delete(effect);
  }
}

function playEffect(effect: Effect, gain: number, delay = 0) {
  const buffer = buffers.get(effect);
  if (!ctx || muted || ctx.state !== "running" || !buffer) return;
  const source = ctx.createBufferSource();
  const volume = ctx.createGain();
  source.buffer = buffer;
  volume.gain.value = gain;
  source.connect(volume).connect(effectsGain!);
  source.start(ctx.currentTime + delay);
}
function tone(
  from: number,
  to: number,
  length: number,
  gain: number,
  delay = 0,
  type: OscillatorType = "sine",
) {
  if (!ctx || muted || ctx.state !== "running") return;
  const t = ctx.currentTime + delay,
    voice = ctx.createOscillator(),
    volume = ctx.createGain();
  voice.type = type;
  voice.frequency.setValueAtTime(from, t);
  voice.frequency.exponentialRampToValueAtTime(to, t + length);
  volume.gain.setValueAtTime(0.0001, t);
  volume.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  volume.gain.exponentialRampToValueAtTime(0.0001, t + length);
  voice.connect(volume).connect(effectsGain!);
  voice.start(t);
  voice.stop(t + length + 0.02);
}
export function enable() {
  if (!window.AudioContext) return;
  ctx ??= new AudioContext();
  if (!effectsGain) {
    effectsGain = ctx.createGain();
    effectsGain.gain.value = volumes.effects;
    effectsGain.connect(ctx.destination);
  }
  void loadMusic(ctx);
  void loadEffect(ctx, "dash");
  void loadEffect(ctx, "swing");
  void loadEffect(ctx, "splat");
  if (!muted) void ctx.resume();
}
export function toggle() {
  muted = !muted;
  if (muted) void ctx?.suspend();
  else enable();
  return muted;
}
export const sounds = {
  dash: () => playEffect("dash", 0.45),
  splat: () => playEffect("splat", 0.42),
  attack: () => playEffect("swing", 0.32, 0.08),
  death: () => tone(195, 42, 0.49, 0.11, 0, "triangle"),
  level: () =>
    [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.43, 0.06, i * 0.08)),
  food: () => tone(730, 980, 0.085, 0.025),
};
export function pauseAudio() {
  void ctx?.suspend();
}
