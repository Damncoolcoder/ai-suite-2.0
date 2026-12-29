'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  Cpu,
  Disc3,
  Download,
  FileAudio,
  Headphones,
  History,
  KeyRound,
  Loader2,
  Mic2,
  Music,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Repeat,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Waves,
  X,
} from 'lucide-react';

import { useAIWorkspace } from '@/components/theme-provider';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { getByokHeaders } from '@/lib/byok';
import { recordUsageEvent, uid } from '@/lib/storage';
import { cn } from '@/lib/utils';

type StudioMode = 'song' | 'synth';

interface CompositionChord {
  name: string;
  notes: string[];
  bar: number;
}

interface CompositionMelodyNote {
  note: string;
  step: number;
  durationSteps: number;
  velocity?: number;
}

interface CompositionBassNote {
  note: string;
  step: number;
  durationSteps: number;
}

interface CompositionDrums {
  kick: number[];
  snare: number[];
  hihat: number[];
}

interface MusicComposition {
  title: string;
  genre: string;
  mood: string;
  key: string;
  bpm: number;
  description: string;
  lyrics?: string | null;
  chords: CompositionChord[];
  melody: CompositionMelodyNote[];
  bass: CompositionBassNote[];
  drums: CompositionDrums;
}

interface MusicApiResponse {
  mode?: StudioMode;
  songAudioDataUrl?: string;
  songMimeType?: string;
  songLyrics?: string;
  title?: string;
  genre?: string;
  mood?: string;
  bpm?: number;
  fallbackReason?: string;
  composition?: MusicComposition;
  vocalAudioDataUrl?: string;
  vocalVoice?: string;
  engine?: string;
  provider?: string;
  model?: string;
  latencyMs?: number;
  error?: string;
}

interface SavedMusicTrack {
  id: string;
  mode?: StudioMode;
  prompt: string;
  title?: string;
  genre?: string;
  mood?: string;
  bpm?: number;
  vocalStyle?: string;
  songAudioDataUrl?: string;
  songMimeType?: string;
  songLyrics?: string;
  fallbackReason?: string;
  composition?: MusicComposition;
  vocalAudioDataUrl?: string;
  vocalVoice?: string;
  engine: string;
  provider: string;
  model: string;
  latencyMs: number;
  createdAt: number;
}

interface TrackMutes {
  vocals: boolean;
  melody: boolean;
  chords: boolean;
  bass: boolean;
  drums: boolean;
}

const VOCAL_STYLES = [
  'Female Pop Vocals',
  'Male Soulful Vocals',
  'Energetic Rap / Hip-Hop',
  'Duet Harmonies',
  'Acoustic Indie Singer',
  'Instrumental Only',
] as const;

const VOCAL_VOICES: { id: string; label: string; style: string }[] = [
  { id: 'Kore', label: 'Kore', style: 'Warm Melodic' },
  { id: 'Aoede', label: 'Aoede', style: 'Bright Pop' },
  { id: 'Puck', label: 'Puck', style: 'Upbeat Energy' },
  { id: 'Charon', label: 'Charon', style: 'Deep Atmospheric' },
  { id: 'Fenrir', label: 'Fenrir', style: 'Bold Rap / Rock' },
];

interface NormalizedComposition {
  raw: MusicComposition;
  totalBars: number;
  totalSteps: number;
  chordsByBar: Map<number, CompositionChord>;
  melodyByStep: Map<number, CompositionMelodyNote[]>;
  bassByStep: Map<number, CompositionBassNote[]>;
  kickSteps: Set<number>;
  snareSteps: Set<number>;
  hihatSteps: Set<number>;
}

const MUSIC_STORAGE_KEY = 'aisuite2_music_tracks';
const MUSIC_MAX_TRACKS = 20;

const GENRE_PRESETS: {
  id: string;
  label: string;
  defaultBpm: number;
  accent: string;
}[] = [
  { id: 'Lo-Fi Chill', label: 'Lo-Fi Chill', defaultBpm: 82, accent: 'from-amber-500 to-orange-500' },
  { id: 'Synthwave 80s', label: 'Synthwave 80s', defaultBpm: 116, accent: 'from-fuchsia-500 to-cyan-500' },
  { id: 'Cinematic Piano', label: 'Cinematic Piano', defaultBpm: 92, accent: 'from-indigo-500 to-sky-500' },
  { id: 'Deep House / EDM', label: 'Deep House / EDM', defaultBpm: 124, accent: 'from-emerald-500 to-teal-500' },
  { id: 'Ambient Space', label: 'Ambient Space', defaultBpm: 76, accent: 'from-violet-500 to-purple-600' },
  { id: 'Cyberpunk Bass', label: 'Cyberpunk Bass', defaultBpm: 132, accent: 'from-rose-500 to-pink-600' },
];

const MOOD_PILLS = ['Uplifting', 'Dreamy', 'Epic', 'Focus', 'Melancholic'] as const;

const BAR_OPTIONS = [4, 8] as const;

const STARTER_PROMPTS: {
  label: string;
  prompt: string;
  genre: string;
  mood: (typeof MOOD_PILLS)[number];
  bpm: number;
}[] = [
  {
    label: 'Rainy Tokyo Lo-Fi',
    prompt: 'Warm midnight rain lo-fi study beat with dusty Rhodes chords and gentle jazz melody',
    genre: 'Lo-Fi Chill',
    mood: 'Focus',
    bpm: 84,
  },
  {
    label: 'Neon Highway Synthwave',
    prompt: 'Retro 1980s sunset highway drive with shimmering analog synth arps and pulsing bassline',
    genre: 'Synthwave 80s',
    mood: 'Uplifting',
    bpm: 118,
  },
  {
    label: 'Deep Club Groove',
    prompt: 'Hypnotic late-night rooftop deep house groove with punchy four-on-the-floor kick and lush chords',
    genre: 'Deep House / EDM',
    mood: 'Uplifting',
    bpm: 124,
  },
  {
    label: 'Starlight Cinema',
    prompt: 'Emotional widescreen sci-fi piano theme drifting across distant nebulae',
    genre: 'Cinematic Piano',
    mood: 'Dreamy',
    bpm: 90,
  },
  {
    label: 'Cybernetic Pursuit',
    prompt: 'Dark futuristic cyberpunk chase theme with gritty bass drops and driving synth lead',
    genre: 'Cyberpunk Bass',
    mood: 'Epic',
    bpm: 134,
  },
];

// Accurate Note-to-Hz converter (C2..C6+ with sharps & flats supported)
const NOTE_SEMITONES: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

