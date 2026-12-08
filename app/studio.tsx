"use client";

import {
  AudioLines,
  CircleHelp,
  Disc3,
  Download,
  Ellipsis,
  Headphones,
  Pause,
  Play,
  Plus,
  Radio,
  Save,
  Settings2,
  SlidersHorizontal,
  Volume2,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type {
  Analyser,
  Compressor,
  Distortion,
  FeedbackDelay,
  Filter,
  Freeverb,
  LFO,
  Limiter,
  MembraneSynth,
  MonoSynth,
  Noise,
  NoiseSynth,
  Oscillator,
  PolySynth,
  Volume,
} from "tone";
import SoundCloudPlayer from "./soundcloud-player";

const TRACKS = [
  { id: "kick", name: "Punch kick", key: "1", color: "coral" },
  { id: "snare", name: "Snare", key: "2", color: "violet" },
  { id: "hat", name: "Closed hat", key: "3", color: "mint" },
  { id: "bass", name: "808 sub", key: "4", color: "amber" },
  { id: "clap", name: "Club clap", key: "5", color: "violet" },
  { id: "openHat", name: "Open hat", key: "6", color: "mint" },
  { id: "chord", name: "Chord stab", key: "7", color: "coral" },
  { id: "lead", name: "Lead synth", key: "8", color: "amber" },
] as const;

const WORLDS = [
  { id: "loft", name: "The Loft", detail: "01 / midnight drive", color: "#c7a477" },
  { id: "observatory", name: "Observatory", detail: "02 / soft focus", color: "#a18f9d" },
  { id: "deepsea", name: "Deep sea", detail: "03 / blue hour", color: "#7d9ca0" },
  { id: "greenhouse", name: "Greenhouse", detail: "04 / golden haze", color: "#91a47f" },
] as const;

type TrackId = (typeof TRACKS)[number]["id"];
type Pattern = Record<TrackId, boolean[]>;
type WorldId = (typeof WORLDS)[number]["id"];
type GrooveId = "techno" | "trap" | "house" | "hardstyle" | "calm432" | "nature";
type SavedGrooveId = GrooveId | "garage";
type GrooveLayer = { id: string; groove: GrooveId; pattern: Pattern; muted: boolean };
type SavedGrooveLayer = {
  id: string;
  groove: SavedGrooveId;
  pattern: Partial<Pattern>;
  muted: boolean;
};
type TrackLevels = Record<TrackId, number>;
type Project = {
  bpm: number;
  world: WorldId;
  pattern: Partial<Pattern>;
  layers?: SavedGrooveLayer[];
  groove?: SavedGrooveId;
  swing?: number;
  trackLevels?: Partial<TrackLevels>;
  reverb?: number;
  delay?: number;
};
const STEPS_PER_BAR = 16;
const LOOP_BARS = 4;
const LOOP_STEPS = STEPS_PER_BAR * LOOP_BARS;
const MAX_GROOVE_LAYERS = 8;
type GroovePreset = {
  id: GrooveId;
  name: string;
  bpm: number;
  pattern: Pattern;
  bassWave: "sine" | "sawtooth" | "square" | "triangle";
  bassCutoff: number;
  reverb: number;
  delay: number;
  feedback: number;
  swing: number;
  referenceA4: 432 | 440;
  kickDrive: number;
  bassNotes?: [string, string, string, string];
  chordSequence?: [string[], string[], string[], string[]];
  leadNotes?: [string, string, string, string];
};
type AudioEngine = {
  kick: MembraneSynth;
  kickClick: NoiseSynth;
  kickClickFilter: Filter;
  kickDrive: Distortion;
  snare: NoiseSynth;
  hat: NoiseSynth;
  bass: PolySynth<MonoSynth>;
  clap: NoiseSynth;
  openHat: NoiseSynth;
  hatFilter: Filter;
  openHatFilter: Filter;
  chord: PolySynth;
  lead: PolySynth<MonoSynth>;
  natureNoise: Noise;
  natureFilter: Filter;
  natureLfo: LFO;
  natureVolume: Volume;
  tone432: Oscillator;
  tone432Volume: Volume;
  drumCompressor: Compressor;
  trackVolumes: Record<TrackId, Volume>;
  reverb: Freeverb;
  delay: FeedbackDelay;
  limiter: Limiter;
  master: Volume;
  analyser: Analyser;
  scheduleId: number;
};

const StudioScene = dynamic(() => import("./studio-scene"), {
  ssr: false,
  loading: () => <div className="scene-loading" aria-label="Loading the 3D studio" />,
});

const INITIAL_PATTERN: Pattern = {
  kick: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false],
  snare: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
  hat: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false],
  bass: [true, false, false, true, false, false, true, false, true, false, false, true, false, false, true, false],
  clap: Array(16).fill(false),
  openHat: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false],
  chord: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false],
  lead: [false, false, false, false, false, false, false, true, false, false, false, false, false, false, false, true],
};

function expandPattern(pattern: Partial<Pattern>): Pattern {
  const repeatSteps = (steps: boolean[]) =>
    steps.length === LOOP_STEPS
      ? [...steps]
      : Array.from({ length: LOOP_BARS }, () => steps).flat();
  return {
    kick: repeatSteps(pattern.kick ?? INITIAL_PATTERN.kick),
    snare: repeatSteps(pattern.snare ?? INITIAL_PATTERN.snare),
    hat: repeatSteps(pattern.hat ?? INITIAL_PATTERN.hat),
    bass: repeatSteps(pattern.bass ?? INITIAL_PATTERN.bass),
    clap: repeatSteps(pattern.clap ?? INITIAL_PATTERN.clap),
    openHat: repeatSteps(pattern.openHat ?? INITIAL_PATTERN.openHat),
    chord: repeatSteps(pattern.chord ?? INITIAL_PATTERN.chord),
    lead: repeatSteps(pattern.lead ?? INITIAL_PATTERN.lead),
  };
}

function createEmptyPattern(): Pattern {
  const emptyTrack = () => Array<boolean>(LOOP_STEPS).fill(false);
  return {
    kick: emptyTrack(),
    snare: emptyTrack(),
    hat: emptyTrack(),
    bass: emptyTrack(),
    clap: emptyTrack(),
    openHat: emptyTrack(),
    chord: emptyTrack(),
    lead: emptyTrack(),
  };
}

const DEFAULT_BASS_NOTES: [string, string, string, string] = ["C2", "C2", "G1", "Bb1"];
const DEFAULT_CHORD_SEQUENCE: [string[], string[], string[], string[]] = [
  ["C3", "Eb3", "G3"],
  ["Ab2", "C3", "Eb3"],
  ["Bb2", "D3", "F3"],
  ["G2", "Bb2", "D3"],
];
const DEFAULT_LEAD_NOTES: [string, string, string, string] = ["C4", "Eb4", "G4", "Bb4"];

