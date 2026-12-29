import { NextResponse } from 'next/server';
import { z } from 'zod';
import { extractJsonFromText, generateText } from '@/lib/ai-router';
import { resolveServerKey } from '@/lib/byok';
import type { ProviderId } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ProviderSchema = z.enum(['auto', 'gemini', 'openai', 'ollama', 'spring']);
const MusicModeSchema = z.enum(['song', 'synth']);

const MusicRequestSchema = z.object({
  mode: MusicModeSchema.optional().default('song'),
  prompt: z.string().optional().default(''),
  genre: z.string().optional(),
  mood: z.string().optional(),
  bpm: z.coerce.number().optional(),
  bars: z.coerce.number().optional(),
  includeLyrics: z.boolean().optional().default(true),
  customLyrics: z.string().optional(),
  vocalStyle: z.string().optional(),
  voiceName: z.string().optional().default('Kore'),
  synthesizeVocalOnly: z.boolean().optional().default(false),
  provider: ProviderSchema.optional(),
  model: z.string().optional(),
});

const ALLOWED_VOICES = ['Kore', 'Aoede', 'Puck', 'Charon', 'Fenrir'] as const;
const LYRIA_MODELS = [
  'lyria-3-pro-preview',
  'lyria-3-clip-preview',
  'lyria-3.5',
  'lyria-4',
] as const;

function pcm16ToWavDataUrl(pcmBytes: Buffer, sampleRate = 24000, numChannels = 1): string {
  const safeChannels = numChannels === 2 ? 2 : 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * safeChannels * bitsPerSample) / 8;
  const blockAlign = (safeChannels * bitsPerSample) / 8;
  const dataSize = pcmBytes.length;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(safeChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);

  const wavBuffer = Buffer.concat([header, pcmBytes]);
  return `data:audio/wav;base64,${wavBuffer.toString('base64')}`;
}

interface LyriaSongParams {
  prompt: string;
  lyrics?: string;
  includeLyrics: boolean;
  genre?: string;
  mood?: string;
  bpm?: number;
  vocalStyle?: string;
  geminiKey: string;
}

interface LyriaSongResult {
  songAudioDataUrl: string;
  songMimeType: string;
  songLyrics: string;
  model: string;
}

interface LyriaSongOutcome {
  ok: true;
  data: LyriaSongResult;
}

interface LyriaSongFailure {
  ok: false;
  reason: string;
}

function isInstrumentalStyle(vocalStyle?: string): boolean {
  return Boolean(vocalStyle && /instrumental\s*only|no\s*vocals?/i.test(vocalStyle));
}

function buildLyriaPrompt(params: LyriaSongParams): string {
  const { prompt, lyrics, includeLyrics, genre, mood, bpm, vocalStyle } = params;
  const instrumental = isInstrumentalStyle(vocalStyle) || (!includeLyrics && !lyrics?.trim());
  const cleanLyrics = (lyrics || '').trim();

  const lines: string[] = [
    `Create a complete, studio-quality musical song faithfully matching this concept: ${prompt.trim()}`,
  ];

  if (genre?.trim()) lines.push(`Genre: ${genre.trim()}`);
  if (mood?.trim()) lines.push(`Mood: ${mood.trim()}`);
  if (bpm !== undefined && Number.isFinite(bpm)) lines.push(`Tempo: ${bpm} BPM`);

  if (instrumental) {
    lines.push('Vocals: Instrumental Only (no singing, no vocals, no spoken words).');
  } else {
    const cleanVocalStyle = vocalStyle?.trim() || 'Expressive Studio Lead Vocals';
    lines.push(`Vocal style: ${cleanVocalStyle}`);
    if (cleanLyrics) {
      lines.push(
        `Sing the following exact lyrics clearly and melodically with full studio instrumentation:\nLyrics to sing verbatim:\n${cleanLyrics}`
      );
    } else {
      lines.push(
        'Write and sing catchy, clear, studio-quality vocals and lyrics directly about the exact concept above with full rich instrumentation. Include the full sung lyrics in the text output.'
      );
    }
  }

  return lines.join('\n');
}