function noteToFrequency(noteRaw: string): number | null {
  if (!noteRaw || typeof noteRaw !== 'string') return null;
  const match = noteRaw.trim().match(/^([A-Ga-g])\s*([#♯b♭]?)\s*(-?\d)$/);
  if (!match) return null;

  const letter = match[1].toUpperCase();
  const accidental = match[2];
  const octave = parseInt(match[3], 10);
  const baseSemitone = NOTE_SEMITONES[letter];
  if (baseSemitone === undefined || Number.isNaN(octave)) return null;

  let offset = 0;
  if (accidental === '#' || accidental === '♯') offset = 1;
  else if (accidental === 'b' || accidental === '♭') offset = -1;

  const midi = (octave + 1) * 12 + baseSemitone + offset;
  if (midi < 24 || midi > 108) return null;

  return 440 * Math.pow(2, (midi - 69) / 12);
}

function normalizeComposition(comp: MusicComposition): NormalizedComposition {
  const rawChords = Array.isArray(comp.chords) ? comp.chords : [];
  const rawMelody = Array.isArray(comp.melody) ? comp.melody : [];
  const rawBass = Array.isArray(comp.bass) ? comp.bass : [];
  const rawDrums: CompositionDrums = {
    kick: Array.isArray(comp.drums?.kick) ? comp.drums.kick : [],
    snare: Array.isArray(comp.drums?.snare) ? comp.drums.snare : [],
    hihat: Array.isArray(comp.drums?.hihat) ? comp.drums.hihat : [],
  };

  // Detect 1-indexed chord bars vs 0-indexed chord bars
  const chordBarNumbers = rawChords
    .map((c) => c.bar)
    .filter((n) => typeof n === 'number' && !Number.isNaN(n));
  const chordsAreOneIndexed =
    chordBarNumbers.length > 0 &&
    Math.min(...chordBarNumbers) >= 1 &&
    !chordBarNumbers.includes(0);

  const normalizedChords = rawChords.map((c, idx) => {
    const barIdx =
      typeof c.bar === 'number' && !Number.isNaN(c.bar)
        ? chordsAreOneIndexed
          ? c.bar - 1
          : c.bar
        : idx;
    return { ...c, bar: Math.max(0, Math.floor(barIdx)) };
  });

  const maxMelodyStep = rawMelody.reduce(
    (max, n) => Math.max(max, (n.step ?? 0) + Math.max(1, n.durationSteps ?? 1) - 1),
    0
  );
  const maxBassStep = rawBass.reduce(
    (max, n) => Math.max(max, (n.step ?? 0) + Math.max(1, n.durationSteps ?? 1) - 1),
    0
  );
  const maxChordBar = normalizedChords.reduce((max, c) => Math.max(max, c.bar), 0);
  const maxDrumStep = Math.max(
    0,
    ...rawDrums.kick,
    ...rawDrums.snare,
    ...rawDrums.hihat
  );

  const inferredBars = Math.max(
    4,
    normalizedChords.length > 0 ? maxChordBar + 1 : 4,
    Math.ceil((Math.max(maxMelodyStep, maxBassStep, maxDrumStep) + 1) / 16)
  );
  const totalBars = Math.min(16, Math.max(2, inferredBars));
  const totalSteps = totalBars * 16;

  const chordsByBar = new Map<number, CompositionChord>();
  normalizedChords.forEach((chord) => {
    if (chord.bar >= 0 && chord.bar < totalBars) {
      chordsByBar.set(chord.bar, chord);
    }
  });
  // Fill any empty bar by cycling existing chords so harmonic bed never drops out
  if (normalizedChords.length > 0) {
    for (let b = 0; b < totalBars; b++) {
      if (!chordsByBar.has(b)) {
        const fallback = normalizedChords[b % normalizedChords.length];
        chordsByBar.set(b, { ...fallback, bar: b });
      }
    }
  }

  const melodyByStep = new Map<number, CompositionMelodyNote[]>();
  rawMelody.forEach((n) => {
    const s = Math.floor(n.step ?? 0);
    if (s >= 0 && s < totalSteps && n.note) {
      const existing = melodyByStep.get(s) || [];
      existing.push(n);
      melodyByStep.set(s, existing);
    }
  });

  const bassByStep = new Map<number, CompositionBassNote[]>();
  rawBass.forEach((n) => {
    const s = Math.floor(n.step ?? 0);
    if (s >= 0 && s < totalSteps && n.note) {
      const existing = bassByStep.get(s) || [];
      existing.push(n);
      bassByStep.set(s, existing);
    }
  });

  // If drum arrays only specify 0..15, repeat pattern across every bar
  const expandDrumPattern = (steps: number[]): Set<number> => {
    const set = new Set<number>();
    const valid = steps
      .map((s) => Math.floor(s))
      .filter((s) => !Number.isNaN(s) && s >= 0);
    if (valid.length === 0) return set;

    const isSingleBarPattern = Math.max(...valid) < 16 && totalBars > 1;
    if (isSingleBarPattern) {
      for (let b = 0; b < totalBars; b++) {
        valid.forEach((s) => set.add(b * 16 + s));
      }
    } else {
      valid.forEach((s) => {
        if (s < totalSteps) set.add(s);
      });
    }
    return set;
  };

  return {
    raw: comp,
    totalBars,
    totalSteps,
    chordsByBar,
    melodyByStep,
    bassByStep,
    kickSteps: expandDrumPattern(rawDrums.kick),
    snareSteps: expandDrumPattern(rawDrums.snare),
    hihatSteps: expandDrumPattern(rawDrums.hihat),
  };
}

function createNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * 1.0);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

interface SynthProfile {
  padCutoff: number;
  padDetune: number;
  leadWave: OscillatorType;
  leadCutoffPeak: number;
  leadCutoffBase: number;
  bassCutoff: number;
}

function getGenreSynthProfile(genre: string): SynthProfile {
  const g = (genre || '').toLowerCase();
  if (g.includes('synthwave') || g.includes('80s')) {
    return {
      padCutoff: 2100,
      padDetune: 8,
      leadWave: 'sawtooth',
      leadCutoffPeak: 3800,
      leadCutoffBase: 1100,
      bassCutoff: 620,
    };
  }
  if (g.includes('cyberpunk')) {
    return {
      padCutoff: 1900,
      padDetune: 10,
      leadWave: 'sawtooth',
      leadCutoffPeak: 4200,
      leadCutoffBase: 1200,
      bassCutoff: 760,
    };
  }
  if (g.includes('house') || g.includes('edm')) {
    return {
      padCutoff: 2000,
      padDetune: 6,
      leadWave: 'triangle',
      leadCutoffPeak: 3600,
      leadCutoffBase: 1300,
      bassCutoff: 580,
    };
  }
  if (g.includes('piano') || g.includes('cinematic')) {
    return {
      padCutoff: 1550,
      padDetune: 4,
      leadWave: 'triangle',
      leadCutoffPeak: 3000,
      leadCutoffBase: 900,
      bassCutoff: 420,
    };
  }
  if (g.includes('ambient') || g.includes('space')) {
    return {
      padCutoff: 1450,
      padDetune: 9,
      leadWave: 'sine',
      leadCutoffPeak: 2400,
      leadCutoffBase: 800,
      bassCutoff: 380,
    };
  }
  // Lo-Fi Chill default
  return {
    padCutoff: 1350,
    padDetune: 7,
    leadWave: 'triangle',
    leadCutoffPeak: 2500,
    leadCutoffBase: 850,
    bassCutoff: 440,
  };
}

// Unified synth scheduler used by both real-time AudioContext and OfflineAudioContext (.WAV export)
function scheduleCompositionStep(
  ctx: BaseAudioContext,
  destination: AudioNode,
  noiseBuffer: AudioBuffer,
  comp: NormalizedComposition,
  stepIndex: number,
  time: number,
  stepDuration: number,
  mutes: TrackMutes
): void {
  const profile = getGenreSynthProfile(comp.raw.genre);

  // 1. CHORDS TRACK (warm detuned triangle + sawtooth pad through lowpass filter)
  if (!mutes.chords && stepIndex % 16 === 0) {
    const barIndex = Math.floor(stepIndex / 16);
    const chord = comp.chordsByBar.get(barIndex);
    if (chord && Array.isArray(chord.notes) && chord.notes.length > 0) {
      const barDuration = stepDuration * 16;
      const validFreqs = chord.notes
        .map((n) => noteToFrequency(n))
        .filter((f): f is number => f !== null);

      if (validFreqs.length > 0) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(profile.padCutoff * 0.65, time);
        filter.frequency.linearRampToValueAtTime(profile.padCutoff, time + Math.min(0.25, barDuration * 0.2));
        filter.frequency.exponentialRampToValueAtTime(
          Math.max(420, profile.padCutoff * 0.55),
          time + barDuration
        );
        filter.Q.setValueAtTime(1.1, time);

        const padGain = ctx.createGain();
        const peakGain = 0.19 / Math.sqrt(validFreqs.length);
        const attack = Math.min(0.14, barDuration * 0.15);
        const release = Math.min(0.32, barDuration * 0.25);

        padGain.gain.setValueAtTime(0.0001, time);
        padGain.gain.linearRampToValueAtTime(peakGain, time + attack);
        padGain.gain.setValueAtTime(peakGain * 0.85, time + Math.max(attack, barDuration - release));
        padGain.gain.exponentialRampToValueAtTime(0.0001, time + barDuration + 0.08);

        filter.connect(padGain);
        padGain.connect(destination);

        validFreqs.forEach((freq) => {
          const osc1 = ctx.createOscillator();
          osc1.type = 'triangle';
          osc1.frequency.setValueAtTime(freq, time);
          osc1.detune.setValueAtTime(-profile.padDetune, time);

          const osc2 = ctx.createOscillator();
          osc2.type = 'sawtooth';
          osc2.frequency.setValueAtTime(freq, time);
          osc2.detune.setValueAtTime(profile.padDetune, time);

          const sawMix = ctx.createGain();
          sawMix.gain.setValueAtTime(0.32, time);

          osc1.connect(filter);
          osc2.connect(sawMix);
          sawMix.connect(filter);

          osc1.start(time);
          osc2.start(time);
          osc1.stop(time + barDuration + 0.12);
          osc2.stop(time + barDuration + 0.12);
        });
      }
    }
  }

  // 2. MELODY TRACK (expressive synth lead / pluck with filter envelope)
  if (!mutes.melody) {
    const notes = comp.melodyByStep.get(stepIndex);
    if (notes && notes.length > 0) {
      notes.forEach((item) => {
        const freq = noteToFrequency(item.note);
        if (!freq) return;

        const dur = Math.max(0.08, Math.max(1, item.durationSteps || 1) * stepDuration);
        const velocity = Math.min(1, Math.max(0.2, item.velocity ?? 0.82));

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.setValueAtTime(2.0, time);
        filter.frequency.setValueAtTime(profile.leadCutoffPeak, time);
        filter.frequency.exponentialRampToValueAtTime(
          profile.leadCutoffBase,
          time + Math.min(0.28, dur * 0.7)
        );

        const amp = ctx.createGain();
        const peak = 0.18 * velocity;
        amp.gain.setValueAtTime(0.0001, time);
        amp.gain.linearRampToValueAtTime(peak, time + 0.014);
        amp.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * 0.55), time + Math.min(0.14, dur * 0.5));
        amp.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.07);

        const oscMain = ctx.createOscillator();
        oscMain.type = profile.leadWave;
        oscMain.frequency.setValueAtTime(freq, time);

        const oscSub = ctx.createOscillator();
        oscSub.type = 'sine';
        oscSub.frequency.setValueAtTime(freq * 2, time);

        const harmonicMix = ctx.createGain();
        harmonicMix.gain.setValueAtTime(0.18, time);

        oscMain.connect(filter);
        oscSub.connect(harmonicMix);
        harmonicMix.connect(filter);
        filter.connect(amp);
        amp.connect(destination);

        oscMain.start(time);
        oscSub.start(time);
        oscMain.stop(time + dur + 0.1);
        oscSub.stop(time + dur + 0.1);
      });
    }
  }

  // 3. BASS TRACK (punchy sub-sine + warm lowpass triangle)
  if (!mutes.bass) {
    const bassNotes = comp.bassByStep.get(stepIndex);
    if (bassNotes && bassNotes.length > 0) {
      bassNotes.forEach((item) => {
        const freq = noteToFrequency(item.note);
        if (!freq) return;

        const dur = Math.max(0.09, Math.max(1, item.durationSteps || 1) * stepDuration);

        const subOsc = ctx.createOscillator();
        subOsc.type = 'sine';
        subOsc.frequency.setValueAtTime(freq, time);

        const bodyOsc = ctx.createOscillator();
        bodyOsc.type = 'triangle';
        bodyOsc.frequency.setValueAtTime(freq, time);

        const bassFilter = ctx.createBiquadFilter();
        bassFilter.type = 'lowpass';
        bassFilter.frequency.setValueAtTime(profile.bassCutoff, time);
        bassFilter.Q.setValueAtTime(1.4, time);

        const bassGain = ctx.createGain();
        bassGain.gain.setValueAtTime(0.0001, time);
        bassGain.gain.linearRampToValueAtTime(0.28, time + 0.01);
        bassGain.gain.setValueAtTime(0.23, time + Math.max(0.02, dur * 0.72));
        bassGain.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.05);

        const bodyMix = ctx.createGain();
        bodyMix.gain.setValueAtTime(0.45, time);

        subOsc.connect(bassGain);
        bodyOsc.connect(bassFilter);
        bassFilter.connect(bodyMix);
        bodyMix.connect(bassGain);
        bassGain.connect(destination);

        subOsc.start(time);
        bodyOsc.start(time);
        subOsc.stop(time + dur + 0.08);
        bodyOsc.stop(time + dur + 0.08);
      });
    }
  }

  // 4. DRUMS TRACK (Synthesized Kick, Snare, Hi-Hat)
  if (!mutes.drums) {
    // KICK: sine pitch-drop + subtle click transient
    if (comp.kickSteps.has(stepIndex)) {
      const kickOsc = ctx.createOscillator();
      kickOsc.type = 'sine';
      kickOsc.frequency.setValueAtTime(155, time);
      kickOsc.frequency.exponentialRampToValueAtTime(42, time + 0.105);

      const kickGain = ctx.createGain();
      kickGain.gain.setValueAtTime(0.0001, time);
      kickGain.gain.linearRampToValueAtTime(0.55, time + 0.004);
      kickGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.27);

      kickOsc.connect(kickGain);
      kickGain.connect(destination);

      kickOsc.start(time);
      kickOsc.stop(time + 0.29);

      // Kick transient click
      const clickOsc = ctx.createOscillator();
      clickOsc.type = 'triangle';
      clickOsc.frequency.setValueAtTime(320, time);
      clickOsc.frequency.exponentialRampToValueAtTime(65, time + 0.022);

      const clickGain = ctx.createGain();
      clickGain.gain.setValueAtTime(0.16, time);
      clickGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.025);

      clickOsc.connect(clickGain);
      clickGain.connect(destination);
      clickOsc.start(time);
      clickOsc.stop(time + 0.03);
    }

    // SNARE: filtered noise burst + crisp body tone
    if (comp.snareSteps.has(stepIndex)) {
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;

      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(1850, time);
      noiseFilter.Q.setValueAtTime(0.75, time);

      const noiseHp = ctx.createBiquadFilter();
      noiseHp.type = 'highpass';
      noiseHp.frequency.setValueAtTime(850, time);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.28, time);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);

      noise.connect(noiseFilter);
      noiseFilter.connect(noiseHp);
      noiseHp.connect(noiseGain);
      noiseGain.connect(destination);

      noise.start(time);
      noise.stop(time + 0.18);

      const bodyOsc = ctx.createOscillator();
      bodyOsc.type = 'triangle';
      bodyOsc.frequency.setValueAtTime(215, time);
      bodyOsc.frequency.exponentialRampToValueAtTime(115, time + 0.07);

      const bodyGain = ctx.createGain();
      bodyGain.gain.setValueAtTime(0.2, time);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.085);

      bodyOsc.connect(bodyGain);
      bodyGain.connect(destination);

      bodyOsc.start(time);
      bodyOsc.stop(time + 0.095);
    }

    // HI-HAT: crisp highpass-filtered noise tick
    if (comp.hihatSteps.has(stepIndex)) {
      const hhNoise = ctx.createBufferSource();
      hhNoise.buffer = noiseBuffer;

      const hhFilter = ctx.createBiquadFilter();
      hhFilter.type = 'highpass';
      hhFilter.frequency.setValueAtTime(7600, time);
      hhFilter.Q.setValueAtTime(1.1, time);

      const hhGain = ctx.createGain();
      const accent = stepIndex % 4 === 0 ? 0.14 : 0.095;
      hhGain.gain.setValueAtTime(accent, time);
      hhGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.048);

      hhNoise.connect(hhFilter);
      hhFilter.connect(hhGain);
      hhGain.connect(destination);

      hhNoise.start(time);
      hhNoise.stop(time + 0.06);
    }
  }
}