const GROOVE_PRESETS: GroovePreset[] = [
  {
    id: "techno",
    name: "Warehouse Techno",
    bpm: 132,
    pattern: INITIAL_PATTERN,
    bassWave: "sawtooth",
    bassCutoff: 420,
    reverb: 12,
    delay: 10,
    feedback: 0.16,
    swing: 4,
    referenceA4: 440,
    kickDrive: 0.18,
  },
  {
    id: "trap",
    name: "808 Bounce",
    bpm: 140,
    pattern: {
      ...INITIAL_PATTERN,
      kick: [true, false, false, false, false, false, true, false, true, false, false, false, false, true, false, false],
      snare: [false, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false],
      hat: [true, true, false, true, true, false, true, true, true, false, true, false, true, true, false, true],
      bass: [true, false, false, false, false, true, false, false, true, false, false, true, false, false, true, false],
      clap: [false, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false],
      openHat: [false, false, false, false, false, false, true, false, false, false, false, false, false, false, true, false],
      chord: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false],
      lead: [false, false, false, true, false, false, false, false, false, false, false, true, false, false, false, false],
    },
    bassWave: "sine",
    bassCutoff: 190,
    reverb: 10,
    delay: 12,
    feedback: 0.16,
    swing: 8,
    referenceA4: 440,
    kickDrive: 0.1,
  },
  {
    id: "house",
    name: "Club House",
    bpm: 124,
    pattern: {
      ...INITIAL_PATTERN,
      kick: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false],
      snare: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
      hat: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false],
      bass: [true, false, false, true, true, false, false, true, true, false, false, true, true, false, false, true],
      clap: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
      openHat: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false],
      chord: [false, false, false, true, false, false, false, true, false, false, false, true, false, false, false, true],
      lead: [false, false, false, false, false, true, false, false, false, false, false, true, false, false, false, false],
    },
    bassWave: "triangle",
    bassCutoff: 340,
    reverb: 20,
    delay: 10,
    feedback: 0.12,
    swing: 12,
    referenceA4: 440,
    kickDrive: 0.08,
  },
  {
    id: "hardstyle",
    name: "Hardstyle Rush",
    bpm: 150,
    pattern: {
      ...INITIAL_PATTERN,
      kick: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false],
      snare: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
      hat: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false],
      bass: [true, false, false, false, false, false, true, false, true, false, false, false, false, false, true, false],
      clap: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
      openHat: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false],
      chord: [true, false, false, false, false, false, false, false, false, false, false, false, true, false, false, false],
      lead: [false, false, false, true, false, false, false, false, false, false, true, false, false, false, false, false],
    },
    bassWave: "sawtooth",
    bassCutoff: 500,
    reverb: 8,
    delay: 8,
    feedback: 0.12,
    swing: 0,
    referenceA4: 440,
    kickDrive: 0.82,
  },
  {
    id: "calm432",
    name: "432 Hz Calm",
    bpm: 82,
    pattern: {
      ...INITIAL_PATTERN,
      kick: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false],
      snare: Array(16).fill(false),
      hat: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
      bass: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false],
      clap: Array(16).fill(false),
      openHat: Array(16).fill(false),
      chord: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false],
      lead: [false, false, false, true, false, false, false, false, false, false, false, true, false, false, false, false],
    },
    bassWave: "triangle",
    bassCutoff: 260,
    reverb: 32,
    delay: 14,
    feedback: 0.14,
    swing: 0,
    referenceA4: 432,
    kickDrive: 0,
    bassNotes: ["C2", "G1", "A1", "G1"],
    chordSequence: [
      ["C3", "E3", "G3"],
      ["A2", "C3", "E3"],
      ["F2", "A2", "C3"],
      ["G2", "B2", "D3"],
    ],
    leadNotes: ["E4", "G4", "A4", "G4"],
  },
  {
    id: "nature",
    name: "Nature Flow",
    bpm: 96,
    pattern: {
      ...INITIAL_PATTERN,
      kick: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false],
      snare: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
      hat: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false],
      bass: [true, false, false, false, false, false, true, false, true, false, false, false, false, false, true, false],
      clap: Array(16).fill(false),
      openHat: [false, false, false, false, false, false, true, false, false, false, false, false, false, false, true, false],
      chord: [true, false, false, false, false, false, false, false, false, false, false, false, true, false, false, false],
      lead: [false, false, false, false, false, true, false, false, false, false, false, false, false, false, true, false],
    },
    bassWave: "triangle",
    bassCutoff: 300,
    reverb: 24,
    delay: 12,
    feedback: 0.12,
    swing: 8,
    referenceA4: 440,
    kickDrive: 0.04,
  },
];

const INITIAL_TRACK_LEVELS: TrackLevels = {
  kick: 80,
  snare: 58,
  hat: 42,
  bass: 70,
  clap: 48,
  openHat: 40,
  chord: 38,
  lead: 34,
};

function isGrooveId(value: unknown): value is SavedGrooveId {
  return value === "garage" || GROOVE_PRESETS.some((groove) => groove.id === value);
}

function tunedNote(Tone: typeof import("tone"), note: string, referenceA4: 432 | 440) {
  if (referenceA4 === 440) return note;
  const midiNote = Tone.Frequency(note).toMidi();
  return referenceA4 * 2 ** ((midiNote - 69) / 12);
}

function volumeToDb(value: number) {
  return value === 0 ? -60 : 20 * Math.log10(value / 100);
}

function isStoredPattern(value: unknown, requireComplete = false): value is Partial<Pattern> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const pattern = value as Partial<Pattern>;
  return TRACKS.every((track) => {
    const steps = pattern[track.id];
    return (
      (steps === undefined && !requireComplete) ||
      (Array.isArray(steps) &&
        (steps.length === STEPS_PER_BAR || steps.length === LOOP_STEPS) &&
        steps.every((step) => typeof step === "boolean"))
    );
  });
}

function isSavedGrooveLayer(value: unknown): value is SavedGrooveLayer {
  if (!value || typeof value !== "object") return false;
  const layer = value as Partial<SavedGrooveLayer>;
  return (
    typeof layer.id === "string" &&
    layer.id.length > 0 &&
    isGrooveId(layer.groove) &&
    isStoredPattern(layer.pattern, true) &&
    typeof layer.muted === "boolean"
  );
}

function isProject(value: unknown): value is Project {
  if (!value || typeof value !== "object") return false;
  const project = value as Partial<Project>;
  return (
    typeof project.bpm === "number" &&
    project.bpm >= 70 &&
    project.bpm <= 160 &&
    WORLDS.some((world) => world.id === project.world) &&
    isStoredPattern(project.pattern) &&
    ["kick", "snare", "hat", "bass"].every((id) =>
      project.pattern?.[id as TrackId] !== undefined,
    ) &&
    (project.layers === undefined ||
      (Array.isArray(project.layers) &&
        project.layers.length <= MAX_GROOVE_LAYERS &&
        project.layers.every(isSavedGrooveLayer))) &&
    (project.groove === undefined || isGrooveId(project.groove)) &&
    (project.swing === undefined ||
      (typeof project.swing === "number" && project.swing >= 0 && project.swing <= 60)) &&
    (!project.trackLevels ||
      TRACKS.every((track) => {
        const level = project.trackLevels?.[track.id];
        return level === undefined || (typeof level === "number" && level >= 0 && level <= 100);
      })) &&
    (project.reverb === undefined ||
      (typeof project.reverb === "number" && project.reverb >= 0 && project.reverb <= 40)) &&
    (project.delay === undefined ||
      (typeof project.delay === "number" && project.delay >= 0 && project.delay <= 40))
  );
}