async function generateLyriaSong(
  params: LyriaSongParams
): Promise<LyriaSongOutcome | LyriaSongFailure> {
  const { geminiKey } = params;
  if (!geminiKey) {
    return {
      ok: false,
      reason: 'Gemini API key is not configured — fell back to 4-track AI Synth Studio.',
    };
  }

  const lyriaPrompt = buildLyriaPrompt(params);
  let lastError = 'Lyria song models were unavailable for this request.';

  for (const modelName of LYRIA_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
    const modalityCandidates: Array<string[]> = [['AUDIO', 'TEXT'], ['AUDIO']];

    for (let attempt = 0; attempt < modalityCandidates.length; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: lyriaPrompt }] }],
            generationConfig: {
              responseModalities: modalityCandidates[attempt],
            },
          }),
          signal: AbortSignal.timeout(75000),
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          lastError = `Lyria ${modelName} returned HTTP ${res.status}${errText ? `: ${errText.slice(0, 140)}` : ''}`;
          if (attempt === 0 && res.status === 400) {
            // Retry this model with ['AUDIO'] only
            continue;
          }
          break;
        }

        const data = (await res.json()) as {
          candidates?: Array<{
            content?: {
              parts?: Array<{
                text?: string;
                inlineData?: { mimeType?: string; data?: string };
                inline_data?: { mime_type?: string; data?: string };
              }>;
            };
          }>;
        };

        const parts = data?.candidates?.[0]?.content?.parts || [];
        let audioB64 = '';
        let rawMime = '';
        const textSegments: string[] = [];

        for (const part of parts) {
          if (typeof part.text === 'string' && part.text.trim()) {
            textSegments.push(part.text.trim());
          }
          const inline = part.inlineData || part.inline_data;
          const b64 = inline?.data;
          const mime = (part.inlineData?.mimeType || part.inline_data?.mime_type || '').trim();
          if (b64 && b64.length > 500 && !audioB64) {
            audioB64 = b64;
            rawMime = mime || 'audio/mpeg';
          }
        }

        if (!audioB64) {
          lastError = `Lyria ${modelName} returned no audio payload.`;
          break;
        }

        const lowerMime = rawMime.toLowerCase();
        let songAudioDataUrl: string;
        let songMimeType: string;

        if (lowerMime.includes('audio/l16') || lowerMime.includes('pcm')) {
          let sampleRate = 24000;
          const rateMatch = rawMime.match(/rate=(\d+)/i);
          if (rateMatch) {
            const parsedRate = Number(rateMatch[1]);
            if (Number.isFinite(parsedRate) && parsedRate >= 8000 && parsedRate <= 96000) {
              sampleRate = parsedRate;
            }
          }
          let channels = 1;
          const chanMatch = rawMime.match(/channels=(\d+)/i);
          if (chanMatch && Number(chanMatch[1]) === 2) {
            channels = 2;
          }
          const pcmBytes = Buffer.from(audioB64, 'base64');
          songAudioDataUrl = pcm16ToWavDataUrl(pcmBytes, sampleRate, channels);
          songMimeType = 'audio/wav';
        } else {
          const cleanMime = rawMime.split(';')[0].trim() || 'audio/mpeg';
          songAudioDataUrl = `data:${cleanMime};base64,${audioB64}`;
          songMimeType = cleanMime;
        }

        return {
          ok: true,
          data: {
            songAudioDataUrl,
            songMimeType,
            songLyrics: textSegments.join('\n\n').trim(),
            model: modelName,
          },
        };
      } catch (err) {
        lastError =
          err instanceof Error
            ? `Lyria ${modelName} failed: ${err.message}`
            : `Lyria ${modelName} request failed`;
        break;
      }
    }
  }

  return { ok: false, reason: lastError };
}

async function synthesizeVocalTrack(
  geminiKey: string,
  lyrics: string,
  genre: string,
  mood: string,
  bpm: number,
  voiceName?: string
): Promise<{ vocalAudioDataUrl: string; vocalVoice: string } | null> {
  if (!geminiKey) return null;

  // Strip structural markers like [Verse 1], [Chorus], (Hook) so the vocalist doesn't read them aloud
  const cleanLines = lyrics
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\[[^\]]+\]\s*/g, '').replace(/^\s*\([^)]+\)\s*$/g, '').trim())
    .filter(Boolean)
    .slice(0, 12);

  if (cleanLines.length === 0) return null;

  const chosenVoice = (ALLOWED_VOICES as readonly string[]).includes(voiceName || '')
    ? (voiceName as string)
    : 'Kore';

  const deliveryHint =
    bpm >= 120
      ? 'energetic, rhythmic, upbeat melodic vocal delivery'
      : bpm <= 90
        ? 'smooth, warm, soulful, laid-back melodic vocal delivery'
        : 'expressive, rhythmic, melodic vocal performance';

  const ttsPrompt = `Perform the following short ${genre} (${mood}) song lyrics with a ${deliveryHint} at around ${bpm} BPM. Pause naturally between lines. Deliver ONLY the lyrics below:\n\n${cleanLines.join('\n')}`;

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${encodeURIComponent(geminiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: ttsPrompt }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: chosenVoice },
            },
          },
        },
      }),
      signal: AbortSignal.timeout(40000),
    });

    if (!res.ok) return null;

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            inlineData?: { mimeType?: string; data?: string };
            inline_data?: { mime_type?: string; data?: string };
          }>;
        };
      }>;
    };

    const firstPart = data?.candidates?.[0]?.content?.parts?.[0];
    const inline = firstPart?.inlineData || firstPart?.inline_data;
    const b64 = inline?.data;
    const mime = firstPart?.inlineData?.mimeType || firstPart?.inline_data?.mime_type || '';
    if (!b64) return null;

    let sampleRate = 24000;
    const rateMatch = mime.match(/rate=(\d+)/i);
    if (rateMatch) {
      const parsedRate = Number(rateMatch[1]);
      if (Number.isFinite(parsedRate) && parsedRate >= 8000 && parsedRate <= 96000) {
        sampleRate = parsedRate;
      }
    }

    const pcmBytes = Buffer.from(b64, 'base64');
    if (pcmBytes.length < 1000) return null;

    return {
      vocalAudioDataUrl: pcm16ToWavDataUrl(pcmBytes, sampleRate, 1),
      vocalVoice: chosenVoice,
    };
  } catch {
    return null;
  }
}