// Encode AudioBuffer to standard 16-bit PCM RIFF/WAVE Blob
function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataByteLength = numFrames * blockAlign;

  const arrayBuffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // 16-bit
  writeString(36, 'data');
  view.setUint32(40, dataByteLength, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      const int16 = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      view.setInt16(offset, Math.round(int16), true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

function slugifyTitle(title: string): string {
  return (
    (title || 'ai-composition')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'ai-composition'
  );
}

function loadSavedTracks(): SavedMusicTrack[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(MUSIC_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MUSIC_MAX_TRACKS) as SavedMusicTrack[];
  } catch {
    return [];
  }
}

function saveTracksSafe(tracks: SavedMusicTrack[]): SavedMusicTrack[] {
  const capped = tracks.slice(0, MUSIC_MAX_TRACKS);
  if (typeof window === 'undefined') return capped;
  try {
    // Strip large audio data URLs from localStorage to stay well under quota (kept in memory for active session)
    const light = capped.map(
      ({ vocalAudioDataUrl: _omitVocal, songAudioDataUrl: _omitSong, ...rest }) => rest
    );
    window.localStorage.setItem(MUSIC_STORAGE_KEY, JSON.stringify(light));
  } catch {
    // ignore storage quota errors gracefully
  }
  return capped;
}

function getTrackTitle(track: SavedMusicTrack): string {
  return track.title || track.composition?.title || 'Untitled AI Song';
}

function getTrackGenre(track: SavedMusicTrack): string {
  return track.genre || track.composition?.genre || 'AI Music';
}

function getTrackMood(track: SavedMusicTrack): string {
  return track.mood || track.composition?.mood || 'Custom';
}

function getTrackBpm(track: SavedMusicTrack): number {
  return track.bpm || track.composition?.bpm || 100;
}

function isFullSongTrack(track: SavedMusicTrack): boolean {
  return Boolean(track.songAudioDataUrl || (track.mode === 'song' && !track.composition));
}

function formatSongEngineLabel(engine?: string, model?: string): string {
  const raw = (engine || model || '').trim();
  const lower = raw.toLowerCase();
  if (lower.includes('lyria-4') || lower.includes('lyria 4')) return 'Lyria 4';
  if (lower.includes('lyria-3-pro') || lower.includes('lyria 3 pro')) return 'Lyria 3 Pro';
  if (lower.includes('lyria-3-clip') || lower.includes('lyria 3 clip')) return 'Lyria 3 Clip';
  if (lower.includes('lyria-3') || lower.includes('lyria 3')) return 'Lyria 3';
  if (lower.includes('lyria')) return 'Google Lyria';
  return raw || 'AI Studio';
}

function getAudioExtensionFromMime(mimeType?: string, dataUrl?: string): string {
  const source = `${mimeType || ''} ${(dataUrl || '').slice(0, 48)}`.toLowerCase();
  if (source.includes('mpeg') || source.includes('mp3')) return 'mp3';
  if (source.includes('ogg')) return 'ogg';
  if (source.includes('flac')) return 'flac';
  if (source.includes('mp4') || source.includes('m4a') || source.includes('aac')) return 'm4a';
  if (source.includes('webm')) return 'webm';
  return 'wav';
}

async function decodeDataUrlToAudioBuffer(
  ctx: BaseAudioContext,
  dataUrl: string
): Promise<AudioBuffer | null> {
  try {
    const res = await fetch(dataUrl);
    const arrayBuf = await res.arrayBuffer();
    return await ctx.decodeAudioData(arrayBuf.slice(0));
  } catch {
    return null;
  }
}

function getBpmLabel(bpm: number): string {
  if (bpm < 85) return 'Chill / Downtempo';
  if (bpm < 105) return 'Mid-Tempo Groove';
  if (bpm < 126) return 'Upbeat / Driving';
  return 'High Energy';
}

export default function MusicStudioPage() {
  const { selectedModel } = useAIWorkspace();

  // Studio Mode & Composer Form State
  const [mode, setMode] = useState<StudioMode>('song');
  const [prompt, setPrompt] = useState('');
  const [genre, setGenre] = useState<string>('Lo-Fi Chill');
  const [mood, setMood] = useState<(typeof MOOD_PILLS)[number]>('Dreamy');
  const [bpm, setBpm] = useState<number>(84);
  const [bars, setBars] = useState<(typeof BAR_OPTIONS)[number]>(4);
  const [includeLyrics, setIncludeLyrics] = useState<boolean>(true);
  const [customLyrics, setCustomLyrics] = useState<string>('');
  const [vocalStyle, setVocalStyle] = useState<string>('Female Pop Vocals');
  const [voiceName, setVoiceName] = useState<string>('Kore');
  const [isSynthesizingVocals, setIsSynthesizingVocals] = useState<boolean>(false);
  const [editingLyrics, setEditingLyrics] = useState<boolean>(false);
  const [draftLyrics, setDraftLyrics] = useState<string>('');

  const [isComposing, setIsComposing] = useState(false);
  const [isExportingWav, setIsExportingWav] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Active Track & History
  const [activeTrack, setActiveTrack] = useState<SavedMusicTrack | null>(null);
  const [savedTracks, setSavedTracks] = useState<SavedMusicTrack[]>([]);
  const [copiedLyrics, setCopiedLyrics] = useState(false);
  const [isSongPlaying, setIsSongPlaying] = useState(false);
  const songAudioRef = useRef<HTMLAudioElement | null>(null);

  // Synth Transport & Mixer State
  const [isPlaying, setIsPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [liveBpm, setLiveBpm] = useState<number>(84);
  const [mutes, setMutes] = useState<TrackMutes>({
    vocals: false,
    melody: false,
    chords: false,
    bass: false,
    drums: false,
  });
  const [currentStep, setCurrentStep] = useState<number>(-1);
  const [selectedGridBar, setSelectedGridBar] = useState<number>(0);
  const [followPlayhead, setFollowPlayhead] = useState<boolean>(true);

  // Refs for jitter-free Web Audio scheduling & visualization
  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const noiseBufferRef = useRef<AudioBuffer | null>(null);
  const schedulerTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peakCapsRef = useRef<number[]>([]);

  const isPlayingRef = useRef(false);
  const nextStepToScheduleRef = useRef(0);
  const nextNoteTimeRef = useRef(0);
  const stepQueueRef = useRef<{ step: number; time: number }[]>([]);
  const liveBpmRef = useRef(liveBpm);
  const loopRef = useRef(loop);
  const mutesRef = useRef(mutes);
  const normalizedCompRef = useRef<NormalizedComposition | null>(null);
  const vocalBufferRef = useRef<AudioBuffer | null>(null);
  const vocalSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const vocalGainRef = useRef<GainNode | null>(null);
  const vocalPlayingRef = useRef<boolean>(false);
  const activeVocalUrlRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    liveBpmRef.current = liveBpm;
  }, [liveBpm]);

  useEffect(() => {
    loopRef.current = loop;
  }, [loop]);

  useEffect(() => {
    mutesRef.current = mutes;
    if (vocalGainRef.current && audioCtxRef.current) {
      vocalGainRef.current.gain.setTargetAtTime(
        mutes.vocals ? 0 : 1.25,
        audioCtxRef.current.currentTime,
        0.02
      );
    }
  }, [mutes]);

  useEffect(() => {
    activeVocalUrlRef.current = activeTrack?.vocalAudioDataUrl;
    vocalBufferRef.current = null;
    setDraftLyrics(activeTrack?.composition?.lyrics || activeTrack?.songLyrics || '');
    setEditingLyrics(false);
    setIsSongPlaying(false);
  }, [activeTrack]);

  const normalizedComp = useMemo(() => {
    if (!activeTrack?.composition) return null;
    return normalizeComposition(activeTrack.composition);
  }, [activeTrack]);

  useEffect(() => {
    normalizedCompRef.current = normalizedComp;
  }, [normalizedComp]);

  // Load persisted track history on mount
  useEffect(() => {
    const history = loadSavedTracks();
    setSavedTracks(history);
    if (history.length > 0) {
      setActiveTrack(history[0]);
      setLiveBpm(getTrackBpm(history[0]));
    }
  }, []);

  // Follow playhead bar in step grid
  useEffect(() => {
    if (followPlayhead && currentStep >= 0) {
      setSelectedGridBar(Math.floor(currentStep / 16));
    }
  }, [currentStep, followPlayhead]);

  const ensureAudioContext = useCallback(async (): Promise<AudioContext> => {
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtxCtor();

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-14, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(4, ctx.currentTime);
      compressor.attack.setValueAtTime(0.005, ctx.currentTime);
      compressor.release.setValueAtTime(0.18, ctx.currentTime);

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.92, ctx.currentTime);

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;

      compressor.connect(masterGain);
      masterGain.connect(analyser);
      analyser.connect(ctx.destination);

      const vocalGain = ctx.createGain();
      vocalGain.gain.setValueAtTime(mutesRef.current.vocals ? 0 : 1.25, ctx.currentTime);
      vocalGain.connect(compressor);

      audioCtxRef.current = ctx;
      masterGainRef.current = compressor as unknown as GainNode;
      vocalGainRef.current = vocalGain;
      analyserRef.current = analyser;
      noiseBufferRef.current = createNoiseBuffer(ctx);
    }

    if (audioCtxRef.current.state === 'suspended') {
      await audioCtxRef.current.resume();
    }

    return audioCtxRef.current;
  }, []);

  const stopActiveVocal = useCallback(() => {
    if (vocalSourceRef.current) {
      try {
        vocalSourceRef.current.onended = null;
        vocalSourceRef.current.stop();
        vocalSourceRef.current.disconnect();
      } catch {
        // already stopped
      }
      vocalSourceRef.current = null;
    }
    vocalPlayingRef.current = false;
  }, []);

  const triggerVocalAt = useCallback((ctx: AudioContext, startTime: number) => {
    const buf = vocalBufferRef.current;
    const gain = vocalGainRef.current;
    if (!buf || !gain || vocalPlayingRef.current) return;

    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(gain);
      vocalPlayingRef.current = true;
      vocalSourceRef.current = src;
      src.onended = () => {
        if (vocalSourceRef.current === src) {
          vocalSourceRef.current = null;
          vocalPlayingRef.current = false;
        }
      };
      src.start(startTime);
    } catch {
      vocalPlayingRef.current = false;
    }
  }, []);

  const stopSchedulerOnly = useCallback(() => {
    if (schedulerTimerRef.current !== null) {
      window.clearInterval(schedulerTimerRef.current);
      schedulerTimerRef.current = null;
    }
    stopActiveVocal();
    stepQueueRef.current = [];
    isPlayingRef.current = false;
    setIsPlaying(false);
  }, [stopActiveVocal]);

  const handleStop = useCallback(() => {
    stopSchedulerOnly();
    if (songAudioRef.current) {
      songAudioRef.current.pause();
      songAudioRef.current.currentTime = 0;
    }
    setIsSongPlaying(false);
    nextStepToScheduleRef.current = 0;
    setCurrentStep(-1);
    setSelectedGridBar(0);
  }, [stopSchedulerOnly]);

  const handleToggleSongPlay = useCallback(() => {
    const audioEl = songAudioRef.current;
    if (!audioEl) return;
    if (audioEl.paused) {
      void audioEl.play().catch(() => {
        setError('Playback was blocked by the browser. Click Play inside the audio bar.');
      });
    } else {
      audioEl.pause();
    }
  }, []);

  const handleDownloadFullSong = useCallback((track: SavedMusicTrack) => {
    if (!track.songAudioDataUrl) return;
    const ext = getAudioExtensionFromMime(track.songMimeType, track.songAudioDataUrl);
    const slug = slugifyTitle(getTrackTitle(track));
    const link = document.createElement('a');
    link.href = track.songAudioDataUrl;
    link.download = `${slug}.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setExportNotice(`Downloaded full song: ${slug}.${ext}`);
  }, []);

  const handlePause = useCallback(() => {
    stopSchedulerOnly();
  }, [stopSchedulerOnly]);

  const handlePlay = useCallback(async () => {
    const comp = normalizedCompRef.current;
    if (!comp) return;

    const ctx = await ensureAudioContext();
    const destination = masterGainRef.current;
    const noiseBuffer = noiseBufferRef.current;
    if (!destination || !noiseBuffer) return;

    // Decode AI Vocal WAV buffer once per track if present
    if (!vocalBufferRef.current && activeVocalUrlRef.current) {
      vocalBufferRef.current = await decodeDataUrlToAudioBuffer(ctx, activeVocalUrlRef.current);
    }

    if (schedulerTimerRef.current !== null) {
      window.clearInterval(schedulerTimerRef.current);
      schedulerTimerRef.current = null;
    }
    stopActiveVocal();

    if (nextStepToScheduleRef.current >= comp.totalSteps) {
      nextStepToScheduleRef.current = 0;
    }

    isPlayingRef.current = true;
    setIsPlaying(true);
    nextNoteTimeRef.current = ctx.currentTime + 0.05;
    stepQueueRef.current = [];

    // Trigger AI Vocal track right on beat 1 (if starting near start)
    if (nextStepToScheduleRef.current === 0 && vocalBufferRef.current) {
      triggerVocalAt(ctx, nextNoteTimeRef.current + 0.04);
    }

    const scheduleAheadSec = 0.12;
    const lookaheadMs = 25;

    const tick = () => {
      const currentComp = normalizedCompRef.current;
      const activeCtx = audioCtxRef.current;
      if (!isPlayingRef.current || !currentComp || !activeCtx) return;

      while (nextNoteTimeRef.current < activeCtx.currentTime + scheduleAheadSec) {
        const step = nextStepToScheduleRef.current;
        const stepDuration = 60 / Math.max(50, Math.min(200, liveBpmRef.current)) / 4;

        if (step === 0 && vocalBufferRef.current && !vocalPlayingRef.current) {
          triggerVocalAt(activeCtx, nextNoteTimeRef.current + 0.04);
        }

        scheduleCompositionStep(
          activeCtx,
          destination,
          noiseBuffer,
          currentComp,
          step,
          nextNoteTimeRef.current,
          stepDuration,
          mutesRef.current
        );

        stepQueueRef.current.push({ step, time: nextNoteTimeRef.current });

        nextNoteTimeRef.current += stepDuration;
        const nextStep = step + 1;

        if (nextStep >= currentComp.totalSteps) {
          if (loopRef.current) {
            nextStepToScheduleRef.current = 0;
          } else {
            // Schedule clean stop after the final step finishes
            const stopDelayMs = Math.max(
              50,
              (nextNoteTimeRef.current - activeCtx.currentTime) * 1000
            );
            if (schedulerTimerRef.current !== null) {
              window.clearInterval(schedulerTimerRef.current);
              schedulerTimerRef.current = null;
            }
            window.setTimeout(() => {
              if (!loopRef.current) {
                isPlayingRef.current = false;
                setIsPlaying(false);
                nextStepToScheduleRef.current = 0;
                setCurrentStep(-1);
              }
            }, stopDelayMs);
            break;
          }
        } else {
          nextStepToScheduleRef.current = nextStep;
        }
      }
    };

    tick();
    schedulerTimerRef.current = window.setInterval(tick, lookaheadMs);
  }, [ensureAudioContext, stopActiveVocal, triggerVocalAt]);

  const handleTogglePlay = useCallback(() => {
    if (isPlaying) {
      handlePause();
    } else {
      void handlePlay();
    }
  }, [isPlaying, handlePause, handlePlay]);

  // 60 FPS HTML5 Canvas Frequency & Waveform Visualizer + Audio-Synced Playhead
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) return;

    let phase = 0;

    const renderFrame = () => {
      rafRef.current = window.requestAnimationFrame(renderFrame);

      // Sync visual playhead to exact AudioContext clock
      const activeAudio = audioCtxRef.current;
      if (isPlayingRef.current && activeAudio && stepQueueRef.current.length > 0) {
        let latestStep: number | null = null;
        while (
          stepQueueRef.current.length > 0 &&
          stepQueueRef.current[0].time <= activeAudio.currentTime + 0.015
        ) {
          latestStep = stepQueueRef.current.shift()!.step;
        }
        if (latestStep !== null) {
          setCurrentStep(latestStep);
        }
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || height === 0) return;

      const targetW = Math.floor(width * dpr);
      const targetH = Math.floor(height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx2d.save();
      ctx2d.scale(dpr, dpr);

      // Dark studio deck canvas background
      const bgGrad = ctx2d.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, '#090d16');
      bgGrad.addColorStop(1, '#101827');
      ctx2d.fillStyle = bgGrad;
      ctx2d.fillRect(0, 0, width, height);

      // Subtle horizontal studio gridlines
      ctx2d.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx2d.lineWidth = 1;
      for (let i = 1; i <= 3; i++) {
        const y = (height / 4) * i;
        ctx2d.beginPath();
        ctx2d.moveTo(0, y);
        ctx2d.lineTo(width, y);
        ctx2d.stroke();
      }

      const analyser = analyserRef.current;
      const barCount = 48;

      if (peakCapsRef.current.length !== barCount) {
        peakCapsRef.current = new Array(barCount).fill(0);
      }

      if (analyser && isPlayingRef.current) {
        const freqData = new Uint8Array(analyser.frequencyBinCount);
        const timeData = new Uint8Array(analyser.fftSize);
        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(timeData);

        const gap = 3;
        const barWidth = Math.max(2, (width - 24 - gap * (barCount - 1)) / barCount);
        const startX = 12;

        for (let i = 0; i < barCount; i++) {
          // Focus on musical frequency bins (low to upper-mid)
          const binIndex = Math.min(
            freqData.length - 1,
            Math.floor(Math.pow(i / barCount, 1.35) * (freqData.length * 0.78))
          );
          const magnitude = freqData[binIndex] / 255;
          const barHeight = Math.max(4, magnitude * (height - 26));
          const x = startX + i * (barWidth + gap);
          const y = height - 10 - barHeight;

          // Smooth peak cap gravity
          if (barHeight > peakCapsRef.current[i]) {
            peakCapsRef.current[i] = barHeight;
          } else {
            peakCapsRef.current[i] = Math.max(4, peakCapsRef.current[i] - 1.35);
          }

          const barGrad = ctx2d.createLinearGradient(0, height - 10, 0, y);
          barGrad.addColorStop(0, '#10b981');
          barGrad.addColorStop(0.55, '#06b6d4');
          barGrad.addColorStop(1, '#8b5cf6');
          ctx2d.fillStyle = barGrad;

          ctx2d.beginPath();
          ctx2d.roundRect(x, y, barWidth, barHeight, [3, 3, 1, 1]);
          ctx2d.fill();

          // Peak cap dot
          const capY = height - 10 - peakCapsRef.current[i] - 4;
          ctx2d.fillStyle = 'rgba(226, 232, 240, 0.85)';
          ctx2d.fillRect(x, Math.max(6, capY), barWidth, 2);
        }

        // Translucent waveform overlay
        ctx2d.beginPath();
        ctx2d.strokeStyle = 'rgba(52, 211, 153, 0.42)';
        ctx2d.lineWidth = 1.6;
        const sliceW = width / timeData.length;
        for (let i = 0; i < timeData.length; i++) {
          const v = timeData[i] / 128.0 - 1.0;
          const wy = height * 0.48 + v * (height * 0.28);
          if (i === 0) ctx2d.moveTo(0, wy);
          else ctx2d.lineTo(i * sliceW, wy);
        }
        ctx2d.stroke();
      } else {
        // Serene ambient idle visualizer wave
        phase += 0.032;
        const gap = 3;
        const barWidth = Math.max(2, (width - 24 - gap * (barCount - 1)) / barCount);
        const startX = 12;

        for (let i = 0; i < barCount; i++) {
          const wave =
            (Math.sin(phase + i * 0.28) * 0.5 + 0.5) * 0.6 +
            (Math.cos(phase * 0.7 - i * 0.16) * 0.5 + 0.5) * 0.4;
          const barHeight = 6 + wave * 20;
          const x = startX + i * (barWidth + gap);
          const y = height - 10 - barHeight;

          ctx2d.fillStyle = 'rgba(16, 185, 129, 0.28)';
          ctx2d.beginPath();
          ctx2d.roundRect(x, y, barWidth, barHeight, [2, 2, 1, 1]);
          ctx2d.fill();
        }

        ctx2d.beginPath();
        ctx2d.strokeStyle = 'rgba(45, 212, 191, 0.35)';
        ctx2d.lineWidth = 1.5;
        for (let x = 0; x <= width; x += 6) {
          const wy =
            height * 0.48 +
            Math.sin(phase * 1.1 + x * 0.018) * 10 +
            Math.cos(phase * 0.6 + x * 0.008) * 5;
          if (x === 0) ctx2d.moveTo(x, wy);
          else ctx2d.lineTo(x, wy);
        }
        ctx2d.stroke();
      }

      ctx2d.restore();
    };

    rafRef.current = window.requestAnimationFrame(renderFrame);

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [activeTrack]);

  // Cleanly stop scheduler & close AudioContext on unmount
  useEffect(() => {
    return () => {
      if (schedulerTimerRef.current !== null) {
        window.clearInterval(schedulerTimerRef.current);
        schedulerTimerRef.current = null;
      }
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close().catch(() => {
          // ignore close error on unmount
        });
      }
    };
  }, []);

  // Compose or Generate Full AI Song via POST /api/v2/music
  const handleCompose = useCallback(
    async (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      const trimmed = prompt.trim();
      if (!trimmed || isComposing) return;

      handleStop();
      setError(null);
      setExportNotice(null);
      setIsComposing(true);
      const started = performance.now();

      try {
        const effectiveIncludeLyrics =
          mode === 'song' ? vocalStyle !== 'Instrumental Only' : includeLyrics;

        const res = await fetch('/api/v2/music', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getByokHeaders() },
          body: JSON.stringify({
            mode,
            prompt: trimmed,
            genre,
            mood,
            bpm,
            bars,
            includeLyrics: effectiveIncludeLyrics,
            customLyrics: customLyrics.trim() || undefined,
            vocalStyle: mode === 'song' ? vocalStyle : undefined,
            voiceName,
            provider: selectedModel.provider,
            model: selectedModel.model,
          }),
        });

        const data = (await res.json()) as MusicApiResponse;
        if (!res.ok || data.error || (!data.songAudioDataUrl && !data.composition)) {
          throw new Error(data.error || `Music generation failed (${res.status})`);
        }

        const latencyMs = Math.round(data.latencyMs ?? performance.now() - started);
        const comp = data.composition;
        const rawBpm = data.bpm ?? comp?.bpm;
        const resolvedBpm =
          typeof rawBpm === 'number' && rawBpm >= 60 && rawBpm <= 190
            ? Math.round(rawBpm)
            : bpm;

        const resolvedMode: StudioMode = data.songAudioDataUrl
          ? 'song'
          : data.mode === 'song' && !comp
            ? 'song'
            : 'synth';

        const track: SavedMusicTrack = {
          id: uid('trk'),
          mode: resolvedMode,
          prompt: trimmed,
          title: data.title || comp?.title || 'AI Studio Song',
          genre: data.genre || comp?.genre || genre,
          mood: data.mood || comp?.mood || mood,
          bpm: resolvedBpm,
          vocalStyle: mode === 'song' ? vocalStyle : undefined,
          songAudioDataUrl: data.songAudioDataUrl,
          songMimeType: data.songMimeType,
          songLyrics: data.songLyrics || comp?.lyrics || undefined,
          fallbackReason: data.fallbackReason,
          composition: comp ? { ...comp, bpm: resolvedBpm } : undefined,
          vocalAudioDataUrl: data.vocalAudioDataUrl,
          vocalVoice: data.vocalVoice || (effectiveIncludeLyrics ? voiceName : undefined),
          engine: data.engine || (data.songAudioDataUrl ? 'Google Lyria' : 'AI Composer'),
          provider: data.provider || selectedModel.provider,
          model: data.model || selectedModel.model,
          latencyMs,
          createdAt: Date.now(),
        };

        setActiveTrack(track);
        setLiveBpm(resolvedBpm);
        setSelectedGridBar(0);

        setSavedTracks((prev) => {
          const next = [track, ...prev.filter((t) => t.id !== track.id)];
          return saveTracksSafe(next);
        });

        recordUsageEvent({
          tool: 'music',
          provider: track.provider,
          model: track.model,
          latencyMs,
          promptChars: trimmed.length + customLyrics.length,
          responseChars: comp
            ? JSON.stringify(comp).length
            : (data.songLyrics?.length ?? 0) + 512,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to generate track.');
      } finally {
        setIsComposing(false);
      }
    },
    [
      mode,
      prompt,
      genre,
      mood,
      bpm,
      bars,
      includeLyrics,
      customLyrics,
      vocalStyle,
      voiceName,
      isComposing,
      selectedModel,
      handleStop,
    ]
  );

  // Re-synthesize AI Vocals for edited lyrics or voice change (or reload vocals on older saved track)
  const handleSynthesizeVocals = useCallback(
    async (lyricsOverride?: string, voiceOverride?: string) => {
      if (!activeTrack?.composition || isSynthesizingVocals) return;
      const targetLyrics = (
        lyricsOverride ??
        draftLyrics ??
        activeTrack.composition.lyrics ??
        ''
      ).trim();
      if (!targetLyrics) {
        setError('Please enter lyrics before synthesizing vocals.');
        return;
      }

      handleStop();
      setError(null);
      setIsSynthesizingVocals(true);

      try {
        const chosenVoice = voiceOverride || voiceName;
        const res = await fetch('/api/v2/music', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getByokHeaders() },
          body: JSON.stringify({
            mode: 'synth',
            synthesizeVocalOnly: true,
            customLyrics: targetLyrics,
            genre: activeTrack.composition.genre,
            mood: activeTrack.composition.mood,
            bpm: liveBpm,
            voiceName: chosenVoice,
            provider: selectedModel.provider,
            model: selectedModel.model,
          }),
        });

        const data = (await res.json()) as {
          vocalAudioDataUrl?: string;
          vocalVoice?: string;
          error?: string;
        };

        if (!res.ok || data.error || !data.vocalAudioDataUrl) {
          throw new Error(data.error || 'Could not synthesize AI vocals.');
        }

        const updated: SavedMusicTrack = {
          ...activeTrack,
          composition: { ...activeTrack.composition, lyrics: targetLyrics },
          vocalAudioDataUrl: data.vocalAudioDataUrl,
          vocalVoice: data.vocalVoice || chosenVoice,
        };

        activeVocalUrlRef.current = data.vocalAudioDataUrl;
        vocalBufferRef.current = null;
        setActiveTrack(updated);
        setEditingLyrics(false);
        setSavedTracks((prev) => {
          const next = prev.map((t) => (t.id === updated.id ? updated : t));
          return saveTracksSafe(next);
        });
        setExportNotice(`AI Vocals ready (${updated.vocalVoice}) — press Play to hear lyrics over the beat!`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Vocal synthesis failed.');
      } finally {
        setIsSynthesizingVocals(false);
      }
    },
    [activeTrack, draftLyrics, isSynthesizingVocals, voiceName, liveBpm, selectedModel, handleStop]
  );

  // 1-Click Export .WAV via OfflineAudioContext
  const handleExportWav = useCallback(
    async (trackToExport?: SavedMusicTrack) => {
      const target = trackToExport || activeTrack;
      if (!target?.composition || isExportingWav) return;

      setIsExportingWav(true);
      setExportNotice(null);
      setError(null);

      try {
        const comp = normalizeComposition(target.composition);
        const exportBpm =
          trackToExport && trackToExport.id !== activeTrack?.id
            ? target.composition.bpm || 100
            : liveBpm;
        const stepDuration = 60 / Math.max(50, Math.min(200, exportBpm)) / 4;
        const sampleRate = 44100;
        const tailSeconds = 1.25;
        const exportMutes =
          trackToExport && trackToExport.id !== activeTrack?.id
            ? { vocals: false, melody: false, chords: false, bass: false, drums: false }
            : mutes;

        const loopDuration = comp.totalSteps * stepDuration;
        let vocalBuf: AudioBuffer | null = null;
        if (target.vocalAudioDataUrl && !exportMutes.vocals) {
          const tempCtx = await ensureAudioContext();
          vocalBuf = await decodeDataUrlToAudioBuffer(tempCtx, target.vocalAudioDataUrl);
        }

        const totalLoops = vocalBuf
          ? Math.max(1, Math.ceil((vocalBuf.duration + 0.3) / Math.max(0.5, loopDuration)))
          : 1;
        const totalDuration = 0.06 + totalLoops * loopDuration + tailSeconds;
        const totalSamples = Math.ceil(totalDuration * sampleRate);

        const OfflineCtxCtor =
          window.OfflineAudioContext ||
          (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
            .webkitOfflineAudioContext;

        const offlineCtx = new OfflineCtxCtor(2, totalSamples, sampleRate);
        const noiseBuffer = createNoiseBuffer(offlineCtx);

        const compressor = offlineCtx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-14, 0);
        compressor.knee.setValueAtTime(18, 0);
        compressor.ratio.setValueAtTime(4, 0);
        compressor.attack.setValueAtTime(0.005, 0);
        compressor.release.setValueAtTime(0.18, 0);

        const masterGain = offlineCtx.createGain();
        masterGain.gain.setValueAtTime(0.92, 0);

        compressor.connect(masterGain);
        masterGain.connect(offlineCtx.destination);

        for (let l = 0; l < totalLoops; l++) {
          const loopOffset = 0.05 + l * loopDuration;
          for (let step = 0; step < comp.totalSteps; step++) {
            const stepTime = loopOffset + step * stepDuration;
            scheduleCompositionStep(
              offlineCtx,
              compressor,
              noiseBuffer,
              comp,
              step,
              stepTime,
              stepDuration,
              exportMutes
            );
          }
        }

        if (vocalBuf && target.vocalAudioDataUrl && !exportMutes.vocals) {
          const offlineVocal = await decodeDataUrlToAudioBuffer(offlineCtx, target.vocalAudioDataUrl);
          if (offlineVocal) {
            const vSrc = offlineCtx.createBufferSource();
            vSrc.buffer = offlineVocal;
            const vGain = offlineCtx.createGain();
            vGain.gain.setValueAtTime(1.25, 0);
            vSrc.connect(vGain);
            vGain.connect(compressor);
            vSrc.start(0.09);
          }
        }

        const renderedBuffer = await offlineCtx.startRendering();
        const wavBlob = encodeAudioBufferToWav(renderedBuffer);
        const url = URL.createObjectURL(wavBlob);
        const slug = slugifyTitle(target.composition.title);

        const link = document.createElement('a');
        link.href = url;
        link.download = `${slug}.wav`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
        setExportNotice(`Exported ${slug}.wav (${(wavBlob.size / 1024).toFixed(0)} KB, 16-bit PCM)`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'WAV export failed in this browser.');
      } finally {
        setIsExportingWav(false);
      }
    },
    [activeTrack, isExportingWav, liveBpm, mutes, ensureAudioContext]
  );

  const handleLoadTrack = useCallback(
    (track: SavedMusicTrack) => {
      handleStop();
      setActiveTrack(track);
      setLiveBpm(getTrackBpm(track));
      setSelectedGridBar(0);
      setExportNotice(null);
    },
    [handleStop]
  );

  const handleDeleteTrack = useCallback(
    (id: string) => {
      setSavedTracks((prev) => {
        const next = prev.filter((t) => t.id !== id);
        saveTracksSafe(next);
        return next;
      });
      if (activeTrack?.id === id) {
        handleStop();
        setActiveTrack(null);
      }
    },
    [activeTrack, handleStop]
  );

  const handleCopyLyrics = useCallback(async (lyrics: string) => {
    try {
      await navigator.clipboard.writeText(lyrics);
      setCopiedLyrics(true);
      window.setTimeout(() => setCopiedLyrics(false), 1800);
    } catch {
      // ignore
    }
  }, []);

  const toggleMute = useCallback((trackKey: keyof TrackMutes) => {
    setMutes((prev) => ({ ...prev, [trackKey]: !prev[trackKey] }));
  }, []);

  const activeBarIndex = currentStep >= 0 ? Math.floor(currentStep / 16) : -1;
  const activeStepInBar = currentStep >= 0 ? currentStep % 16 : -1;

  const gridBarBaseStep = selectedGridBar * 16;

  const activeTrackIsFullSong = activeTrack ? isFullSongTrack(activeTrack) : false;
  const activeTrackComposition = activeTrack?.composition ?? null;

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500/20 via-teal-500/20 to-cyan-500/20 border border-emerald-500/30 shadow-sm">
            <Music className="h-6 w-6 text-emerald-500" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                Song &amp; Music Studio 2.0
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-600 px-2.5 py-0.5 text-[11px] font-bold tracking-wider text-white shadow-sm">
                <Sparkles className="h-3 w-3" />
                LYRIA + SYNTH
              </span>
            </div>
            <p className="text-sm text-muted-foreground mt-1">
              Real AI Song Generation with studio sung lyrics via Google Lyria + Offline 5-Track Web Audio Synth Studio &amp; 1-click download.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground">
            <Cpu className="h-3.5 w-3.5 text-emerald-500" />
            <span className="text-foreground font-semibold">{selectedModel.label}</span>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground">
            <History className="h-3.5 w-3.5 text-cyan-500" />
            <span>
              {savedTracks.length} / {MUSIC_MAX_TRACKS} tracks
            </span>
          </div>
        </div>
      </div>

      {/* Prominent Top Mode Toggle */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <button
          type="button"
          disabled={isComposing}
          onClick={() => setMode('song')}
          className={cn(
            'relative flex items-start gap-3.5 rounded-2xl border p-4 text-left transition-all cursor-pointer',
            mode === 'song'
              ? 'border-fuchsia-500/60 bg-gradient-to-br from-fuchsia-500/12 via-violet-500/10 to-cyan-500/10 ring-1 ring-fuchsia-500/35 shadow-sm'
              : 'border-border bg-card/80 hover:border-fuchsia-500/35 hover:bg-muted/40'
          )}
        >
          <div
            className={cn(
              'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border',
              mode === 'song'
                ? 'border-fuchsia-500/40 bg-gradient-to-br from-fuchsia-500 to-violet-600 text-white shadow-sm'
                : 'border-border bg-muted text-muted-foreground'
            )}
          >
            <Headphones className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-foreground">
                Full AI Song (Sung Lyrics)
              </span>
              <span className="rounded-full bg-fuchsia-500/15 border border-fuchsia-500/30 px-2 py-0.5 text-[10px] font-bold text-fuchsia-600 dark:text-fuchsia-300">
                GOOGLE LYRIA
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Studio-grade singing vocals &amp; full instrumentation powered by Google Lyria 3/4. Write your own lyrics or let AI write &amp; sing them.
            </p>
          </div>
        </button>

        <button
          type="button"
          disabled={isComposing}
          onClick={() => setMode('synth')}
          className={cn(
            'relative flex items-start gap-3.5 rounded-2xl border p-4 text-left transition-all cursor-pointer',
            mode === 'synth'
              ? 'border-emerald-500/60 bg-gradient-to-br from-emerald-500/12 via-teal-500/10 to-cyan-500/10 ring-1 ring-emerald-500/35 shadow-sm'
              : 'border-border bg-card/80 hover:border-emerald-500/35 hover:bg-muted/40'
          )}
        >
          <div
            className={cn(
              'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border',
              mode === 'synth'
                ? 'border-emerald-500/40 bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm'
                : 'border-border bg-muted text-muted-foreground'
            )}
          >
            <Radio className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-foreground">
                Interactive 5-Track Synth (Offline / No Key)
              </span>
              <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
                ALWAYS FREE
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Browser Web Audio synthesizer with live stem mixer, 16-step grid, 60 FPS visualizer &amp; .WAV export. Works forever even without any API key.
            </p>
          </div>
        </button>
      </div>

      {/* Composer Controls Card */}
      <Card className="border-border/80 bg-card/90 backdrop-blur-sm shadow-sm overflow-hidden">
        <CardHeader
          className={cn(
            'pb-4 border-b border-border/60',
            mode === 'song'
              ? 'bg-gradient-to-r from-fuchsia-500/5 via-violet-500/5 to-cyan-500/5'
              : 'bg-gradient-to-r from-emerald-500/5 via-teal-500/5 to-cyan-500/5'
          )}
        >
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <Disc3
              className={cn(
                'h-4 w-4',
                mode === 'song' ? 'text-fuchsia-500' : 'text-emerald-500'
              )}
            />
            {mode === 'song' ? 'Full AI Song Producer (Google Lyria)' : 'AI 5-Track Synth Composer'}
          </CardTitle>
          <CardDescription className="text-xs">
            {mode === 'song'
              ? 'Describe the song concept, pick a genre, mood, and vocal style — Google Lyria generates a complete studio track with sung vocals.'
              : 'Describe the vibe, choose genre, mood, and tempo — AI composes synced Chords, Melody, Bass, Drums, and optional Lyrics.'}
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-5 space-y-5">
          <form onSubmit={handleCompose} className="space-y-5">
            {/* Prompt Input */}
            <div className="space-y-2.5">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  disabled={isComposing}
                  placeholder={
                    mode === 'song'
                      ? 'Describe your song... e.g., Uplifting synth-pop anthem about chasing neon skylines at midnight with soaring chorus'
                      : 'Describe your track... e.g., Dreamy midnight lo-fi beat with jazz piano chords and gentle rain mood'
                  }
                  className="flex-1 rounded-xl border border-input bg-background px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500/60 transition-all"
                />
                <Button
                  type="submit"
                  disabled={!prompt.trim() || isComposing}
                  className={cn(
                    'h-12 px-6 rounded-xl text-white font-semibold shadow-md border-0 gap-2 shrink-0 cursor-pointer',
                    mode === 'song'
                      ? 'bg-gradient-to-r from-fuchsia-500 via-violet-600 to-indigo-600 hover:from-fuchsia-600 hover:via-violet-700 hover:to-indigo-700 shadow-fuchsia-500/20'
                      : 'bg-gradient-to-r from-emerald-500 via-teal-600 to-cyan-600 hover:from-emerald-600 hover:via-teal-700 hover:to-cyan-700 shadow-emerald-500/20'
                  )}
                >
                  {isComposing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {mode === 'song' ? 'Producing Song...' : 'Composing...'}
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      {mode === 'song' ? 'Generate Full Song' : 'Compose Synth Track'}
                    </>
                  )}
                </Button>
              </div>

              {/* Quick Starter Prompts */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-muted-foreground mr-1">
                  Quick ideas:
                </span>
                {STARTER_PROMPTS.map((starter) => (
                  <button
                    key={starter.label}
                    type="button"
                    disabled={isComposing}
                    onClick={() => {
                      setPrompt(starter.prompt);
                      setGenre(starter.genre);
                      setMood(starter.mood);
                      setBpm(starter.bpm);
                    }}
                    className="rounded-full border border-border bg-muted/50 px-2.5 py-1 text-[11px] font-medium text-foreground hover:border-emerald-500/40 hover:bg-emerald-500/10 transition-colors"
                  >
                    {starter.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Genre Presets */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-muted-foreground">Genre Preset</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {GENRE_PRESETS.map((preset) => {
                  const active = genre === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={isComposing}
                      onClick={() => {
                        setGenre(preset.id);
                        setBpm(preset.defaultBpm);
                      }}
                      className={cn(
                        'rounded-xl border px-3 py-2 text-left transition-all',
                        active
                          ? 'border-emerald-500/60 bg-emerald-500/10 text-foreground shadow-sm ring-1 ring-emerald-500/30'
                          : 'border-border bg-background/60 text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                      )}
                    >
                      <div className="text-xs font-semibold truncate">{preset.label}</div>
                      <div className="text-[10px] opacity-75 mt-0.5">{preset.defaultBpm} BPM</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mood, BPM Slider, Bars & AI Lyrics Row */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
              {/* Mood Pills */}
              <div className="lg:col-span-5 space-y-2">
                <div className="text-xs font-medium text-muted-foreground">Mood</div>
                <div className="flex flex-wrap gap-1.5">
                  {MOOD_PILLS.map((m) => {
                    const active = mood === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        disabled={isComposing}
                        onClick={() => setMood(m)}
                        className={cn(
                          'rounded-full border px-3 py-1.5 text-xs font-medium transition-all',
                          active
                            ? 'border-teal-500/60 bg-teal-500/15 text-teal-700 dark:text-teal-300 font-semibold'
                            : 'border-border bg-background/60 text-muted-foreground hover:text-foreground hover:bg-muted/60'
                        )}
                      >
                        {m}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* BPM Slider (70..160) */}
              <div className="lg:col-span-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-muted-foreground">
                    Tempo ({getBpmLabel(bpm)})
                  </span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    {bpm} BPM
                  </span>
                </div>
                <input
                  type="range"
                  min={70}
                  max={160}
                  step={1}
                  value={bpm}
                  disabled={isComposing}
                  onChange={(e) => setBpm(Number(e.target.value))}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] font-mono text-muted-foreground">
                  <span>70</span>
                  <span>115</span>
                  <span>160</span>
                </div>
              </div>

              {/* Bars & AI Lyrics (Synth Mode) or Vocal Mode Summary (Full AI Song Mode) */}
              {mode === 'synth' ? (
                <div className="lg:col-span-3 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-muted-foreground">Length</span>
                    <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
                      {BAR_OPTIONS.map((b) => (
                        <button
                          key={b}
                          type="button"
                          disabled={isComposing}
                          onClick={() => setBars(b)}
                          className={cn(
                            'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                            bars === b
                              ? 'bg-background text-foreground shadow-sm'
                              : 'text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {b} Bars
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex items-center gap-2.5 rounded-xl border border-border bg-background/70 px-3 py-2 cursor-pointer hover:border-emerald-500/40 transition-colors">
                    <input
                      type="checkbox"
                      checked={includeLyrics}
                      disabled={isComposing}
                      onChange={(e) => setIncludeLyrics(e.target.checked)}
                      className="h-4 w-4 rounded accent-emerald-500 cursor-pointer"
                    />
                    <Mic2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                    <span className="text-xs font-medium text-foreground select-none">
                      AI Lyrics + Vocals
                    </span>
                  </label>
                </div>
              ) : (
                <div className="lg:col-span-3 rounded-xl border border-fuchsia-500/25 bg-fuchsia-500/[0.05] px-3.5 py-2.5 text-xs space-y-1">
                  <div className="font-semibold text-fuchsia-600 dark:text-fuchsia-300 flex items-center gap-1.5">
                    <Headphones className="h-3.5 w-3.5" />
                    Studio Vocal Render
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-snug">
                    {vocalStyle === 'Instrumental Only'
                      ? 'Full instrumental mix without singing vocals.'
                      : `Sung with ${vocalStyle}. Auto-falls back to Synth if key unavailable.`}
                  </p>
                </div>
              )}
            </div>

            {/* Full AI Song Mode: Vocal Style Pills + Prominent Lyrics Box */}
            {mode === 'song' && (
              <div className="rounded-xl border border-fuchsia-500/25 bg-gradient-to-br from-fuchsia-500/[0.05] via-violet-500/[0.04] to-transparent p-4 space-y-3.5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-fuchsia-600 dark:text-fuchsia-300">
                      <Mic2 className="h-3.5 w-3.5" />
                      Vocal Style
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      Choose singer vibe or Instrumental Only
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {VOCAL_STYLES.map((styleOpt) => {
                      const active = vocalStyle === styleOpt;
                      return (
                        <button
                          key={styleOpt}
                          type="button"
                          disabled={isComposing}
                          onClick={() => setVocalStyle(styleOpt)}
                          className={cn(
                            'rounded-full border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer',
                            active
                              ? 'border-fuchsia-500 bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-200 font-semibold shadow-sm'
                              : 'border-border bg-background/80 text-muted-foreground hover:text-foreground hover:border-fuchsia-500/35'
                          )}
                        >
                          {styleOpt}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="song-lyrics-box"
                      className="text-xs font-semibold text-foreground flex items-center gap-1.5"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-fuchsia-500" />
                      Song Lyrics
                    </label>
                    <span className="text-[11px] text-muted-foreground">
                      {vocalStyle === 'Instrumental Only'
                        ? 'Disabled for Instrumental Only'
                        : 'Optional — leave blank for AI to write & sing them'}
                    </span>
                  </div>
                  <textarea
                    id="song-lyrics-box"
                    value={customLyrics}
                    onChange={(e) => setCustomLyrics(e.target.value)}
                    disabled={isComposing || vocalStyle === 'Instrumental Only'}
                    rows={4}
                    placeholder="Write your own lyrics to be sung, or leave blank for AI to write & sing them..."
                    className={cn(
                      'w-full rounded-xl border border-border bg-background/90 px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-fuchsia-500 focus:ring-2 focus:ring-fuchsia-500/25 resize-y transition-all',
                      vocalStyle === 'Instrumental Only' && 'opacity-50 cursor-not-allowed'
                    )}
                  />
                </div>
              </div>
            )}

            {/* Synth Mode: AI Vocalist Voice & Optional Custom Lyrics */}
            {mode === 'synth' && includeLyrics && (
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.04] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
                    <Mic2 className="h-3.5 w-3.5" />
                    AI Vocalist Voice (Gemini TTS)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {VOCAL_VOICES.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        disabled={isComposing}
                        onClick={() => setVoiceName(v.id)}
                        className={cn(
                          'rounded-full border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer',
                          voiceName === v.id
                            ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-200'
                            : 'border-border bg-background/70 text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {v.label} · {v.style}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  value={customLyrics}
                  onChange={(e) => setCustomLyrics(e.target.value)}
                  disabled={isComposing}
                  rows={2}
                  placeholder="Optional: paste your own 4–6 lines of lyrics to be performed over the beat (leave blank and AI will write matching lyrics automatically)..."
                  className="w-full rounded-lg border border-border bg-background/80 px-3 py-2 text-xs text-foreground outline-none focus:border-emerald-500 resize-y"
                />
              </div>
            )}
          </form>

          {/* Error & Export Notices */}
          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="flex-1">{error}</div>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  className="opacity-70 hover:opacity-100"
                  aria-label="Dismiss error"
                >
                  <X className="h-4 w-4" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {exportNotice && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
              >
                <FileAudio className="h-4 w-4 shrink-0" />
                <span>{exportNotice}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </CardContent>
      </Card>

      {/* Fallback Notice Banner (if Lyria was unavailable and seamlessly fell back to Synth Studio) */}
      {!isComposing && activeTrack?.fallbackReason && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3.5 text-xs text-amber-800 dark:text-amber-200">
          <KeyRound className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" />
          <div className="space-y-1">
            <div className="font-semibold">
              Seamlessly switched to Offline 5-Track Synth Studio
            </div>
            <p className="opacity-90 leading-relaxed">
              {activeTrack.fallbackReason} — You can add or update your Gemini API key anytime using the{' '}
              <span className="font-semibold underline underline-offset-2">API Keys</span> button in the top Navbar to unlock Google Lyria full AI song generation.
            </p>
          </div>
        </div>
      )}

      {/* Active Studio Player (Full AI Song Player OR 5-Track Synth Deck) */}
      {isComposing ? (
        <Card className="border-border/80 bg-card">
          <CardContent className="py-16 flex flex-col items-center justify-center gap-3 text-center">
            <div
              className={cn(
                'relative flex h-14 w-14 items-center justify-center rounded-2xl border',
                mode === 'song'
                  ? 'bg-fuchsia-500/15 border-fuchsia-500/30'
                  : 'bg-emerald-500/15 border-emerald-500/30'
              )}
            >
              <Loader2
                className={cn(
                  'h-7 w-7 animate-spin',
                  mode === 'song' ? 'text-fuchsia-500' : 'text-emerald-500'
                )}
              />
            </div>
            <div className="text-base font-semibold">
              {mode === 'song'
                ? 'Producing Full AI Song with Google Lyria...'
                : 'Composing 5-Track Synth Arrangement...'}
            </div>
            <p className="text-xs text-muted-foreground max-w-md">
              {mode === 'song'
                ? `Synthesizing studio instrumentation & ${vocalStyle.toLowerCase()} in ${genre} (${bpm} BPM). This can take a few moments.`
                : `Generating chord progression, lead melody, sub-bassline, and drum groove in ${genre} (${bpm} BPM).`}
            </p>
          </CardContent>
        </Card>
      ) : activeTrack && activeTrackIsFullSong ? (
        <div className="space-y-6">
          {/* Full Song Studio Player Card */}
          <Card className="border-fuchsia-500/30 bg-card overflow-hidden shadow-lg">
            <CardContent className="p-0">
              <div className="bg-gradient-to-br from-fuchsia-950/85 via-violet-950/85 to-slate-950 text-white p-6 sm:p-8">
                <div className="flex flex-col md:flex-row items-center md:items-start gap-6">
                  {/* Album Art Gradient Disc (spinning while playing) */}
                  <div className="relative shrink-0">
                    <div
                      className={cn(
                        'relative flex h-36 w-36 sm:h-40 sm:w-40 items-center justify-center rounded-full bg-gradient-to-tr from-fuchsia-500 via-violet-500 to-cyan-400 p-1 shadow-2xl shadow-fuchsia-500/30',
                        isSongPlaying && 'animate-[spin_7s_linear_infinite]'
                      )}
                    >
                      <div className="relative flex h-full w-full items-center justify-center rounded-full bg-[radial-gradient(circle_at_30%_30%,#3b0764,#090d16_70%)] border border-white/20">
                        <div className="absolute inset-3 rounded-full border border-white/10" />
                        <div className="absolute inset-6 rounded-full border border-white/10" />
                        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-fuchsia-500 to-cyan-400 shadow-inner border-2 border-slate-950">
                          <Disc3 className="h-6 w-6 text-white" />
                        </div>
                      </div>
                    </div>
                    {isSongPlaying && (
                      <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-white shadow">
                        <Waves className="h-3 w-3" />
                        PLAYING
                      </span>
                    )}
                  </div>

                  {/* Song Metadata & Controls */}
                  <div className="flex-1 min-w-0 w-full space-y-4 text-center md:text-left">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-fuchsia-500 to-violet-500 px-3 py-0.5 text-[11px] font-bold tracking-wide text-white shadow-sm">
                          <Sparkles className="h-3 w-3" />
                          {formatSongEngineLabel(activeTrack.engine, activeTrack.model)}
                        </span>
                        <span className="rounded-full bg-white/10 border border-white/15 px-2.5 py-0.5 text-[11px] font-medium text-white/90">
                          {getTrackGenre(activeTrack)}
                        </span>
                        <span className="rounded-full bg-white/10 border border-white/15 px-2.5 py-0.5 text-[11px] font-medium text-white/90">
                          {getTrackMood(activeTrack)}
                        </span>
                        <span className="rounded-full bg-white/10 border border-white/15 px-2.5 py-0.5 text-[11px] font-mono text-cyan-200">
                          {getTrackBpm(activeTrack)} BPM
                        </span>
                        {activeTrack.vocalStyle && (
                          <span className="rounded-full bg-fuchsia-400/20 border border-fuchsia-300/30 px-2.5 py-0.5 text-[11px] font-medium text-fuchsia-100">
                            {activeTrack.vocalStyle}
                          </span>
                        )}
                      </div>

                      <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white truncate">
                        {getTrackTitle(activeTrack)}
                      </h2>
                      <p className="text-xs text-white/70 line-clamp-2 max-w-2xl">
                        {activeTrack.prompt}
                      </p>
                    </div>

                    {/* Audio Player & Action Buttons */}
                    {activeTrack.songAudioDataUrl ? (
                      <div className="space-y-3">
                        <audio
                          ref={songAudioRef}
                          controls
                          src={activeTrack.songAudioDataUrl}
                          onPlay={() => setIsSongPlaying(true)}
                          onPause={() => setIsSongPlaying(false)}
                          onEnded={() => setIsSongPlaying(false)}
                          className="w-full h-11 rounded-xl accent-fuchsia-500"
                        />

                        <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5">
                          <Button
                            type="button"
                            onClick={handleToggleSongPlay}
                            className="h-10 px-5 gap-2 rounded-xl bg-white text-slate-950 hover:bg-white/90 font-semibold border-0 shadow-sm cursor-pointer"
                          >
                            {isSongPlaying ? (
                              <>
                                <Pause className="h-4 w-4" />
                                Pause Song
                              </>
                            ) : (
                              <>
                                <Play className="h-4 w-4" />
                                Play Song
                              </>
                            )}
                          </Button>

                          <Button
                            type="button"
                            onClick={() => handleDownloadFullSong(activeTrack)}
                            className="h-10 px-5 gap-2 rounded-xl bg-gradient-to-r from-fuchsia-500 to-cyan-500 hover:from-fuchsia-600 hover:to-cyan-600 text-white font-semibold border-0 shadow-sm cursor-pointer"
                          >
                            <Download className="h-4 w-4" />
                            Download Full Song (.
                            {getAudioExtensionFromMime(
                              activeTrack.songMimeType,
                              activeTrack.songAudioDataUrl
                            )}
                            )
                          </Button>

                          <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-mono text-white/80">
                            <Clock className="h-3 w-3" />
                            {(activeTrack.latencyMs / 1000).toFixed(2)}s
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-white/15 bg-white/5 p-4 text-left space-y-2.5">
                        <p className="text-xs text-white/80 leading-relaxed">
                          This song&apos;s audio file was only cached for its original browser session to keep local storage fast and within quota. Load its prompt back into the studio to generate a fresh render!
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setMode('song');
                            setPrompt(activeTrack.prompt);
                            setGenre(getTrackGenre(activeTrack));
                            setBpm(getTrackBpm(activeTrack));
                            if (activeTrack.vocalStyle) setVocalStyle(activeTrack.vocalStyle);
                            if (activeTrack.songLyrics) setCustomLyrics(activeTrack.songLyrics);
                            if (typeof window !== 'undefined') {
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }
                          }}
                          className="gap-1.5 bg-white text-slate-950 hover:bg-white/90 border-0 cursor-pointer"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Load Prompt &amp; Lyrics to Regenerate
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Full Sung Lyrics Display Card */}
          {(activeTrack.songLyrics || activeTrack.composition?.lyrics) && (
            <Card className="border-border/80 bg-card">
              <CardHeader className="pb-3 flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <Mic2 className="h-4 w-4 text-fuchsia-500" />
                    Sung Lyrics — {getTrackTitle(activeTrack)}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Lyrics performed by the AI vocalist in this studio render.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void handleCopyLyrics(
                      activeTrack.songLyrics || activeTrack.composition?.lyrics || ''
                    )
                  }
                  className="h-8 gap-1.5 text-xs shrink-0 cursor-pointer"
                >
                  {copiedLyrics ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                      Copied Lyrics
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Lyrics
                    </>
                  )}
                </Button>
              </CardHeader>
              <CardContent>
                <div className="rounded-xl border border-border/70 bg-muted/30 p-4 sm:p-5 whitespace-pre-wrap text-sm leading-relaxed text-foreground/90 font-medium">
                  {(activeTrack.songLyrics || activeTrack.composition?.lyrics || '').trim()}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      ) : activeTrack && activeTrackComposition && normalizedComp ? (
        <div className="space-y-6">
          <Card className="border-border/80 bg-card overflow-hidden shadow-md">
            {/* Track Metadata Header */}
            <CardHeader className="pb-4 border-b border-border/60 bg-gradient-to-r from-emerald-500/10 via-teal-500/5 to-cyan-500/10">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-xl font-bold tracking-tight">
                      {activeTrackComposition.title}
                    </CardTitle>
                    <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      {activeTrackComposition.key || 'C Minor'}
                    </span>
                    <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-[11px] font-medium">
                      {activeTrackComposition.genre}
                    </span>
                    <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-[11px] font-medium">
                      {activeTrackComposition.mood}
                    </span>
                    <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-mono text-cyan-700 dark:text-cyan-300">
                      {activeTrack.engine}
                    </span>
                  </div>
                  {activeTrackComposition.description && (
                    <CardDescription className="text-xs max-w-3xl">
                      {activeTrackComposition.description}
                    </CardDescription>
                  )}
                </div>

                {/* Export WAV CTA */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background/70 px-2.5 py-1 text-[11px] font-mono text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    {(activeTrack.latencyMs / 1000).toFixed(2)}s
                  </span>
                  <Button
                    type="button"
                    disabled={isExportingWav}
                    onClick={() => void handleExportWav()}
                    className="gap-2 bg-gradient-to-r from-emerald-500 to-cyan-600 hover:from-emerald-600 hover:to-cyan-700 text-white border-0 shadow-sm"
                  >
                    {isExportingWav ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Rendering .WAV...
                      </>
                    ) : (
                      <>
                        <Download className="h-4 w-4" />
                        Export .WAV
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-5 space-y-5">
              {/* Live 60 FPS Frequency Visualizer Canvas */}
              <div className="relative rounded-2xl overflow-hidden border border-slate-800 bg-[#090d16] shadow-inner">
                <canvas
                  ref={canvasRef}
                  className="block w-full h-44 sm:h-52"
                />
                <div className="pointer-events-none absolute top-3 left-3.5 right-3.5 flex items-center justify-between text-[11px] font-mono">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-emerald-300 border border-emerald-500/30 backdrop-blur-sm">
                    <Waves className="h-3.5 w-3.5" />
                    {isPlaying ? 'LIVE WEB AUDIO SYNTH • 60 FPS' : 'SYNTH READY • PRESS PLAY'}
                  </span>
                  <span className="rounded-full bg-black/55 px-2.5 py-1 text-slate-300 border border-white/10 backdrop-blur-sm">
                    {currentStep >= 0
                      ? `BAR ${activeBarIndex + 1}/${normalizedComp.totalBars} • STEP ${activeStepInBar + 1}/16`
                      : `${normalizedComp.totalBars} BARS • ${normalizedComp.totalSteps} STEPS`}
                  </span>
                </div>
              </div>

              {/* Interactive Transport & Mixer Controls */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center rounded-xl border border-border/80 bg-muted/30 p-4">
                {/* Transport Buttons */}
                <div className="lg:col-span-4 flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    onClick={handleTogglePlay}
                    className={cn(
                      'h-10 px-5 gap-2 font-semibold border-0 text-white shadow-sm',
                      isPlaying
                        ? 'bg-amber-500 hover:bg-amber-600'
                        : 'bg-emerald-500 hover:bg-emerald-600'
                    )}
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="h-4 w-4" />
                        Pause
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4" />
                        Play
                      </>
                    )}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleStop}
                    className="h-10 px-3.5 gap-1.5"
                    title="Stop & Reset Playhead"
                  >
                    <Square className="h-3.5 w-3.5" />
                    Stop
                  </Button>

                  <Button
                    type="button"
                    variant={loop ? 'secondary' : 'outline'}
                    onClick={() => setLoop((l) => !l)}
                    className={cn(
                      'h-10 px-3.5 gap-1.5',
                      loop &&
                        'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    )}
                    title="Toggle Loop"
                  >
                    <Repeat className="h-3.5 w-3.5" />
                    Loop {loop ? 'On' : 'Off'}
                  </Button>
                </div>

                {/* Live BPM Override Slider */}
                <div className="lg:col-span-3 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-muted-foreground flex items-center gap-1">
                      <Sliders className="h-3 w-3" />
                      Live BPM
                    </span>
                    <span className="font-mono font-bold text-foreground">{liveBpm} BPM</span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={180}
                    step={1}
                    value={liveBpm}
                    onChange={(e) => setLiveBpm(Number(e.target.value))}
                    className="w-full accent-teal-500 cursor-pointer"
                  />
                </div>

                {/* Per-Track Mute Buttons */}
                <div className="lg:col-span-5 space-y-1.5">
                  <div className="text-[11px] font-medium text-muted-foreground">
                    5-Track Stem Mixer (Click to Mute / Unmute)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                    {(
                      [
                        { key: 'vocals', label: 'Vocals', color: 'border-rose-500/50 bg-rose-500/15 text-rose-700 dark:text-rose-300' },
                        { key: 'melody', label: 'Melody', color: 'border-cyan-500/50 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300' },
                        { key: 'chords', label: 'Chords', color: 'border-violet-500/50 bg-violet-500/15 text-violet-700 dark:text-violet-300' },
                        { key: 'bass', label: 'Bass', color: 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300' },
                        { key: 'drums', label: 'Drums', color: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
                      ] as const
                    ).map((stem) => {
                      const isMuted = mutes[stem.key];
                      const noVocalAudio = stem.key === 'vocals' && !activeTrack?.vocalAudioDataUrl;
                      return (
                        <button
                          key={stem.key}
                          type="button"
                          onClick={() => toggleMute(stem.key)}
                          title={noVocalAudio ? 'Synthesize vocals below to hear this stem' : `Toggle ${stem.label}`}
                          className={cn(
                            'flex items-center justify-center gap-1 rounded-lg border px-2 py-2 text-xs font-semibold transition-all cursor-pointer',
                            isMuted || noVocalAudio
                              ? 'border-border bg-muted/60 text-muted-foreground line-through opacity-65'
                              : stem.color
                          )}
                        >
                          {isMuted || noVocalAudio ? (
                            <VolumeX className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <Volume2 className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span>{stem.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Chord Progression Bar */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Chord Progression ({normalizedComp.totalBars} Bars)
                  </h3>
                  <span className="text-[11px] text-muted-foreground">
                    Click a bar to inspect its 16-step pattern
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                  {Array.from({ length: normalizedComp.totalBars }).map((_, barIdx) => {
                    const chord = normalizedComp.chordsByBar.get(barIdx);
                    const isCurrentPlayingBar = activeBarIndex === barIdx;
                    const isInspectedBar = selectedGridBar === barIdx;
                    return (
                      <button
                        key={barIdx}
                        type="button"
                        onClick={() => {
                          setSelectedGridBar(barIdx);
                          setFollowPlayhead(false);
                        }}
                        className={cn(
                          'rounded-xl border p-3 text-left transition-all',
                          isCurrentPlayingBar
                            ? 'border-emerald-500 bg-emerald-500/15 ring-2 ring-emerald-500/35 shadow-sm'
                            : isInspectedBar
                              ? 'border-cyan-500/60 bg-cyan-500/10'
                              : 'border-border bg-background/70 hover:bg-muted/50'
                        )}
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono text-muted-foreground">
                          <span>BAR {barIdx + 1}</span>
                          {isCurrentPlayingBar && (
                            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                          )}
                        </div>
                        <div className="text-base font-bold text-foreground mt-0.5 truncate">
                          {chord?.name || '—'}
                        </div>
                        <div className="text-[10px] font-mono text-muted-foreground truncate mt-1">
                          {chord?.notes?.join(' ') || 'Rest'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 16-Step Sequencer Grid */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Step Pattern Grid — Bar {selectedGridBar + 1}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setFollowPlayhead((f) => !f)}
                      className={cn(
                        'rounded-full border px-2.5 py-0.5 text-[10px] font-medium transition-colors',
                        followPlayhead
                          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'border-border bg-muted text-muted-foreground'
                      )}
                    >
                      Auto-Follow {followPlayhead ? 'On' : 'Off'}
                    </button>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-sm bg-cyan-500" /> Melody
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-sm bg-amber-500" /> Bass
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-sm bg-emerald-500" /> Drums
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-border bg-background/70 p-3">
                  <div className="min-w-[640px] space-y-1.5">
                    {/* Beat / Step Ruler */}
                    <div className="grid grid-cols-[76px_repeat(16,minmax(0,1fr))] gap-1 items-center text-[10px] font-mono text-muted-foreground pb-1">
                      <span>TRACK</span>
                      {Array.from({ length: 16 }).map((_, s) => {
                        const isLiveCol =
                          activeBarIndex === selectedGridBar && activeStepInBar === s;
                        return (
                          <div
                            key={s}
                            className={cn(
                              'text-center rounded py-0.5 transition-colors',
                              isLiveCol
                                ? 'bg-emerald-500 text-white font-bold'
                                : s % 4 === 0
                                  ? 'text-foreground font-semibold'
                                  : 'opacity-70'
                            )}
                          >
                            {s + 1}
                          </div>
                        );
                      })}
                    </div>

                    {/* Melody Row */}
                    <div className="grid grid-cols-[76px_repeat(16,minmax(0,1fr))] gap-1 items-center">
                      <span className="text-[11px] font-semibold text-cyan-600 dark:text-cyan-400">
                        Melody
                      </span>
                      {Array.from({ length: 16 }).map((_, s) => {
                        const absStep = gridBarBaseStep + s;
                        const notes = normalizedComp.melodyByStep.get(absStep);
                        const hasNote = Boolean(notes && notes.length > 0);
                        const isLiveCol =
                          activeBarIndex === selectedGridBar && activeStepInBar === s;
                        return (
                          <div
                            key={s}
                            title={hasNote ? notes!.map((n) => n.note).join(', ') : undefined}
                            className={cn(
                              'h-7 rounded-md border flex items-center justify-center text-[9px] font-mono transition-all',
                              hasNote
                                ? mutes.melody
                                  ? 'border-border bg-muted text-muted-foreground opacity-50'
                                  : 'border-cyan-500/60 bg-cyan-500/25 text-cyan-800 dark:text-cyan-200 font-semibold'
                                : s % 4 === 0
                                  ? 'border-border/70 bg-muted/40'
                                  : 'border-border/40 bg-muted/20',
                              isLiveCol && 'ring-2 ring-emerald-400 scale-[1.04]'
                            )}
                          >
                            {hasNote ? notes![0].note : ''}
                          </div>
                        );
                      })}
                    </div>

                    {/* Bass Row */}
                    <div className="grid grid-cols-[76px_repeat(16,minmax(0,1fr))] gap-1 items-center">
                      <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                        Bass
                      </span>
                      {Array.from({ length: 16 }).map((_, s) => {
                        const absStep = gridBarBaseStep + s;
                        const notes = normalizedComp.bassByStep.get(absStep);
                        const hasNote = Boolean(notes && notes.length > 0);
                        const isLiveCol =
                          activeBarIndex === selectedGridBar && activeStepInBar === s;
                        return (
                          <div
                            key={s}
                            title={hasNote ? notes!.map((n) => n.note).join(', ') : undefined}
                            className={cn(
                              'h-7 rounded-md border flex items-center justify-center text-[9px] font-mono transition-all',
                              hasNote
                                ? mutes.bass
                                  ? 'border-border bg-muted text-muted-foreground opacity-50'
                                  : 'border-amber-500/60 bg-amber-500/25 text-amber-800 dark:text-amber-200 font-semibold'
                                : s % 4 === 0
                                  ? 'border-border/70 bg-muted/40'
                                  : 'border-border/40 bg-muted/20',
                              isLiveCol && 'ring-2 ring-emerald-400 scale-[1.04]'
                            )}
                          >
                            {hasNote ? notes![0].note : ''}
                          </div>
                        );
                      })}
                    </div>

                    {/* Drum Rows: Kick, Snare, Hi-Hat */}
                    {(
                      [
                        { label: 'Kick', set: normalizedComp.kickSteps, activeClass: 'border-emerald-500/60 bg-emerald-500/35' },
                        { label: 'Snare', set: normalizedComp.snareSteps, activeClass: 'border-teal-500/60 bg-teal-500/35' },
                        { label: 'Hi-Hat', set: normalizedComp.hihatSteps, activeClass: 'border-sky-500/60 bg-sky-500/30' },
                      ] as const
                    ).map((drumRow) => (
                      <div
                        key={drumRow.label}
                        className="grid grid-cols-[76px_repeat(16,minmax(0,1fr))] gap-1 items-center"
                      >
                        <span className="text-[11px] font-medium text-muted-foreground">
                          {drumRow.label}
                        </span>
                        {Array.from({ length: 16 }).map((_, s) => {
                          const absStep = gridBarBaseStep + s;
                          const active = drumRow.set.has(absStep);
                          const isLiveCol =
                            activeBarIndex === selectedGridBar && activeStepInBar === s;
                          return (
                            <div
                              key={s}
                              className={cn(
                                'h-6 rounded-md border transition-all flex items-center justify-center',
                                active
                                  ? mutes.drums
                                    ? 'border-border bg-muted opacity-45'
                                    : drumRow.activeClass
                                  : s % 4 === 0
                                    ? 'border-border/70 bg-muted/40'
                                    : 'border-border/40 bg-muted/20',
                                isLiveCol && 'ring-2 ring-emerald-400 scale-[1.04]'
                              )}
                            >
                              {active && (
                                <span
                                  className={cn(
                                    'h-2 w-2 rounded-full',
                                    mutes.drums ? 'bg-muted-foreground' : 'bg-white/90'
                                  )}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* AI Lyrics & Vocal Studio Card (always accessible so users can add/edit/sing lyrics on any synth track) */}
          <Card className="border-border/80 bg-card">
            <CardHeader className="pb-3 flex flex-wrap flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base font-semibold flex flex-wrap items-center gap-2">
                  <Mic2 className="h-4 w-4 text-rose-500" />
                  AI Lyrics &amp; Vocal Track — {activeTrackComposition.title}
                  {activeTrack.vocalAudioDataUrl ? (
                    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300 ring-1 ring-emerald-500/30">
                      VOCALS READY · {activeTrack.vocalVoice || voiceName}
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-300">
                      INSTRUMENTAL ONLY
                    </span>
                  )}
                </CardTitle>
                <CardDescription className="text-xs">
                  {activeTrack.vocalAudioDataUrl
                    ? 'Press Play above to hear the AI vocalist perform these lyrics synced over your beat (included in .WAV export).'
                    : 'Write or edit lyrics below and click "Synthesize AI Vocals" to layer singing/vocals onto this beat.'}
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!activeTrack.vocalAudioDataUrl && activeTrackComposition.lyrics?.trim() && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={isSynthesizingVocals}
                    onClick={() => void handleSynthesizeVocals(activeTrackComposition.lyrics || '', voiceName)}
                    className="h-8 gap-1.5 text-xs bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                  >
                    {isSynthesizingVocals ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Mic2 className="h-3.5 w-3.5" />
                    )}
                    Synthesize AI Vocals
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setDraftLyrics(activeTrackComposition.lyrics || '');
                    setEditingLyrics((prev) => !prev);
                  }}
                  className="h-8 text-xs cursor-pointer"
                >
                  {editingLyrics ? 'Cancel Edit' : 'Edit & Re-Sing'}
                </Button>
                {activeTrackComposition.lyrics?.trim() && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleCopyLyrics(activeTrackComposition.lyrics || '')}
                    className="h-8 gap-1.5 text-xs shrink-0 cursor-pointer"
                  >
                    {copiedLyrics ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </>
                    )}
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {editingLyrics || !activeTrackComposition.lyrics?.trim() ? (
                <div className="space-y-3">
                  <textarea
                    value={draftLyrics}
                    onChange={(e) => setDraftLyrics(e.target.value)}
                    rows={5}
                    placeholder="Write 4–6 lines of lyrics here..."
                    className="w-full rounded-xl border border-border bg-background p-3.5 text-sm outline-none focus:border-rose-500 resize-y"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {VOCAL_VOICES.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setVoiceName(v.id)}
                          className={cn(
                            'rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer',
                            voiceName === v.id
                              ? 'border-rose-500 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                              : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {v.label}
                        </button>
                      ))}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isSynthesizingVocals || !draftLyrics.trim()}
                      onClick={() => void handleSynthesizeVocals(draftLyrics, voiceName)}
                      className="bg-gradient-to-r from-rose-500 to-pink-600 text-white hover:opacity-95 cursor-pointer"
                    >
                      {isSynthesizingVocals ? (
                        <>
                          <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                          Synthesizing Vocals...
                        </>
                      ) : (
                        <>
                          <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                          Sing Updated Lyrics
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-border/70 bg-muted/30 p-4 space-y-2">
                  {activeTrackComposition.lyrics
                    .trim()
                    .split(/\r?\n/)
                    .filter((l) => l.trim().length > 0)
                    .map((line, lIdx, allLines) => {
                      const activeLineIdx =
                        isPlaying && normalizedComp && currentStep >= 0
                          ? Math.min(
                              allLines.length - 1,
                              Math.floor((currentStep / Math.max(1, normalizedComp.totalSteps)) * allLines.length)
                            )
                          : -1;
                      const isActiveLine = activeLineIdx === lIdx;
                      return (
                        <p
                          key={lIdx}
                          className={cn(
                            'text-sm leading-relaxed transition-all px-2.5 py-1 rounded-lg',
                            isActiveLine
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-200 font-semibold translate-x-1'
                              : 'text-foreground/85'
                          )}
                        >
                          {line}
                        </p>
                      );
                    })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card className="border-dashed border-border/80 bg-muted/20">
          <CardContent className="py-14 flex flex-col items-center justify-center text-center gap-2.5">
            <div className="h-12 w-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center">
              <Music className="h-6 w-6 text-emerald-500" />
            </div>
            <p className="text-sm font-semibold text-foreground">No song or track loaded yet</p>
            <p className="text-xs text-muted-foreground max-w-md">
              Choose a quick idea above or enter your own prompt to produce a Full AI Song with Google Lyria or compose an Interactive 5-Track Synth arrangement.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Saved Songs & Tracks History */}
      <section className="space-y-4 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold tracking-tight flex items-center gap-2">
              <History className="h-4 w-4 text-cyan-500" />
              Saved Songs &amp; Tracks History
            </h2>
            <p className="text-xs text-muted-foreground">
              Up to {MUSIC_MAX_TRACKS} recent AI songs &amp; compositions — click any track to load and replay immediately.
            </p>
          </div>
          {savedTracks.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                handleStop();
                setSavedTracks([]);
                saveTracksSafe([]);
                setActiveTrack(null);
              }}
              className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear History
            </Button>
          )}
        </div>

        {savedTracks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border/70 bg-muted/20 p-8 text-center text-xs text-muted-foreground">
            Generated songs and synth tracks will automatically appear here for 1-click replay and download.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {savedTracks.map((track) => {
              const isSelected = activeTrack?.id === track.id;
              const isSong = isFullSongTrack(track);
              const trackTitle = getTrackTitle(track);
              const trackGenre = getTrackGenre(track);
              const trackMood = getTrackMood(track);
              const trackBpm = getTrackBpm(track);
              const hasLyrics = Boolean(track.songLyrics || track.composition?.lyrics);
              const canDownload = Boolean(track.songAudioDataUrl || track.composition);

              return (
                <Card
                  key={track.id}
                  className={cn(
                    'transition-all border-border/80 bg-card hover:border-emerald-500/40',
                    isSelected &&
                      (isSong
                        ? 'border-fuchsia-500/60 ring-1 ring-fuchsia-500/30 bg-fuchsia-500/5'
                        : 'border-emerald-500/60 ring-1 ring-emerald-500/30 bg-emerald-500/5')
                  )}
                >
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-foreground truncate flex items-center gap-1.5">
                          {isSelected && (isPlaying || isSongPlaying) && (
                            <span
                              className={cn(
                                'h-2 w-2 rounded-full animate-pulse shrink-0',
                                isSong ? 'bg-fuchsia-500' : 'bg-emerald-500'
                              )}
                            />
                          )}
                          <span className="truncate">{trackTitle}</span>
                        </div>
                        <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">
                          {track.prompt}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-mono font-semibold">
                        {trackBpm} BPM
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span
                        className={cn(
                          'rounded-md px-2 py-0.5 font-semibold',
                          isSong
                            ? 'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300'
                            : 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                        )}
                      >
                        {isSong ? formatSongEngineLabel(track.engine, track.model) : '5-Track Synth'}
                      </span>
                      <span className="rounded-md bg-muted/70 px-2 py-0.5">
                        {trackGenre}
                      </span>
                      <span className="rounded-md bg-muted/70 px-2 py-0.5">
                        {trackMood}
                      </span>
                      {track.composition?.key && (
                        <span className="rounded-md bg-muted/70 px-2 py-0.5 font-mono">
                          {track.composition.key}
                        </span>
                      )}
                      {hasLyrics && (
                        <span className="rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2 py-0.5">
                          Lyrics
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant={isSelected ? 'default' : 'secondary'}
                        onClick={() => handleLoadTrack(track)}
                        className={cn(
                          'flex-1 h-8 gap-1.5 text-xs cursor-pointer',
                          isSelected &&
                            (isSong
                              ? 'bg-fuchsia-500 hover:bg-fuchsia-600 text-white border-0'
                              : 'bg-emerald-500 hover:bg-emerald-600 text-white border-0')
                        )}
                      >
                        <Play className="h-3.5 w-3.5" />
                        {isSelected ? 'Loaded in Player' : 'Load & Replay'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!canDownload || (!track.songAudioDataUrl && isExportingWav)}
                        onClick={() => {
                          if (track.songAudioDataUrl) {
                            handleDownloadFullSong(track);
                          } else {
                            void handleExportWav(track);
                          }
                        }}
                        className="h-8 px-2.5 cursor-pointer"
                        title={
                          track.songAudioDataUrl
                            ? 'Download Full Song'
                            : track.composition
                              ? 'Export .WAV'
                              : 'Session audio expired — load to regenerate'
                        }
                      >
                        <Download className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDeleteTrack(track.id)}
                        className="h-8 px-2 text-muted-foreground hover:text-destructive cursor-pointer"
                        title="Delete track"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