export default function Studio() {
  const [pattern, setPattern] = useState<Pattern>(() => expandPattern(INITIAL_PATTERN));
  const [layers, setLayers] = useState<GrooveLayer[]>([]);
  const [barIndex, setBarIndex] = useState(0);
  const [world, setWorld] = useState<WorldId>("loft");
  const [bpm, setBpm] = useState(132);
  const [playing, setPlaying] = useState(false);
  const [activeStep, setActiveStep] = useState(-1);
  const [masterVolume, setMasterVolume] = useState(72);
  const [groove, setGroove] = useState<GrooveId>("techno");
  const [swing, setSwing] = useState(4);
  const [trackLevels, setTrackLevels] = useState<TrackLevels>(INITIAL_TRACK_LEVELS);
  const [reverbAmount, setReverbAmount] = useState(12);
  const [delayAmount, setDelayAmount] = useState(10);
  const [mutedTracks, setMutedTracks] = useState<TrackId[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [notice, setNotice] = useState("");
  const [savedAt, setSavedAt] = useState("Auto-save on");
  const [controlsOpen, setControlsOpen] = useState(false);
  const [soundCloudMounted, setSoundCloudMounted] = useState(false);
  const [soundCloudReady, setSoundCloudReady] = useState(false);
  const [soundCloudPlaying, setSoundCloudPlaying] = useState(false);
  const [natureEnabled, setNatureEnabled] = useState(false);
  const [tone432Enabled, setTone432Enabled] = useState(false);
  const [natureLoading, setNatureLoading] = useState(false);
  const [tone432Loading, setTone432Loading] = useState(false);
  const engineRef = useRef<AudioEngine | null>(null);
  const analyserRef = useRef<Analyser | null>(null);
  const soundCloudPositionRef = useRef(0);
  const stepRef = useRef(0);
  const patternRef = useRef(pattern);
  const layersRef = useRef(layers);
  const mutedRef = useRef(mutedTracks);
  const grooveRef = useRef(groove);
  const swingRef = useRef(swing);
  const trackLevelsRef = useRef(trackLevels);
  const reverbAmountRef = useRef(reverbAmount);
  const delayAmountRef = useRef(delayAmount);
  const natureEnabledRef = useRef(false);
  const tone432EnabledRef = useRef(false);
  const natureSourceStartedRef = useRef(false);
  const tone432SourceStartedRef = useRef(false);
  const natureStopTimeoutRef = useRef<number | null>(null);
  const tone432StopTimeoutRef = useRef<number | null>(null);
  const natureTogglePendingRef = useRef(false);
  const tone432TogglePendingRef = useRef(false);

  const selectedWorld = WORLDS.find((item) => item.id === world) ?? WORLDS[0];

  const handleSoundCloudReady = useCallback((ready: boolean) => {
    setSoundCloudReady(ready);
    if (!ready) setSoundCloudPlaying(false);
  }, []);

  const handleSoundCloudPositionChange = useCallback((positionSeconds: number) => {
    soundCloudPositionRef.current = positionSeconds;
  }, []);

  const openControls = useCallback(() => {
    setSoundCloudMounted(true);
    setControlsOpen(true);
  }, []);

  const ensureAudioEngine = useCallback((Tone: typeof import("tone"), volume: number) => {
    if (!engineRef.current) {
      const selectedGroove =
        GROOVE_PRESETS.find((preset) => preset.id === grooveRef.current) ?? GROOVE_PRESETS[0];
      const limiter = new Tone.Limiter(-2).toDestination();
      const master = new Tone.Volume(volumeToDb(volume)).connect(limiter);
      const analyser = new Tone.Analyser("fft", 64);
      master.connect(analyser);
      const reverb = new Tone.Freeverb({
        roomSize: 0.72,
        dampening: 3600,
        wet: reverbAmountRef.current / 100,
      });
      const delay = new Tone.FeedbackDelay({
        delayTime: "8n.",
        feedback: selectedGroove.feedback,
        wet: delayAmountRef.current / 100,
      });
      const kickDrive = new Tone.Distortion({ distortion: 0.72, oversample: "2x" });
      kickDrive.wet.value = selectedGroove.kickDrive;
      reverb.connect(delay);
      delay.connect(master);
      const natureVolume = new Tone.Volume(-96).connect(master);
      const natureFilter = new Tone.Filter(800, "lowpass").connect(natureVolume);
      const natureNoise = new Tone.Noise({ type: "pink", fadeIn: 0.6, fadeOut: 0.6 }).connect(natureFilter);
      const natureLfo = new Tone.LFO(0.08, 180, 1100).connect(natureFilter.frequency);
      const tone432Volume = new Tone.Volume(-96).connect(master);
      const tone432 = new Tone.Oscillator(432, "sine").connect(tone432Volume);
      const drumCompressor = new Tone.Compressor({
        threshold: -18,
        ratio: 3.2,
        attack: 0.008,
        release: 0.14,
        knee: 12,
      }).connect(reverb);
      const trackVolumes: Record<TrackId, Volume> = {
        kick: new Tone.Volume(volumeToDb(trackLevelsRef.current.kick)).connect(drumCompressor),
        snare: new Tone.Volume(volumeToDb(trackLevelsRef.current.snare)).connect(drumCompressor),
        hat: new Tone.Volume(volumeToDb(trackLevelsRef.current.hat)).connect(drumCompressor),
        bass: new Tone.Volume(volumeToDb(trackLevelsRef.current.bass)).connect(reverb),
        clap: new Tone.Volume(volumeToDb(trackLevelsRef.current.clap)).connect(drumCompressor),
        openHat: new Tone.Volume(volumeToDb(trackLevelsRef.current.openHat)).connect(drumCompressor),
        chord: new Tone.Volume(volumeToDb(trackLevelsRef.current.chord)).connect(reverb),
        lead: new Tone.Volume(volumeToDb(trackLevelsRef.current.lead)).connect(reverb),
      };
      const kickClickFilter = new Tone.Filter(2800, "highpass").connect(trackVolumes.kick);
      const hatFilter = new Tone.Filter(7600, "highpass").connect(trackVolumes.hat);
      const openHatFilter = new Tone.Filter(6200, "highpass").connect(trackVolumes.openHat);
      const bass = new Tone.PolySynth(Tone.MonoSynth, {
        oscillator: { type: selectedGroove.bassWave },
        filter: { type: "lowpass", frequency: selectedGroove.bassCutoff, Q: 1.6 },
        envelope: { attack: 0.005, decay: 0.16, sustain: 0.35, release: 0.12 },
        filterEnvelope: {
          attack: 0.005,
          decay: 0.12,
          sustain: 0.12,
          release: 0.12,
          baseFrequency: 65,
          octaves: 2.4,
        },
      }).connect(trackVolumes.bass);
      bass.maxPolyphony = MAX_GROOVE_LAYERS + 1;
      const chord = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "triangle" },
        envelope: { attack: 0.008, decay: 0.2, sustain: 0.12, release: 0.12 },
      }).connect(trackVolumes.chord);
      chord.maxPolyphony = (MAX_GROOVE_LAYERS + 1) * 3;
      const lead = new Tone.PolySynth(Tone.MonoSynth, {
        oscillator: { type: "sawtooth" },
        filter: { type: "lowpass", frequency: 1800, Q: 2 },
        envelope: { attack: 0.008, decay: 0.14, sustain: 0.28, release: 0.13 },
        filterEnvelope: {
          attack: 0.005,
          decay: 0.16,
          sustain: 0.2,
          release: 0.12,
          baseFrequency: 350,
          octaves: 1.5,
        },
      }).connect(trackVolumes.lead);
      lead.maxPolyphony = MAX_GROOVE_LAYERS + 1;
      analyserRef.current = analyser;
      engineRef.current = {
        kickDrive,
        kickClick: new Tone.NoiseSynth({
          noise: { type: "white" },
          envelope: { attack: 0.001, decay: 0.018, sustain: 0, release: 0 },
        }).connect(kickClickFilter),
        kickClickFilter,
        kick: new Tone.MembraneSynth({
          pitchDecay: 0.04,
          octaves: 5.5,
          oscillator: { type: "sine" },
          envelope: { attack: 0.001, decay: 0.38, sustain: 0.01, release: 0.16 },
        }).connect(kickDrive),
        snare: new Tone.NoiseSynth({
          noise: { type: "pink" },
          envelope: { attack: 0.001, decay: 0.16, sustain: 0 },
        }).connect(trackVolumes.snare),
        hat: new Tone.NoiseSynth({
          noise: { type: "white" },
          envelope: { attack: 0.001, decay: 0.025, sustain: 0, release: 0.005 },
        }).connect(hatFilter),
        bass,
        clap: new Tone.NoiseSynth({
          noise: { type: "white" },
          envelope: { attack: 0.001, decay: 0.12, sustain: 0 },
        }).connect(trackVolumes.clap),
        openHat: new Tone.NoiseSynth({
          noise: { type: "white" },
          envelope: { attack: 0.001, decay: 0.11, sustain: 0, release: 0.025 },
        }).connect(openHatFilter),
        chord,
        lead,
        natureNoise,
        natureFilter,
        natureLfo,
        natureVolume,
        tone432,
        tone432Volume,
        drumCompressor,
        trackVolumes,
        hatFilter,
        openHatFilter,
        reverb,
        delay,
        limiter,
        master,
        analyser,
        scheduleId: -1,
      };
    }

    const engine = engineRef.current;
    if (engine.scheduleId === -1) {
      engine.scheduleId = Tone.getTransport().scheduleRepeat((time) => {
        const current = stepRef.current;
        const steps = patternRef.current;
        const muted = mutedRef.current;
        const currentEngine = engineRef.current;
        if (!currentEngine) return;
        const preset =
          GROOVE_PRESETS.find((item) => item.id === grooveRef.current) ?? GROOVE_PRESETS[0];
        const note = (value: string) => tunedNote(Tone, value, preset.referenceA4);
        const barStep = current % STEPS_PER_BAR;
        const patternLayers = [
          { pattern: steps, preset },
          ...layersRef.current
            .filter((layer) => !layer.muted)
            .map((layer) => ({
              pattern: layer.pattern,
              preset:
                GROOVE_PRESETS.find((item) => item.id === layer.groove) ?? preset,
            })),
        ];
        const hits = (track: TrackId) =>
          patternLayers.filter((layer) => layer.pattern[track][current]);
        const stackVelocity = (velocity: number, count: number) =>
          Math.min(1, velocity * (1 + 0.07 * (count - 1)));
        const beatAccent =
          barStep === 0 ? 1 : barStep % 4 === 0 ? 0.92 : 0.68;
        const kickHits = hits("kick");

        if (!muted.includes("kick") && kickHits.length > 0) {
          currentEngine.kick.triggerAttackRelease(note(current % 8 === 4 ? "D1" : "C1"), "8n", time, beatAccent);
          currentEngine.kickClick.triggerAttackRelease(
            "64n",
            time,
            stackVelocity(barStep === 0 ? 0.48 : 0.34, kickHits.length),
          );
        }
        const snareHits = hits("snare");
        if (!muted.includes("snare") && snareHits.length > 0) {
          currentEngine.snare.triggerAttackRelease(
            "16n",
            time,
            stackVelocity(barStep % 4 === 0 ? 0.58 : 0.48, snareHits.length),
          );
        }
        const hatHits = hits("hat");
        if (!muted.includes("hat") && hatHits.length > 0) {
          currentEngine.hat.triggerAttackRelease(
            "32n",
            time,
            stackVelocity(barStep % 4 === 2 ? 0.34 : 0.2, hatHits.length),
          );
        }
        const bassHits = hits("bass");
        if (!muted.includes("bass") && bassHits.length > 0) {
          const bassNotes = bassHits.map(({ preset: layerPreset }) => {
            const notes = layerPreset.bassNotes ?? DEFAULT_BASS_NOTES;
            return tunedNote(Tone, notes[current % 4], layerPreset.referenceA4);
          });
          currentEngine.bass.triggerAttackRelease(
            bassNotes,
            "8n",
            time,
            0.52 / Math.sqrt(bassHits.length),
          );
        }
        const clapHits = hits("clap");
        if (!muted.includes("clap") && clapHits.length > 0) {
          currentEngine.clap.triggerAttackRelease(
            "16n",
            time,
            stackVelocity(0.4, clapHits.length),
          );
        }
        const openHatHits = hits("openHat");
        if (!muted.includes("openHat") && openHatHits.length > 0) {
          currentEngine.openHat.triggerAttackRelease(
            "8n",
            time,
            stackVelocity(0.24, openHatHits.length),
          );
        }
        const chordHits = hits("chord");
        if (!muted.includes("chord") && chordHits.length > 0) {
          const chordNotes = chordHits.flatMap(({ preset: layerPreset }) => {
            const chords = layerPreset.chordSequence ?? DEFAULT_CHORD_SEQUENCE;
            return chords[Math.floor(barStep / 4)].map((value) =>
              tunedNote(Tone, value, layerPreset.referenceA4),
            );
          });
          currentEngine.chord.triggerAttackRelease(
            chordNotes,
            "8n",
            time,
            0.22 / Math.sqrt(chordHits.length),
          );
        }
        const leadHits = hits("lead");
        if (!muted.includes("lead") && leadHits.length > 0) {
          const leadNotes = leadHits.map(({ preset: layerPreset }) => {
            const notes = layerPreset.leadNotes ?? DEFAULT_LEAD_NOTES;
            return tunedNote(Tone, notes[Math.floor(barStep / 4)], layerPreset.referenceA4);
          });
          currentEngine.lead.triggerAttackRelease(
            leadNotes,
            "16n",
            time,
            0.22 / Math.sqrt(leadHits.length),
          );
        }

        Tone.getDraw().schedule(() => setActiveStep(current), time);
        stepRef.current = (current + 1) % LOOP_STEPS;
      }, "16n");
    }
    return engine;
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem("resonance-project-v1");
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          if (!isProject(parsed)) {
            setNotice("The saved project is invalid, so a fresh session was opened.");
          } else {
            setPattern(expandPattern(parsed.pattern));
            setLayers(
              (parsed.layers ?? []).map((layer) => ({
                id: layer.id,
                groove: layer.groove === "garage" ? "techno" : layer.groove,
                pattern: expandPattern(layer.pattern),
                muted: layer.muted,
              })),
            );
            setBarIndex(0);
            setBpm(parsed.bpm);
            setWorld(parsed.world);
            setGroove(parsed.groove === "garage" ? "techno" : parsed.groove ?? "techno");
            setSwing(parsed.swing ?? GROOVE_PRESETS[0].swing);
            setTrackLevels({ ...INITIAL_TRACK_LEVELS, ...parsed.trackLevels });
            setReverbAmount(parsed.reverb ?? GROOVE_PRESETS[0].reverb);
            setDelayAmount(parsed.delay ?? GROOVE_PRESETS[0].delay);
            setSavedAt("Restored from this device");
          }
        }
      } catch {
        setNotice("Your browser storage could not be read. You can still create and export a project.");
      }
      setHydrated(true);
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  useEffect(() => {
    patternRef.current = pattern;
  }, [pattern]);

  useEffect(() => {
    layersRef.current = layers;
  }, [layers]);

  useEffect(() => {
    mutedRef.current = mutedTracks;
  }, [mutedTracks]);

  useEffect(() => {
    grooveRef.current = groove;
    const preset = GROOVE_PRESETS.find((item) => item.id === groove) ?? GROOVE_PRESETS[0];
    const engine = engineRef.current;
    if (engine) {
      engine.bass.set({
        oscillator: { type: preset.bassWave },
        filter: { frequency: preset.bassCutoff },
      });
      engine.kickDrive.wet.rampTo(preset.kickDrive, 0.12);
      engine.delay.feedback.rampTo(preset.feedback, 0.12);
    }
  }, [groove]);

  useEffect(() => {
    swingRef.current = swing;
    if (playing) {
      void import("tone").then((Tone) => {
        const transport = Tone.getTransport();
        transport.swing = swing / 100;
        transport.swingSubdivision = "8n";
      });
    }
  }, [playing, swing]);

  useEffect(() => {
    trackLevelsRef.current = trackLevels;
  }, [trackLevels]);

  useEffect(() => {
    reverbAmountRef.current = reverbAmount;
    if (engineRef.current) {
      engineRef.current.reverb.wet.rampTo(reverbAmount / 100, 0.08);
    }
  }, [reverbAmount]);

  useEffect(() => {
    delayAmountRef.current = delayAmount;
    if (engineRef.current) {
      engineRef.current.delay.wet.rampTo(delayAmount / 100, 0.08);
    }
  }, [delayAmount]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        "resonance-project-v1",
        JSON.stringify({
          bpm,
          world,
          pattern,
          layers,
          groove,
          swing,
          trackLevels,
          reverb: reverbAmount,
          delay: delayAmount,
        } satisfies Project),
      );
    } catch {
      window.setTimeout(() => {
        setSavedAt("Local save unavailable");
        setNotice("Could not save this project in browser storage. Export a copy to keep it safe.");
      }, 0);
    }
  }, [bpm, delayAmount, groove, hydrated, layers, pattern, reverbAmount, swing, trackLevels, world]);

  const stopPlayback = useCallback(async () => {
    const Tone = await import("tone");
    const transport = Tone.getTransport();
    transport.stop();
    transport.position = 0;
    setPlaying(false);
    setActiveStep(-1);
    stepRef.current = 0;
  }, []);

  const togglePlayback = useCallback(async () => {
    if (playing) {
      await stopPlayback();
      return;
    }

    try {
      const Tone = await import("tone");
      await Tone.start();
      const transport = Tone.getTransport();
      transport.bpm.value = bpm;
      transport.swing = swingRef.current / 100;
      transport.swingSubdivision = "8n";
      transport.loop = true;
      transport.loopStart = 0;
      transport.loopEnd = "4m";
      ensureAudioEngine(Tone, masterVolume);

      stepRef.current = 0;
      transport.start();
      setPlaying(true);
      setNotice("");
    } catch (error) {
      setNotice(
        error instanceof Error
          ? `Audio could not start: ${error.message}`
          : "Audio could not start. Check your browser's audio settings.",
      );
    }
  }, [bpm, ensureAudioEngine, masterVolume, playing, stopPlayback]);

  const triggerPad = useCallback(
    async (pad: number) => {
      try {
        const Tone = await import("tone");
        await Tone.start();
        const engine = ensureAudioEngine(Tone, masterVolume);
        const time = Tone.now();
        const preset =
          GROOVE_PRESETS.find((item) => item.id === grooveRef.current) ?? GROOVE_PRESETS[0];
        const note = (value: string) => tunedNote(Tone, value, preset.referenceA4);
        const padIndex = Math.max(0, Math.min(15, Math.floor(pad)));
        const voiceIndex = Math.floor(padIndex / 2);
        const variant = padIndex % 2;
        if (voiceIndex === 0) {
          engine.kick.triggerAttackRelease(note(variant === 0 ? "C1" : "D1"), "8n", time, 0.85);
          engine.kickClick.triggerAttackRelease("64n", time, 0.42);
        } else if (voiceIndex === 1) {
          engine.snare.triggerAttackRelease("16n", time, variant === 0 ? 0.36 : 0.56);
        } else if (voiceIndex === 2) {
          engine.hat.triggerAttackRelease("32n", time, variant === 0 ? 0.2 : 0.36);
        } else if (voiceIndex === 3) {
          engine.bass.triggerAttackRelease(note(variant === 0 ? "C2" : "G1"), "8n", time, 0.45);
        } else if (voiceIndex === 4) {
          engine.clap.triggerAttackRelease("16n", time, variant === 0 ? 0.36 : 0.52);
        } else if (voiceIndex === 5) {
          engine.openHat.triggerAttackRelease("8n", time, variant === 0 ? 0.22 : 0.36);
        } else if (voiceIndex === 6) {
          engine.chord.triggerAttackRelease(
            (variant === 0 ? ["C3", "Eb3", "G3"] : ["Ab2", "C3", "Eb3"]).map(note),
            "8n",
            time,
            0.24,
          );
        } else {
          engine.lead.triggerAttackRelease(note(variant === 0 ? "C4" : "G4"), "16n", time, 0.24);
        }
        setNotice("");
      } catch (error) {
        setNotice(
          error instanceof Error
            ? `Audio could not start: ${error.message}`
            : "Audio could not start. Check your browser's audio settings.",
        );
      }
    },
    [ensureAudioEngine, masterVolume],
  );

  useEffect(() => {
    if (!playing) return;
    void import("tone").then((Tone) => {
      Tone.getTransport().bpm.value = bpm;
    });
  }, [bpm, playing]);

  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.master.volume.value = volumeToDb(masterVolume);
    }
  }, [masterVolume]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      const isFormField =
        target instanceof HTMLElement &&
        (target.matches("input, textarea, select") || target.isContentEditable);
      const isControl =
        target instanceof HTMLElement && target.closest("button, a, [role=button]") !== null;

      if (event.key === "Escape") {
        setControlsOpen(false);
      } else if (event.code === "Space" && !isFormField && !isControl) {
        event.preventDefault();
        void togglePlayback();
      } else if (/^[1-8]$/.test(event.key) && !isFormField) {
        void triggerPad((Number(event.key) - 1) * 2);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [togglePlayback, triggerPad]);

  useEffect(
    () => () => {
      if (natureStopTimeoutRef.current !== null) {
        window.clearTimeout(natureStopTimeoutRef.current);
      }
      if (tone432StopTimeoutRef.current !== null) {
        window.clearTimeout(tone432StopTimeoutRef.current);
      }
      const engine = engineRef.current;
      if (!engine) return;
      void import("tone").then((Tone) => {
        const transport = Tone.getTransport();
        transport.stop();
        transport.clear(engine.scheduleId);
        engine.kick.dispose();
        engine.kickClick.dispose();
        engine.kickClickFilter.dispose();
        engine.kickDrive.dispose();
        engine.snare.dispose();
        engine.hat.dispose();
        engine.bass.dispose();
        engine.hatFilter.dispose();
        engine.openHatFilter.dispose();
        engine.clap.dispose();
        engine.openHat.dispose();
        engine.chord.dispose();
        engine.lead.dispose();
        engine.natureNoise.dispose();
        engine.natureFilter.dispose();
        engine.natureLfo.dispose();
        engine.natureVolume.dispose();
        engine.tone432.dispose();
        engine.tone432Volume.dispose();
        Object.values(engine.trackVolumes).forEach((volume) => volume.dispose());
        engine.reverb.dispose();
        engine.delay.dispose();
        engine.drumCompressor.dispose();
        engine.analyser.dispose();
        engine.master.dispose();
        engine.limiter.dispose();
      });
    },
    [],
  );

  const toggleStep = (track: TrackId, index: number) => {
    setPattern((current) => ({
      ...current,
      [track]: current[track].map((enabled, step) => (step === index ? !enabled : enabled)),
    }));
  };

  const addGrooveLayer = () => {
    if (!TRACKS.some((track) => pattern[track.id].some(Boolean))) {
      setNotice("Add at least one step before saving this groove as a layer.");
      return;
    }
    if (layers.length >= MAX_GROOVE_LAYERS) {
      setNotice(`Your mix already has the maximum of ${MAX_GROOVE_LAYERS} saved layers.`);
      return;
    }

    const preset = GROOVE_PRESETS.find((item) => item.id === groove) ?? GROOVE_PRESETS[0];
    setLayers((current) => [
      ...current,
      { id: crypto.randomUUID(), groove, pattern, muted: false },
    ]);
    setPattern(createEmptyPattern());
    setBarIndex(0);
    setNotice(`${preset.name} is saved underneath. Choose another groove to add a new part.`);
  };

  const toggleGrooveLayer = (id: string) => {
    setLayers((current) =>
      current.map((layer) => (layer.id === id ? { ...layer, muted: !layer.muted } : layer)),
    );
  };

  const removeGrooveLayer = (id: string) => {
    setLayers((current) => current.filter((layer) => layer.id !== id));
  };

  const toggleMute = (track: TrackId) => {
    setMutedTracks((current) =>
      current.includes(track) ? current.filter((item) => item !== track) : [...current, track],
    );
  };

  const setTrackLevel = (track: TrackId, value: number) => {
    trackLevelsRef.current = { ...trackLevelsRef.current, [track]: value };
    setTrackLevels((current) => ({ ...current, [track]: value }));
    engineRef.current?.trackVolumes[track].volume.rampTo(volumeToDb(value), 0.08);
  };

  const selectGroove = (value: string) => {
    const preset = GROOVE_PRESETS.find((item) => item.id === value);
    if (!preset) return;
    setGroove(preset.id);
    setPattern(expandPattern(preset.pattern));
    setBarIndex(0);
    setBpm(preset.bpm);
    setSwing(preset.swing);
    setReverbAmount(preset.reverb);
    setDelayAmount(preset.delay);
  };

  const cycleGroove = () => {
    const currentIndex = GROOVE_PRESETS.findIndex((preset) => preset.id === groove);
    selectGroove(GROOVE_PRESETS[(currentIndex + 1) % GROOVE_PRESETS.length].id);
  };

  const toggleNatureWash = async () => {
    if (natureTogglePendingRef.current) return;
    natureTogglePendingRef.current = true;
    setNatureLoading(true);
    const enabled = !natureEnabled;
    try {
      const Tone = await import("tone");
      await Tone.start();
      const engine = ensureAudioEngine(Tone, masterVolume);
      if (natureStopTimeoutRef.current !== null) {
        window.clearTimeout(natureStopTimeoutRef.current);
        natureStopTimeoutRef.current = null;
      }

      natureEnabledRef.current = enabled;
      if (enabled) {
        if (!natureSourceStartedRef.current) {
          engine.natureNoise.start();
          engine.natureLfo.start();
          natureSourceStartedRef.current = true;
        }
        engine.natureVolume.volume.rampTo(-32, 0.7);
      } else {
        engine.natureVolume.volume.rampTo(-96, 0.7);
        natureStopTimeoutRef.current = window.setTimeout(() => {
          natureStopTimeoutRef.current = null;
          if (!natureEnabledRef.current && natureSourceStartedRef.current) {
            engine.natureNoise.stop();
            engine.natureLfo.stop();
            natureSourceStartedRef.current = false;
          }
        }, 750);
      }

      setNatureEnabled(enabled);
      setNotice("");
    } catch (error) {
      setNotice(
        error instanceof Error
          ? `Nature ambience could not start: ${error.message}`
          : "Nature ambience could not start. Check your browser's audio settings.",
      );
    } finally {
      natureTogglePendingRef.current = false;
      setNatureLoading(false);
    }
  };

  const toggle432Tone = async () => {
    if (tone432TogglePendingRef.current) return;
    tone432TogglePendingRef.current = true;
    setTone432Loading(true);
    const enabled = !tone432Enabled;
    try {
      const Tone = await import("tone");
      await Tone.start();
      const engine = ensureAudioEngine(Tone, masterVolume);
      if (tone432StopTimeoutRef.current !== null) {
        window.clearTimeout(tone432StopTimeoutRef.current);
        tone432StopTimeoutRef.current = null;
      }

      tone432EnabledRef.current = enabled;
      if (enabled) {
        if (!tone432SourceStartedRef.current) {
          engine.tone432.start();
          tone432SourceStartedRef.current = true;
        }
        engine.tone432Volume.volume.rampTo(-38, 0.8);
      } else {
        engine.tone432Volume.volume.rampTo(-96, 0.8);
        tone432StopTimeoutRef.current = window.setTimeout(() => {
          tone432StopTimeoutRef.current = null;
          if (!tone432EnabledRef.current && tone432SourceStartedRef.current) {
            engine.tone432.stop();
            tone432SourceStartedRef.current = false;
          }
        }, 850);
      }

      setTone432Enabled(enabled);
      setNotice("");
    } catch (error) {
      setNotice(
        error instanceof Error
          ? `432 Hz tone could not start: ${error.message}`
          : "432 Hz tone could not start. Check your browser's audio settings.",
      );
    } finally {
      tone432TogglePendingRef.current = false;
      setTone432Loading(false);
    }
  };

  const projectData = {
    bpm,
    world,
    pattern,
    layers,
    groove,
    swing,
    trackLevels,
    reverb: reverbAmount,
    delay: delayAmount,
  } satisfies Project;

  const saveProject = () => {
    try {
      window.localStorage.setItem(
        "resonance-project-v1",
        JSON.stringify(projectData),
      );
      setSavedAt("Saved just now");
      setNotice("Your project is saved on this device.");
    } catch {
      setNotice("Could not save this project in browser storage. Export a copy to keep it safe.");
    }
  };

  const exportProject = () => {
    const project = { name: "Midnight in motion", ...projectData, version: 1 };
    const url = URL.createObjectURL(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "midnight-in-motion.resonance.json";
    link.click();
    URL.revokeObjectURL(url);
    setNotice("Project exported as a portable Resonance file.");
  };

  return (
    <main className="studio-app immersive-studio" data-world={world}>
      <section className="room-scene" aria-label={`${selectedWorld.name}, a fixed 3D music studio`}>
        <StudioScene
          accent={selectedWorld.color}
          analyserRef={analyserRef}
          activeStep={activeStep}
          onPadHit={triggerPad}
          playing={playing}
          soundCloudPlaying={soundCloudPlaying}
          soundCloudPositionRef={soundCloudPositionRef}
        />
      </section>
      <div className="room-vignette" aria-hidden="true" />

      <header className="room-hud">
        <a className="brand room-brand" href="#" aria-label="Resonance home">
          <span className="brand-mark"><AudioLines size={20} strokeWidth={2.2} /></span>
          <span>resonance<span className="brand-period">.</span></span>
        </a>
        <div className="room-world-indicator">
          <span className="room-world-dot" />
          <span><small>YOU ARE IN</small><b>{selectedWorld.name}</b></span>
        </div>
        <div className="room-hud-actions">
          {soundCloudReady && (
            <button
              type="button"
              className={`room-play-button room-stream-button ${soundCloudPlaying ? "is-playing" : ""}`}
              onClick={openControls}
              aria-label="Open SoundCloud controls"
              title={soundCloudPlaying ? "SoundCloud is playing; open stream controls" : "Open SoundCloud controls"}
            >
              <Headphones size={17} />
            </button>
          )}
          <button
            type="button"
            className={`room-play-button ${playing ? "is-playing" : ""}`}
            onClick={() => void togglePlayback()}
            aria-label={playing ? "Pause playback" : "Start playback"}
          >
            {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
          </button>
          <button
            type="button"
            className="room-controls-button"
            onClick={openControls}
            aria-expanded={controlsOpen}
            aria-controls="studio-controls"
          >
            <SlidersHorizontal size={16} />
            <span>Studio controls</span>
          </button>
        </div>
      </header>

      <div className="room-caption" aria-live="polite">
        <span className="live-dot" />
        <span>{playing ? "THE ROOM IS IN MOTION" : "A ROOM TO MAKE SOUND IN"}</span>
        <span className="room-caption-divider" />
        <span className="camera-hint-desktop">
          {playing ? `STEP ${String(activeStep + 1).padStart(2, "0")} · DRAG TO LOOK` : "DRAG TO LOOK · SCROLL TO ZOOM · CLICK DECKS OR 1–8"}
        </span>
        <span className="camera-hint-mobile">
          {playing ? `STEP ${String(activeStep + 1).padStart(2, "0")} · DRAG TO LOOK` : "DRAG · PINCH TO ZOOM · TAP DECKS"}
        </span>
      </div>

      <div
        className="controls-overlay"
        hidden={!controlsOpen}
        aria-hidden={!controlsOpen}
        onClick={() => setControlsOpen(false)}
      >
          <section
            className="controls-panel"
            id="studio-controls"
            role="dialog"
            aria-modal="true"
            aria-labelledby="controls-title"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="controls-panel-header">
              <div>
                <span className="eyebrow"><span className="eyebrow-line" /> YOUR CREATIVE SPACE</span>
                <h1 id="controls-title">Shape the room.</h1>
                <p>Make a loop, find a world, and let it move.</p>
              </div>
              <div className="controls-panel-actions">
                <span className="save-label"><span className="save-dot" /> {savedAt}</span>
                <button type="button" className="share-button" onClick={exportProject}><Download size={14} /> Export</button>
                <button type="button" className="save-button" onClick={saveProject}><Save size={14} /> Save</button>
                <button
                  type="button"
                  className="return-room-button"
                  onClick={() => setControlsOpen(false)}
                  aria-label="Return to the 3D room"
                >
                  <X size={17} />
                  <span>Back to room</span>
                </button>
              </div>
            </header>

            <div className="controls-layout">
              <div className="controls-primary">
                <section className="sequencer-card" aria-labelledby="sequencer-title">
                  <div className="section-heading">
                    <div className="section-title"><span className="section-icon"><SlidersHorizontal size={16} /></span><div><h2 id="sequencer-title">The rhythm room</h2><p>Build a four-bar loop and layer saved grooves underneath.</p></div></div>
                    <div className="sequencer-tools">
                      <label className="groove-picker">
                        <span>GROOVE</span>
                        <select aria-label="Groove preset" value={groove} onChange={(event) => selectGroove(event.target.value)}>
                          {GROOVE_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
                        </select>
                      </label>
                      <span className="step-count">64 STEPS · 4 BARS</span>
                      <div className="bar-picker" role="group" aria-label="Select sequencer bar">
                        <span>BAR</span>
                        {Array.from({ length: LOOP_BARS }, (_, index) => (
                          <button
                            type="button"
                            key={index}
                            aria-label={`Show bar ${index + 1}`}
                            aria-pressed={barIndex === index}
                            onClick={() => setBarIndex(index)}
                          >
                            {index + 1}
                          </button>
                        ))}
                      </div>
                      <button type="button" className="icon-button" aria-label="Sequencer settings" onClick={() => setNotice("Your loop is 64 steps across four bars in 4/4 time.")}><Settings2 size={17} /></button>
                    </div>
                  </div>
                  <div className="groove-layer-controls">
                    <div className="groove-layer-summary">
                      <strong>GROOVE LAYERS</strong>
                      <span>{layers.length}/{MAX_GROOVE_LAYERS} · Saved parts keep playing beneath this groove</span>
                    </div>
                    <button
                      type="button"
                      className="save-groove-layer"
                      onClick={addGrooveLayer}
                      disabled={layers.length >= MAX_GROOVE_LAYERS}
                    >
                      <Plus size={14} />
                      Save groove
                    </button>
                  </div>
                  {layers.length > 0 && (
                    <div className="groove-layer-list" aria-label="Saved groove layers">
                      {layers.map((layer) => {
                        const layerPreset =
                          GROOVE_PRESETS.find((preset) => preset.id === layer.groove) ??
                          GROOVE_PRESETS[0];
                        return (
                          <div className={`groove-layer ${layer.muted ? "layer-muted" : ""}`} key={layer.id}>
                            <span className="groove-layer-indicator" aria-hidden="true" />
                            <span className="groove-layer-name">{layerPreset.name}</span>
                            <span className="groove-layer-state">{layer.muted ? "MUTED" : "PLAYING"}</span>
                            <button
                              type="button"
                              className="groove-layer-toggle"
                              aria-label={`${layer.muted ? "Enable" : "Mute"} ${layerPreset.name} layer`}
                              aria-pressed={!layer.muted}
                              onClick={() => toggleGrooveLayer(layer.id)}
                            >
                              {layer.muted ? "Unmute" : "Mute"}
                            </button>
                            <button
                              type="button"
                              className="groove-layer-remove"
                              aria-label={`Remove ${layerPreset.name} layer`}
                              onClick={() => removeGrooveLayer(layer.id)}
                            >
                              <X size={13} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div className="step-numbers"><span className="track-spacer" /><span className="level-spacer" />{Array.from({ length: STEPS_PER_BAR }, (_, index) => <span key={index} className={index % 4 === 0 ? "beat-number beat-start" : "beat-number"}>{index + 1}</span>)}</div>
                  <div className="tracks">
                    {TRACKS.map((track) => (
                      <div className={`track-row ${mutedTracks.includes(track.id) ? "track-muted" : ""}`} key={track.id}>
                        <div className="track-info"><button type="button" className={`track-toggle ${track.color}`} onClick={() => toggleMute(track.id)} aria-label={`${mutedTracks.includes(track.id) ? "Unmute" : "Mute"} ${track.name}`}><span /></button><div className="track-name"><b>{track.name}</b><small>KEY {track.key}</small></div><button type="button" className="track-menu" aria-label={`${track.name} options`} onClick={() => toggleMute(track.id)}><Ellipsis size={17} /></button></div>
                        <div className="track-level"><input aria-label={`${track.name} level`} title={`${trackLevels[track.id]}%`} type="range" min="0" max="100" value={trackLevels[track.id]} onChange={(event) => setTrackLevel(track.id, Number(event.target.value))} style={{ "--range-progress": `${trackLevels[track.id]}%` } as CSSProperties} /></div>
                        <div className="step-grid">
                          {pattern[track.id]
                            .slice(barIndex * STEPS_PER_BAR, (barIndex + 1) * STEPS_PER_BAR)
                            .map((enabled, relativeIndex) => {
                              const index = barIndex * STEPS_PER_BAR + relativeIndex;
                              return (
                                <button
                                  type="button"
                                  key={index}
                                  aria-label={`${track.name}, step ${index + 1}${enabled ? ", active" : ", inactive"}`}
                                  aria-pressed={enabled}
                                  onClick={() => toggleStep(track.id, index)}
                                  className={`step-cell ${track.color} ${enabled ? "step-on" : ""} ${activeStep === index ? "step-playing" : ""} ${index % 4 === 0 ? "bar-start" : ""}`}
                                ><span /></button>
                              );
                            })}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="sequencer-footer"><span><span className="hint-key">SPACE</span> to play</span><span><span className="hint-key">CLICK</span> a step to toggle it</span><span className="track-count-label">8 voices · 4-bar loop</span></div>
                </section>

                <section className="transport-bar" aria-label="Playback controls">
                  <div className="transport-main">
                    <button type="button" className={`play-button ${playing ? "is-playing" : ""}`} onClick={() => void togglePlayback()} aria-label={playing ? "Pause playback" : "Start playback"}>
                      {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
                    </button>
                    <button type="button" className="stop-button" onClick={() => void stopPlayback()} aria-label="Stop playback"><span /></button>
                    <div className="transport-track"><div className="transport-label"><span>{playing ? "NOW PLAYING" : "READY TO PLAY"}</span><b>{playing ? "Midnight in motion" : "Your loop is waiting"}</b></div><div className="transport-wave" aria-hidden="true">{Array.from({ length: 44 }, (_, i) => <span key={i} style={{ "--wave-height": `${20 + ((i * 17 + 11) % 72)}%` } as CSSProperties} />)}</div></div>
                  </div>
                  <div className="transport-controls">
                    <div className="tempo-control"><span className="control-caption">TEMPO</span><div className="tempo-value"><button type="button" onClick={() => setBpm((value) => Math.max(70, value - 1))} aria-label="Decrease tempo">−</button><b>{bpm}</b><span>BPM</span><button type="button" onClick={() => setBpm((value) => Math.min(160, value + 1))} aria-label="Increase tempo">+</button></div></div>
                    <div className="master-control"><span className="control-caption"><Volume2 size={13} /> MASTER</span><input aria-label="Master volume" type="range" min="0" max="100" value={masterVolume} onChange={(event) => setMasterVolume(Number(event.target.value))} style={{ "--range-progress": `${masterVolume}%` } as React.CSSProperties} /></div>
                    <div className="meter" aria-label="Output level"><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /></div>
                  </div>
                </section>
              </div>

              <aside className="inspector controls-inspector">
                <div className="inspector-header"><div><span className="eyebrow">YOUR SOUND WORLD</span><h2>Set the scene.</h2></div><span className="world-select-dot" /></div>
                <div className="world-list" id="worlds">
                  {WORLDS.map((item, index) => (
                    <button type="button" className={`world-card world-${item.id} ${world === item.id ? "world-active" : ""}`} key={item.id} onClick={() => setWorld(item.id)}>
                      <span className="world-art"><span className="world-art-glow" /><span className="world-art-lines" /><span className="world-art-disc"><Disc3 size={26} strokeWidth={1.2} /></span><span className="world-art-stars">✳ &nbsp;· &nbsp;✦</span></span>
                      <span className="world-card-copy"><b>{item.name}</b><small>{item.detail}</small></span><span className="world-check">{world === item.id ? "✓" : index < 2 ? "↗" : "＋"}</span>
                    </button>
                  ))}
                </div>

                <div className="inspector-divider" />
                <div className="inspector-section-heading"><div><span className="eyebrow">YOUR INSTRUMENTS</span><h3>In the room</h3></div><span className="instrument-status" /></div>
                <div className="instrument-list">
                  <div className="instrument-item"><span className="instrument-icon drum-icon"><Radio size={16} /></span><span><b>Drum machine</b><small>5 voices · mixer ready</small></span><span className="instrument-status" /></div>
                  <div className="instrument-item"><span className="instrument-icon synth-icon"><AudioLines size={16} /></span><span><b>Synth rack</b><small>Sub, chord, and lead</small></span><span className="instrument-status" /></div>
                  <button type="button" className="instrument-add" onClick={cycleGroove}><Plus size={15} /> Load next groove</button>
                </div>

                {soundCloudMounted && (
                  <SoundCloudPlayer
                    onPlayingChange={setSoundCloudPlaying}
                    onPositionChange={handleSoundCloudPositionChange}
                    onPlayerReady={handleSoundCloudReady}
                  />
                )}
                <div className="inspector-divider" />
                <div className="inspector-section-heading">
                  <div><span className="eyebrow">SOUND LAYERS</span><h3>Set the atmosphere</h3></div>
                </div>
                <div className="soundscape-toggles">
                  <button
                    type="button"
                    className={`soundscape-toggle ${natureEnabled ? "is-active" : ""}`}
                    onClick={() => void toggleNatureWash()}
                    aria-pressed={natureEnabled}
                    disabled={natureLoading}
                    aria-busy={natureLoading}
                  >
                    <span><b>Nature wash</b><small>{natureLoading ? "Starting layer..." : "Soft wind / rain texture"}</small></span>
                    <span className="soundscape-indicator" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={`soundscape-toggle ${tone432Enabled ? "is-active" : ""}`}
                    onClick={() => void toggle432Tone()}
                    aria-pressed={tone432Enabled}
                    disabled={tone432Loading}
                    aria-busy={tone432Loading}
                  >
                    <span><b>432 Hz tone</b><small>{tone432Loading ? "Starting layer..." : "Quiet sine layer"}</small></span>
                    <span className="soundscape-indicator" aria-hidden="true" />
                  </button>
                </div>
                <div className="inspector-divider" />
                <div className="inspector-section-heading"><div><span className="eyebrow">MIX FX</span><h3>Shape the sound</h3></div></div>
                <div className="mix-effects">
                  <label className="mix-effect-control"><span><b>Room reverb</b><small>{reverbAmount}%</small></span><input aria-label="Room reverb amount" type="range" min="0" max="40" value={reverbAmount} onChange={(event) => setReverbAmount(Number(event.target.value))} style={{ "--range-progress": `${(reverbAmount / 40) * 100}%` } as CSSProperties} /></label>
                  <label className="mix-effect-control"><span><b>Tempo delay</b><small>{delayAmount}%</small></span><input aria-label="Tempo delay amount" type="range" min="0" max="40" value={delayAmount} onChange={(event) => setDelayAmount(Number(event.target.value))} style={{ "--range-progress": `${(delayAmount / 40) * 100}%` } as CSSProperties} /></label>
                  <label className="mix-effect-control"><span><b>Groove swing</b><small>{swing}%</small></span><input aria-label="Groove swing amount" type="range" min="0" max="60" value={swing} onChange={(event) => setSwing(Number(event.target.value))} style={{ "--range-progress": `${(swing / 60) * 100}%` } as CSSProperties} /></label>
                </div>
                <div className="inspector-bottom"><span className="audio-ready"><span /> AUDIO ENGINE READY</span><button type="button" onClick={() => setNotice("Resonance runs its audio engine locally in your browser.")}><CircleHelp size={14} /> Need a hand?</button></div>
              </aside>
            </div>
            {notice && <div className="notice controls-notice" role="status"><span>{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="Dismiss message">×</button></div>}
          </section>
        </div>
    </main>
  );
}