export interface ChordEvent {
  name: string;
  notes: string[];
  bar: number;
}

export interface MelodyNote {
  note: string;
  step: number;
  durationSteps: number;
  velocity?: number;
}

export interface BassNote {
  note: string;
  step: number;
  durationSteps: number;
}

export interface DrumPattern {
  kick: number[];
  snare: number[];
  hihat: number[];
}

export interface MusicComposition {
  title: string;
  genre: string;
  mood: string;
  key: string;
  bpm: number;
  description: string;
  lyrics: string;
  chords: ChordEvent[];
  melody: MelodyNote[];
  bass: BassNote[];
  drums: DrumPattern;
}

const CHROMATIC = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

const FLAT_TO_SHARP: Record<string, string> = {
  DB: 'C#',
  EB: 'D#',
  FB: 'E',
  GB: 'F#',
  AB: 'G#',
  BB: 'A#',
  CB: 'B',
  'E#': 'F',
  'B#': 'C',
};

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function clampInt(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(val)));
}

function normalizeNote(raw: unknown, minOctave = 2, maxOctave = 6): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/\s+/g, '');
  const match = cleaned.match(/^([A-Ga-g])([#bB]?)(-?\d)$/);
  if (!match) return null;

  const letter = match[1].toUpperCase();
  const accidental = match[2] === 'B' ? 'b' : match[2];
  let octave = Number(match[3]);
  if (!Number.isFinite(octave)) return null;

  const rawPitch = `${letter}${accidental.toUpperCase()}`;
  const pitch = FLAT_TO_SHARP[rawPitch] || `${letter}${accidental === '#' ? '#' : ''}`;
  if (!(CHROMATIC as readonly string[]).includes(pitch)) return null;

  octave = clampInt(octave, minOctave, maxOctave);
  // Keep upper ceiling at C6 when maxOctave is 6
  if (octave === 6 && pitch !== 'C') {
    octave = 5;
  }
  return `${pitch}${octave}`;
}

function midiToNote(midi: number): string {
  const clamped = clampInt(midi, 36, 84); // C2 (36) .. C6 (84)
  const noteName = CHROMATIC[clamped % 12];
  const octave = Math.floor(clamped / 12) - 1;
  return `${noteName}${octave}`;
}

interface GenrePreset {
  genre: string;
  defaultMood: string;
  bpm: number;
  isMinor: boolean;
  progression: Array<{ degree: number; quality: 'maj7' | 'min7' | 'dom7' | 'maj' | 'min'; suffix: string }>;
  drums: DrumPattern;
  bassSteps: number[];
  melodyRhythm: Array<{ offset: number; dur: number; scaleIdx: number; vel: number }>;
}

const GENRE_PRESETS: Record<string, GenrePreset> = {
  lofi: {
    genre: 'Lo-Fi Chillhop',
    defaultMood: 'Nostalgic & Cozy',
    bpm: 82,
    isMinor: false,
    progression: [
      { degree: 2, quality: 'min7', suffix: 'm7' },
      { degree: 7, quality: 'dom7', suffix: '7' },
      { degree: 0, quality: 'maj7', suffix: 'maj7' },
      { degree: 9, quality: 'min7', suffix: 'm7' },
    ],
    drums: {
      kick: [0, 7, 10],
      snare: [4, 12],
      hihat: [0, 2, 4, 6, 8, 10, 12, 14],
    },
    bassSteps: [0, 6, 10],
    melodyRhythm: [
      { offset: 0, dur: 3, scaleIdx: 4, vel: 0.78 },
      { offset: 4, dur: 2, scaleIdx: 2, vel: 0.72 },
      { offset: 7, dur: 3, scaleIdx: 3, vel: 0.8 },
      { offset: 11, dur: 3, scaleIdx: 1, vel: 0.7 },
    ],
  },
  synthwave: {
    genre: 'Synthwave',
    defaultMood: 'Neon Retro & Driving',
    bpm: 116,
    isMinor: true,
    progression: [
      { degree: 0, quality: 'min', suffix: 'm' },
      { degree: 8, quality: 'maj', suffix: '' },
      { degree: 3, quality: 'maj', suffix: '' },
      { degree: 10, quality: 'maj', suffix: '' },
    ],
    drums: {
      kick: [0, 4, 8, 12],
      snare: [4, 12],
      hihat: [2, 6, 10, 14],
    },
    bassSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    melodyRhythm: [
      { offset: 0, dur: 2, scaleIdx: 0, vel: 0.88 },
      { offset: 2, dur: 2, scaleIdx: 2, vel: 0.82 },
      { offset: 4, dur: 4, scaleIdx: 4, vel: 0.92 },
      { offset: 10, dur: 2, scaleIdx: 3, vel: 0.8 },
      { offset: 12, dur: 3, scaleIdx: 2, vel: 0.85 },
    ],
  },
  electronic: {
    genre: 'Melodic House',
    defaultMood: 'Euphoric & Uplifting',
    bpm: 124,
    isMinor: true,
    progression: [
      { degree: 0, quality: 'min7', suffix: 'm7' },
      { degree: 8, quality: 'maj7', suffix: 'maj7' },
      { degree: 3, quality: 'maj7', suffix: 'maj7' },
      { degree: 7, quality: 'min7', suffix: 'm7' },
    ],
    drums: {
      kick: [0, 4, 8, 12],
      snare: [4, 12],
      hihat: [2, 6, 10, 14, 15],
    },
    bassSteps: [0, 3, 6, 8, 11, 14],
    melodyRhythm: [
      { offset: 0, dur: 2, scaleIdx: 4, vel: 0.9 },
      { offset: 3, dur: 2, scaleIdx: 5, vel: 0.86 },
      { offset: 6, dur: 2, scaleIdx: 4, vel: 0.84 },
      { offset: 8, dur: 4, scaleIdx: 2, vel: 0.92 },
      { offset: 14, dur: 2, scaleIdx: 3, vel: 0.8 },
    ],
  },
  ambient: {
    genre: 'Cinematic Ambient',
    defaultMood: 'Ethereal & Expansive',
    bpm: 76,
    isMinor: false,
    progression: [
      { degree: 0, quality: 'maj7', suffix: 'maj7' },
      { degree: 9, quality: 'min7', suffix: 'm7' },
      { degree: 5, quality: 'maj7', suffix: 'maj7' },
      { degree: 7, quality: 'maj', suffix: '' },
    ],
    drums: {
      kick: [0, 8],
      snare: [12],
      hihat: [0, 4, 8, 12],
    },
    bassSteps: [0, 8],
    melodyRhythm: [
      { offset: 0, dur: 4, scaleIdx: 2, vel: 0.7 },
      { offset: 6, dur: 4, scaleIdx: 4, vel: 0.76 },
      { offset: 12, dur: 4, scaleIdx: 5, vel: 0.72 },
    ],
  },
  hiphop: {
    genre: 'Hip-Hop / Trap',
    defaultMood: 'Confident & Atmospheric',
    bpm: 136,
    isMinor: true,
    progression: [
      { degree: 0, quality: 'min7', suffix: 'm7' },
      { degree: 0, quality: 'min7', suffix: 'm7' },
      { degree: 8, quality: 'maj7', suffix: 'maj7' },
      { degree: 7, quality: 'min7', suffix: 'm7' },
    ],
    drums: {
      kick: [0, 6, 10],
      snare: [8],
      hihat: [0, 2, 4, 6, 7, 8, 10, 12, 13, 14, 15],
    },
    bassSteps: [0, 6, 10, 14],
    melodyRhythm: [
      { offset: 0, dur: 3, scaleIdx: 0, vel: 0.85 },
      { offset: 4, dur: 2, scaleIdx: 2, vel: 0.8 },
      { offset: 8, dur: 3, scaleIdx: 4, vel: 0.88 },
      { offset: 12, dur: 2, scaleIdx: 3, vel: 0.78 },
    ],
  },
  jazz: {
    genre: 'Neo-Soul Jazz',
    defaultMood: 'Warm & Groovy',
    bpm: 94,
    isMinor: false,
    progression: [
      { degree: 2, quality: 'min7', suffix: 'm7' },
      { degree: 7, quality: 'dom7', suffix: '7' },
      { degree: 0, quality: 'maj7', suffix: 'maj7' },
      { degree: 5, quality: 'maj7', suffix: 'maj7' },
    ],
    drums: {
      kick: [0, 7, 10],
      snare: [4, 12],
      hihat: [0, 3, 4, 7, 8, 11, 12, 15],
    },
    bassSteps: [0, 4, 8, 12, 14],
    melodyRhythm: [
      { offset: 0, dur: 2, scaleIdx: 2, vel: 0.8 },
      { offset: 3, dur: 3, scaleIdx: 4, vel: 0.85 },
      { offset: 7, dur: 2, scaleIdx: 6, vel: 0.78 },
      { offset: 10, dur: 3, scaleIdx: 5, vel: 0.84 },
      { offset: 14, dur: 2, scaleIdx: 4, vel: 0.76 },
    ],
  },
  rock: {
    genre: 'Indie Rock',
    defaultMood: 'Energetic & Anthemic',
    bpm: 128,
    isMinor: false,
    progression: [
      { degree: 0, quality: 'maj', suffix: '' },
      { degree: 7, quality: 'maj', suffix: '' },
      { degree: 9, quality: 'min', suffix: 'm' },
      { degree: 5, quality: 'maj', suffix: '' },
    ],
    drums: {
      kick: [0, 6, 8, 10],
      snare: [4, 12],
      hihat: [0, 2, 4, 6, 8, 10, 12, 14],
    },
    bassSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    melodyRhythm: [
      { offset: 0, dur: 2, scaleIdx: 4, vel: 0.9 },
      { offset: 2, dur: 2, scaleIdx: 4, vel: 0.84 },
      { offset: 4, dur: 4, scaleIdx: 5, vel: 0.94 },
      { offset: 8, dur: 3, scaleIdx: 4, vel: 0.88 },
      { offset: 12, dur: 3, scaleIdx: 2, vel: 0.85 },
    ],
  },
};

function pickPreset(prompt: string, genre?: string, mood?: string): GenrePreset {
  const combined = `${genre || ''} ${mood || ''} ${prompt}`.toLowerCase();
  if (/synth|retro|cyber|80s|vapor|neon/.test(combined)) return GENRE_PRESETS.synthwave;
  if (/house|edm|techno|dance|trance|electro|club|dnb/.test(combined)) return GENRE_PRESETS.electronic;
  if (/hip[\s-]?hop|trap|rap|boom[\s-]?bap|drill/.test(combined)) return GENRE_PRESETS.hiphop;
  if (/jazz|soul|funk|r&b|rnb|groove|swing/.test(combined)) return GENRE_PRESETS.jazz;
  if (/ambient|cinematic|orchestr|piano|classical|calm|meditat|dream|score/.test(combined)) return GENRE_PRESETS.ambient;
  if (/rock|indie|guitar|punk|metal|pop/.test(combined)) return GENRE_PRESETS.rock;
  return GENRE_PRESETS.lofi;
}

function buildChordMidis(rootMidi: number, quality: GenrePreset['progression'][number]['quality']): number[] {
  switch (quality) {
    case 'maj7':
      return [rootMidi, rootMidi + 4, rootMidi + 7, rootMidi + 11];
    case 'min7':
      return [rootMidi, rootMidi + 3, rootMidi + 7, rootMidi + 10];
    case 'dom7':
      return [rootMidi, rootMidi + 4, rootMidi + 7, rootMidi + 10];
    case 'min':
      return [rootMidi, rootMidi + 3, rootMidi + 7];
    case 'maj':
    default:
      return [rootMidi, rootMidi + 4, rootMidi + 7];
  }
}

function buildFallbackLyrics(prompt: string, mood: string): string {
  const focus = prompt
    .replace(/[^a-zA-Z0-9\s'-]/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 5)
    .join(' ') || 'midnight lights';
  return [
    `Chasing echoes through ${focus} tonight,`,
    `Every rhythm glowing warm and bright,`,
    `Feel the ${mood.toLowerCase()} pulse inside the sound,`,
    `Lifting every heartbeat off the ground.`,
  ].join('\n');
}

function buildFallbackComposition(
  prompt: string,
  genre: string | undefined,
  mood: string | undefined,
  requestedBpm: number | undefined,
  barCount: number,
  includeLyrics: boolean
): MusicComposition {
  const preset = pickPreset(prompt, genre, mood);
  const hash = hashString(`${prompt}:${genre || ''}:${mood || ''}`);
  const rootOffset = [0, 2, 4, 5, 7, 9][hash % 6]; // C, D, E, F, G, A
  const keyName = `${CHROMATIC[rootOffset]} ${preset.isMinor ? 'Minor' : 'Major'}`;
  const scaleIntervals = preset.isMinor ? [0, 2, 3, 5, 7, 8, 10, 12] : [0, 2, 4, 5, 7, 9, 11, 12];

  const finalGenre = genre?.trim() || preset.genre;
  const finalMood = mood?.trim() || preset.defaultMood;
  const finalBpm = clampInt(requestedBpm ?? preset.bpm, 65, 170);

  const chords: ChordEvent[] = [];
  const melody: MelodyNote[] = [];
  const bass: BassNote[] = [];

  for (let bar = 0; bar < barCount; bar++) {
    const stepBase = bar * 16;
    const prog = preset.progression[bar % preset.progression.length];
    const chordRootPitch = (rootOffset + prog.degree) % 12;
    const chordRootMidi = 60 + chordRootPitch - (chordRootPitch >= 8 ? 12 : 0); // C4 neighborhood
    const chordMidis = buildChordMidis(chordRootMidi, prog.quality);
    const chordName = `${CHROMATIC[chordRootPitch]}${prog.suffix}`;

    chords.push({
      name: chordName,
      notes: chordMidis.map(midiToNote),
      bar,
    });

    // Bass line rooted on chord root in octave 2
    const bassRootMidi = 36 + chordRootPitch; // C2..B2
    preset.bassSteps.forEach((offset, idx) => {
      const midi = idx === preset.bassSteps.length - 1 && bar % 2 === 1 ? bassRootMidi + 7 : bassRootMidi;
      bass.push({
        note: midiToNote(midi),
        step: stepBase + offset,
        durationSteps: preset.bassSteps.length >= 6 ? 2 : 3,
      });
    });

    // Melodic motif with phrase variation across bars
    const motifShift = (bar % 4 === 1 ? 1 : bar % 4 === 2 ? -1 : bar % 4 === 3 ? 2 : 0) + (hash % 2);
    preset.melodyRhythm.forEach((ev) => {
      const idx = Math.abs(ev.scaleIdx + motifShift) % scaleIntervals.length;
      const octaveBoost = ev.scaleIdx + motifShift >= scaleIntervals.length ? 12 : 0;
      const midi = 60 + rootOffset + scaleIntervals[idx] + octaveBoost;
      melody.push({
        note: midiToNote(Math.min(81, midi)),
        step: stepBase + ev.offset,
        durationSteps: ev.dur,
        velocity: ev.vel,
      });
    });
  }

  const titleWords = prompt
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());

  const title = titleWords.length > 0 ? titleWords.join(' ') : `${finalGenre} Sketch`;

  return {
    title,
    genre: finalGenre,
    mood: finalMood,
    key: keyName,
    bpm: finalBpm,
    description: `A ${barCount}-bar ${finalMood.toLowerCase()} ${finalGenre} arrangement in ${keyName} at ${finalBpm} BPM.`,
    lyrics: includeLyrics ? buildFallbackLyrics(prompt, finalMood) : '',
    chords,
    melody,
    bass,
    drums: {
      kick: [...preset.drums.kick],
      snare: [...preset.drums.snare],
      hihat: [...preset.drums.hihat],
    },
  };
}

function sanitizeStepArray(raw: unknown, fallback: number[]): number[] {
  if (!Array.isArray(raw)) return fallback;
  const set = new Set<number>();
  for (const item of raw) {
    const n = Number(item);
    if (Number.isFinite(n)) {
      const idx = Math.round(n);
      if (idx >= 0 && idx <= 15) set.add(idx);
    }
  }
  const sorted = Array.from(set).sort((a, b) => a - b);
  return sorted.length > 0 ? sorted : fallback;
}

function sanitizeComposition(
  raw: unknown,
  fallback: MusicComposition,
  barCount: number,
  requestedBpm: number | undefined,
  includeLyrics: boolean
): MusicComposition {
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;
  const totalSteps = barCount * 16;

  const title =
    typeof obj.title === 'string' && obj.title.trim().length > 0
      ? obj.title.trim().slice(0, 80)
      : fallback.title;
  const genre =
    typeof obj.genre === 'string' && obj.genre.trim().length > 0
      ? obj.genre.trim().slice(0, 48)
      : fallback.genre;
  const mood =
    typeof obj.mood === 'string' && obj.mood.trim().length > 0
      ? obj.mood.trim().slice(0, 48)
      : fallback.mood;
  const key =
    typeof obj.key === 'string' && obj.key.trim().length > 0
      ? obj.key.trim().slice(0, 24)
      : fallback.key;
  const rawBpm = Number(obj.bpm);
  const bpm = clampInt(
    requestedBpm ?? (Number.isFinite(rawBpm) ? rawBpm : fallback.bpm),
    65,
    170
  );
  const description =
    typeof obj.description === 'string' && obj.description.trim().length > 0
      ? obj.description.trim().slice(0, 280)
      : fallback.description;
  const rawLyrics = Array.isArray(obj.lyrics)
    ? obj.lyrics.map((l) => String(l || '').trim()).filter(Boolean).join('\n')
    : typeof obj.lyrics === 'string'
      ? obj.lyrics.trim()
      : '';
  const lyrics = includeLyrics
    ? rawLyrics.length > 0
      ? rawLyrics
      : fallback.lyrics
    : '';

  // Chords: ensure bar 0..barCount-1
  const rawChords = Array.isArray(obj.chords) ? obj.chords : [];
  const chordByBar = new Map<number, ChordEvent>();
  for (let i = 0; i < rawChords.length; i++) {
    const item = rawChords[i];
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;
    const barNum = Number.isFinite(Number(c.bar)) ? Math.round(Number(c.bar)) : i;
    if (barNum < 0 || barNum >= barCount) continue;
    const rawNotes = Array.isArray(c.notes) ? c.notes : [];
    const validNotes = rawNotes
      .map((n) => normalizeNote(n, 3, 5))
      .filter((n): n is string => Boolean(n));
    if (validNotes.length >= 2) {
      chordByBar.set(barNum, {
        name:
          typeof c.name === 'string' && c.name.trim()
            ? c.name.trim().slice(0, 16)
            : fallback.chords[barNum].name,
        notes: validNotes.slice(0, 5),
        bar: barNum,
      });
    }
  }
  const chords: ChordEvent[] = Array.from({ length: barCount }, (_, bar) => {
    return chordByBar.get(bar) || fallback.chords[bar];
  });

  // Melody: validate notes and step bounds
  const rawMelody = Array.isArray(obj.melody) ? obj.melody : [];
  const validMelody: MelodyNote[] = [];
  for (const item of rawMelody) {
    if (!item || typeof item !== 'object') continue;
    const m = item as Record<string, unknown>;
    const note = normalizeNote(m.note, 3, 6);
    const stepNum = Number(m.step);
    const durNum = Number(m.durationSteps);
    if (!note || !Number.isFinite(stepNum)) continue;
    const step = clampInt(stepNum, 0, totalSteps - 1);
    const durationSteps = clampInt(Number.isFinite(durNum) ? durNum : 2, 1, 8);
    const velNum = Number(m.velocity);
    const velocity = Number.isFinite(velNum)
      ? Math.round(Math.min(1, Math.max(0.25, velNum)) * 100) / 100
      : 0.82;
    validMelody.push({ note, step, durationSteps, velocity });
  }
  validMelody.sort((a, b) => a.step - b.step);
  const melody = validMelody.length >= barCount * 2 ? validMelody : fallback.melody;

  // Bass: validate notes in low register
  const rawBass = Array.isArray(obj.bass) ? obj.bass : [];
  const validBass: BassNote[] = [];
  for (const item of rawBass) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Record<string, unknown>;
    const note = normalizeNote(b.note, 2, 3);
    const stepNum = Number(b.step);
    const durNum = Number(b.durationSteps);
    if (!note || !Number.isFinite(stepNum)) continue;
    validBass.push({
      note,
      step: clampInt(stepNum, 0, totalSteps - 1),
      durationSteps: clampInt(Number.isFinite(durNum) ? durNum : 2, 1, 8),
    });
  }
  validBass.sort((a, b) => a.step - b.step);
  const bass = validBass.length >= barCount ? validBass : fallback.bass;

  // Drums
  const rawDrums =
    obj.drums && typeof obj.drums === 'object' ? (obj.drums as Record<string, unknown>) : {};
  const drums: DrumPattern = {
    kick: sanitizeStepArray(rawDrums.kick, fallback.drums.kick),
    snare: sanitizeStepArray(rawDrums.snare, fallback.drums.snare),
    hihat: sanitizeStepArray(rawDrums.hihat, fallback.drums.hihat),
  };

  return {
    title,
    genre,
    mood,
    key,
    bpm,
    description,
    lyrics,
    chords,
    melody,
    bass,
    drums,
  };
}

async function callGeminiJsonWithKey(
  apiKey: string,
  userContent: string,
  systemPrompt: string,
  maxTokens = 3200
): Promise<{ text: string; provider: string; model: string } | null> {
  if (!apiKey) return null;
  const candidates = [
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-flash-latest',
    'gemini-2.5-flash',
  ];
  for (const model of candidates) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: userContent }] }],
          systemInstruction: { parts: [{ text: systemPrompt }] },
          generationConfig: {
            temperature: 0.65,
            maxOutputTokens: maxTokens,
            responseMimeType: 'application/json',
          },
        }),
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = (data?.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || '')
        .join('')
        .trim();
      if (text) return { text, provider: 'gemini', model };
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export async function POST(req: Request) {
  const started = Date.now();

  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = MusicRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid music request payload' },
        { status: 400 }
      );
    }

    const {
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
      synthesizeVocalOnly,
      provider,
      model,
    } = parsed.data;

    const geminiKey = resolveServerKey(req, 'x-gemini-api-key', 'GEMINI_API_KEY');
    const hfKey = resolveServerKey(req, 'x-hf-api-key', 'HF_API_KEY');
    const cleanCustomLyrics = (customLyrics || '').trim();

    // Fast path: re-synthesize AI vocals for edited lyrics or voice switch without recomposing the beat
    if (synthesizeVocalOnly) {
      if (!cleanCustomLyrics) {
        return NextResponse.json(
          { error: 'Lyrics text is required to synthesize vocals.' },
          { status: 400 }
        );
      }
      const vocal = await synthesizeVocalTrack(
        geminiKey,
        cleanCustomLyrics,
        genre || 'Pop',
        mood || 'Expressive',
        clampInt(bpm ?? 100, 65, 170),
        voiceName
      );
      if (!vocal) {
        return NextResponse.json(
          {
            error:
              'AI vocal synthesis is unavailable right now. Please check your Gemini API key (env or BYOK) and try again.',
          },
          { status: 502 }
        );
      }
      return NextResponse.json({
        vocalAudioDataUrl: vocal.vocalAudioDataUrl,
        vocalVoice: vocal.vocalVoice,
        latencyMs: Date.now() - started,
      });
    }

    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) {
      return NextResponse.json({ error: 'Prompt cannot be empty' }, { status: 400 });
    }

    const instrumentalRequested = isInstrumentalStyle(vocalStyle);
    const wantsLyrics =
      !instrumentalRequested && Boolean(includeLyrics || cleanCustomLyrics.length > 0);
    const barCount = bars && bars >= 6 ? 8 : 4;
    const totalSteps = barCount * 16;
    const requestedBpm =
      bpm !== undefined && Number.isFinite(bpm) ? clampInt(bpm, 65, 170) : undefined;

    const preset = pickPreset(cleanPrompt, genre, mood);
    const resolvedGenre = genre?.trim() || preset.genre;
    const resolvedMood = mood?.trim() || preset.defaultMood;
    const resolvedBpm = requestedBpm ?? preset.bpm;

    // Mode 1: Real AI Song Generation via Google Lyria
    let fallbackReason: string | undefined;
    if (mode === 'song') {
      const lyriaOutcome = await generateLyriaSong({
        prompt: cleanPrompt,
        lyrics: cleanCustomLyrics || undefined,
        includeLyrics: wantsLyrics,
        genre: resolvedGenre,
        mood: resolvedMood,
        bpm: resolvedBpm,
        vocalStyle,
        geminiKey,
      });

      if (lyriaOutcome.ok) {
        const titleWords = cleanPrompt
          .replace(/[^a-zA-Z0-9\s]/g, ' ')
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 5)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
        const songTitle = titleWords.length > 0 ? titleWords.join(' ') : `${resolvedGenre} Song`;

        return NextResponse.json({
          mode: 'song',
          songAudioDataUrl: lyriaOutcome.data.songAudioDataUrl,
          songMimeType: lyriaOutcome.data.songMimeType,
          songLyrics: lyriaOutcome.data.songLyrics || cleanCustomLyrics || '',
          songTitle,
          title: songTitle,
          genre: resolvedGenre,
          mood: resolvedMood,
          bpm: resolvedBpm,
          vocalStyle: vocalStyle?.trim() || (wantsLyrics ? 'Studio Vocals' : 'Instrumental Only'),
          engine: lyriaOutcome.data.model,
          provider: 'gemini-lyria',
          model: lyriaOutcome.data.model,
          latencyMs: Date.now() - started,
        });
      }

      fallbackReason = lyriaOutcome.reason;
    }

    // Mode 2: 4-Track AI Synth Studio (or graceful fallback if Lyria failed)
    const fallback = buildFallbackComposition(
      cleanPrompt,
      genre,
      mood,
      requestedBpm,
      barCount,
      wantsLyrics
    );

    const neuralAudioAvailable = Boolean(hfKey);
    const engine = wantsLyrics ? 'ai-synth-2.0 + gemini-vocals' : 'ai-synth-2.0';

    const userPrompt = `Compose a complete, musically coherent ${barCount}-bar 4-track arrangement for:
Prompt: "${cleanPrompt}"
Genre: ${genre?.trim() || 'auto-fit to prompt'}
Mood: ${mood?.trim() || 'auto-fit to prompt'}
Target BPM: ${requestedBpm ?? 'choose an authentic BPM between 65 and 170'}
Include lyrics: ${
      cleanCustomLyrics
        ? `YES — use these exact user lyrics verbatim:\n${cleanCustomLyrics}`
        : wantsLyrics
          ? 'YES (write a catchy, rhythmic 4-6 line chorus/verse that fits cleanly over the beat)'
          : 'NO (set lyrics to empty string "")'
    }

Return ONLY valid JSON matching this exact schema:
{
  "title": "Track Title",
  "genre": "Genre Name",
  "mood": "Mood Description",
  "key": "e.g. A Minor or F Major",
  "bpm": 110,
  "description": "1-2 sentence musical arrangement note",
  "lyrics": "${wantsLyrics ? '4-6 rhythmic singable lines separated by \\n' : ''}",
  "chords": [
    { "name": "Am7", "notes": ["A3", "C4", "E4", "G4"], "bar": 0 }
  ],
  "melody": [
    { "note": "E5", "step": 0, "durationSteps": 2, "velocity": 0.85 }
  ],
  "bass": [
    { "note": "A2", "step": 0, "durationSteps": 4 }
  ],
  "drums": {
    "kick": [0, 4, 8, 12],
    "snare": [4, 12],
    "hihat": [0, 2, 4, 6, 8, 10, 12, 14]
  }
}

Strict Musical Rules:
- "chords" MUST contain exactly ${barCount} entries with "bar": 0 through ${barCount - 1}, each with 3-4 valid note names in octaves 3-5 (e.g. "C4", "F#4").
- "melody" MUST contain 16 to ${barCount * 8} expressive notes on a 16th-note grid with "step" in 0..${totalSteps - 1}, "durationSteps" in 1..6, valid notes in C3..C6, and "velocity" in 0.4..1.0.
- "bass" MUST follow chord roots with valid notes in C2..C3 and "step" in 0..${totalSteps - 1}.
- "drums" arrays ("kick", "snare", "hihat") use integer step indices 0..15 looped per bar.
- Use sharp accidentals (#) or natural notes only (e.g. "C#4", "G2", "A4").
- Output ONLY raw JSON.`;

    let composition = fallback;
    let usedProvider = 'fallback-composer';
    let usedModel = 'music-theory-engine';
    const headerGeminiKey = (req.headers.get('x-gemini-api-key') || '').trim();
    const composerSystemPrompt =
      'You are an expert music producer, songwriter, and music theorist. Always output strictly valid JSON with coherent harmony, rhythm, melody, and catchy lyrics when requested.';

    try {
      const directByok = headerGeminiKey
        ? await callGeminiJsonWithKey(headerGeminiKey, userPrompt, composerSystemPrompt, 3200)
        : null;
      const result =
        directByok ??
        (await generateText({
          messages: [{ role: 'user', content: userPrompt }],
          systemPrompt: composerSystemPrompt,
          provider: provider as ProviderId | undefined,
          model,
          temperature: 0.65,
          jsonMode: true,
          maxTokens: 3200,
        }));

      const extracted = extractJsonFromText<unknown>(result.text);
      composition = sanitizeComposition(
        extracted,
        fallback,
        barCount,
        requestedBpm,
        wantsLyrics
      );
      if (cleanCustomLyrics) {
        composition = { ...composition, lyrics: cleanCustomLyrics };
      }
      usedProvider = result.provider;
      usedModel = result.model;
    } catch {
      if (cleanCustomLyrics) {
        composition = { ...fallback, lyrics: cleanCustomLyrics };
      }
    }

    // Synthesize real AI Vocal track via Gemini 2.5 Flash TTS whenever lyrics are included
    let vocalAudioDataUrl: string | undefined;
    let vocalVoice: string | undefined;
    if (wantsLyrics && composition.lyrics && composition.lyrics.trim().length > 0) {
      const vocal = await synthesizeVocalTrack(
        geminiKey,
        composition.lyrics,
        composition.genre,
        composition.mood,
        composition.bpm,
        voiceName
      );
      if (vocal) {
        vocalAudioDataUrl = vocal.vocalAudioDataUrl;
        vocalVoice = vocal.vocalVoice;
      }
    }

    return NextResponse.json({
      mode: 'synth',
      ...(fallbackReason ? { fallbackReason } : {}),
      composition,
      vocalAudioDataUrl,
      vocalVoice,
      engine,
      neuralAudioAvailable,
      provider: usedProvider,
      model: usedModel,
      latencyMs: Date.now() - started,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Music composition failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
