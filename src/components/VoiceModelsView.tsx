import {useEffect, useState} from 'react';
import {Mic, Radio, ShieldCheck, Trash2, Volume2} from 'lucide-react';
import {loadStoreBucket, saveStoreBucket, toggleWakeWordDaemon} from '../lib/bridge';
import {AssistantMode, CloudModelId, VoiceprintProfile} from '../types';

interface VoiceModelsViewProps {
  mode: AssistantMode;
  setMode: (mode: AssistantMode) => void;
  cloudModel: CloudModelId;
  setCloudModel: (m: CloudModelId) => void;
  localOllamaModel: string;
  setLocalOllamaModel: (m: string) => void;
  sttModel: string;
  setSttModel: (m: string) => void;
  wakeWordEnabled: boolean;
  setWakeWordEnabled: (v: boolean) => void;
  alwaysOnWakeDaemon: boolean;
  setAlwaysOnWakeDaemon: (v: boolean) => void;
  voiceprintGate: boolean;
  setVoiceprintGate: (v: boolean) => void;
  speakReplies: boolean;
  setSpeakReplies: (v: boolean) => void;
  preferCloudTts: boolean;
  setPreferCloudTts: (v: boolean) => void;
  ttsVoice: string;
  setTtsVoice: (v: string) => void;
  onTestVoice: () => void;
  cloudConfigured: boolean;
}

const OFFLINE_STT_OPTIONS = [
  {
    id: 'ggml-tiny.en-q5_1.bin',
    label: 'Whisper Tiny EN (Q5_1)',
    ram: '32 MB RAM',
    latency: '~65 ms on i5-13420H',
    desc: 'Ultra-lightweight English speech-to-text for rapid wake-word and short commands.',
  },
  {
    id: 'ggml-base.en-q5_1.bin',
    label: 'Whisper Base EN (Q5_1) — Recommended',
    ram: '57 MB RAM',
    latency: '~140 ms on i5-13420H',
    desc: 'Optimal accuracy-to-RAM balance for Lenovo IdeaPad Slim 3 with 3.65 GB free RAM.',
  },
  {
    id: 'ggml-small.en-q5_1.bin',
    label: 'Whisper Small EN (Q5_1)',
    ram: '190 MB RAM',
    latency: '~340 ms on i5-13420H',
    desc: 'Higher accuracy for technical dictation and multi-accent recognition.',
  },
];

const LOCAL_OLLAMA_OPTIONS = [
  {id: 'qwen3.5:0.8b', label: 'Qwen 3.5 0.8B', ram: '1.0 GB RAM', note: 'Safe inside 3.65 GB available headroom'},
  {id: 'qwen3.5:2b', label: 'Qwen 3.5 2B (Q4_K_M)', ram: '2.2 GB RAM', note: 'Default OpenUltron offline + vision model'},
  {id: 'llama3.2:1b', label: 'Llama 3.2 1B', ram: '1.3 GB RAM', note: 'Fast local tool & summary model'},
];

const DEFAULT_VOICEPRINT: VoiceprintProfile = {
  enrolled: false,
  meanRms: 0,
  spectralCentroidHz: 0,
  zeroCrossingRate: 0,
  threshold: 0.72,
};

export function VoiceModelsView(props: VoiceModelsViewProps) {
  const [voiceprint, setVoiceprint] = useState<VoiceprintProfile>(DEFAULT_VOICEPRINT);
  const [enrolling, setEnrolling] = useState(false);
  const [voiceprintStatus, setVoiceprintStatus] = useState<string | null>(null);

  useEffect(() => {
    loadStoreBucket<VoiceprintProfile>('voiceprint', DEFAULT_VOICEPRINT).then(setVoiceprint);
  }, []);

  const handleEnrollVoiceprint = async () => {
    setEnrolling(true);
    setVoiceprintStatus('Speak "Hey Ultron, verify my voice" for 3 seconds...');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);

      const timeBuf = new Float32Array(analyser.fftSize);
      const freqBuf = new Uint8Array(analyser.frequencyBinCount);
      let rmsAcc = 0;
      let zcrAcc = 0;
      let centroidAcc = 0;
      let samples = 0;

      const timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(timeBuf);
        analyser.getByteFrequencyData(freqBuf);
        let sq = 0;
        let zc = 0;
        for (let i = 0; i < timeBuf.length; i++) {
          sq += timeBuf[i] * timeBuf[i];
          if (i > 0 && ((timeBuf[i - 1] >= 0 && timeBuf[i] < 0) || (timeBuf[i - 1] < 0 && timeBuf[i] >= 0))) {
            zc += 1;
          }
        }
        const rms = Math.sqrt(sq / timeBuf.length);
        let weighted = 0;
        let magSum = 0;
        for (let k = 0; k < freqBuf.length; k++) {
          const hz = (k * ctx.sampleRate) / analyser.fftSize;
          weighted += hz * freqBuf[k];
          magSum += freqBuf[k];
        }
        if (rms > 0.008) {
          rmsAcc += rms;
          zcrAcc += zc / timeBuf.length;
          centroidAcc += magSum > 0 ? weighted / magSum : 0;
          samples += 1;
        }
      }, 100);

      await new Promise((r) => setTimeout(r, 3000));
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      await ctx.close().catch(() => undefined);

      if (samples < 3) {
        setVoiceprintStatus('Not enough speech energy detected. Try speaking closer to the mic.');
        return;
      }

      const profile: VoiceprintProfile = {
        enrolled: true,
        enrolledAt: new Date().toISOString(),
        meanRms: +(rmsAcc / samples).toFixed(4),
        spectralCentroidHz: Math.round(centroidAcc / samples),
        zeroCrossingRate: +(zcrAcc / samples).toFixed(4),
        threshold: voiceprint.threshold,
      };
      setVoiceprint(profile);
      await saveStoreBucket('voiceprint', profile);
      setVoiceprintStatus('Speaker voiceprint calibrated and saved locally.');
    } catch (err) {
      setVoiceprintStatus(err instanceof Error ? err.message : 'Microphone unavailable for enrollment');
    } finally {
      setEnrolling(false);
    }
  };

  const handleClearVoiceprint = async () => {
    setVoiceprint(DEFAULT_VOICEPRINT);
    await saveStoreBucket('voiceprint', DEFAULT_VOICEPRINT);
    setVoiceprintStatus('Cleared stored voiceprint.');
  };

  const handleToggleAlwaysOnWake = async (checked: boolean) => {
    props.setAlwaysOnWakeDaemon(checked);
    await toggleWakeWordDaemon(checked);
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Routing Strategy */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">AI Inference Routing</h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Choose between 100% offline processing, cloud routing, or automatic hybrid routing.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)]">
            {(
              [
                {id: 'auto', label: 'Hybrid Auto'},
                {id: 'local', label: 'Offline Local Only'},
                {id: 'cloud', label: 'Cloud AI'},
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => props.setMode(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  props.mode === opt.id
                    ? 'text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
                style={props.mode === opt.id ? {backgroundColor: 'var(--accent-primary)'} : undefined}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] space-y-2.5">
            <div className="text-xs font-semibold text-[var(--text-primary)]">Local Offline LLM (Ollama 127.0.0.1:11434)</div>
            <div className="space-y-1.5">
              {LOCAL_OLLAMA_OPTIONS.map((m) => (
                <label
                  key={m.id}
                  className={`flex items-start justify-between gap-3 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                    props.localOllamaModel === m.id
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="radio"
                      name="ollama-model"
                      checked={props.localOllamaModel === m.id}
                      onChange={() => props.setLocalOllamaModel(m.id)}
                      className="mt-0.5 accent-[var(--accent-primary)]"
                    />
                    <div>
                      <div className="text-xs font-medium text-[var(--text-primary)]">{m.label}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">{m.note}</div>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                    {m.ram}
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-primary)]">Cloud Model Integration</span>
              <span className="text-[11px] text-[var(--text-muted)]">
                {props.cloudConfigured ? 'Connected via .env' : 'Offline Mode Active'}
              </span>
            </div>
            <div className="space-y-1.5">
              {(
                [
                  {
                    id: 'gemini-4-hydrogen',
                    label: 'Gemini 4 Hydrogen',
                    desc: 'Balanced online reasoning, vision, and multi-turn chat.',
                  },
                  {
                    id: 'gemini-3.5-flash-lite',
                    label: 'Gemini 3.5 Flash Lite',
                    desc: 'Lowest-latency cloud responses for rapid online voice answers.',
                  },
                ] as const
              ).map((m) => (
                <label
                  key={m.id}
                  className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                    props.cloudModel === m.id
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]'
                  }`}
                >
                  <input
                    type="radio"
                    name="cloud-model"
                    checked={props.cloudModel === m.id}
                    onChange={() => props.setCloudModel(m.id)}
                    className="mt-0.5 accent-[var(--accent-primary)]"
                  />
                  <div>
                    <div className="text-xs font-medium text-[var(--text-primary)]">{m.label}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{m.desc}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Offline Whisper STT & Always-On Wake Word */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <Mic className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Offline Speech-to-Text &amp; Wake Word
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Runs locally via Windows Speech / Whisper.cpp GGML using 6 CPU threads on Intel Core i5-13420H.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {OFFLINE_STT_OPTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => props.setSttModel(item.id)}
              className={`text-left p-3.5 rounded-lg border transition-colors ${
                props.sttModel === item.id
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-surface-alt)]'
              }`}
            >
              <div className="text-xs font-semibold text-[var(--text-primary)]">{item.label}</div>
              <div className="text-[11px] font-mono tabular-nums text-[var(--text-secondary)] mt-1">
                {item.ram} · {item.latency}
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mt-1.5 leading-relaxed">{item.desc}</p>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-[var(--border-hairline)]">
          <label className="flex items-center justify-between gap-3 p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] cursor-pointer">
            <div>
              <div className="text-xs font-medium text-[var(--text-primary)]">Wake Word Prefix ("Ultron")</div>
              <div className="text-[11px] text-[var(--text-muted)]">Strips wake phrase from spoken commands.</div>
            </div>
            <input
              type="checkbox"
              checked={props.wakeWordEnabled}
              onChange={(e) => props.setWakeWordEnabled(e.target.checked)}
              className="w-4 h-4 accent-[var(--accent-primary)]"
            />
          </label>

          <label className="flex items-center justify-between gap-3 p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] cursor-pointer">
            <div className="flex items-start gap-2">
              <Radio className="w-4 h-4 mt-0.5 text-[var(--text-secondary)] shrink-0" />
              <div>
                <div className="text-xs font-medium text-[var(--text-primary)]">Always-On Wake Daemon</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Background Windows listener for "Hey Ultron" to raise HUD.
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={props.alwaysOnWakeDaemon}
              onChange={(e) => handleToggleAlwaysOnWake(e.target.checked)}
              className="w-4 h-4 accent-[var(--accent-primary)]"
            />
          </label>

          <label className="flex items-center justify-between gap-3 p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] cursor-pointer">
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 mt-0.5 text-[var(--text-secondary)] shrink-0" />
              <div>
                <div className="text-xs font-medium text-[var(--text-primary)]">Voiceprint Speaker Gate</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Guards commands against background speaker playback.
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={props.voiceprintGate}
              onChange={(e) => props.setVoiceprintGate(e.target.checked)}
              className="w-4 h-4 accent-[var(--accent-primary)]"
            />
          </label>
        </div>

        {/* Voiceprint Enrollment Card */}
        <div className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              Speaker Voiceprint Calibration
            </div>
            <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
              {voiceprint.enrolled
                ? `Enrolled · Centroid ${voiceprint.spectralCentroidHz} Hz · ZCR ${voiceprint.zeroCrossingRate} · Threshold ${voiceprint.threshold}`
                : 'Not calibrated yet — enroll a 3-second local voice sample.'}
            </div>
            {voiceprintStatus && (
              <div className="text-[11px] text-[var(--text-secondary)]">{voiceprintStatus}</div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={enrolling}
              onClick={handleEnrollVoiceprint}
              className="px-3.5 py-2 text-xs font-medium rounded-lg text-white whitespace-nowrap disabled:opacity-50"
              style={{backgroundColor: 'var(--accent-primary)'}}
            >
              {enrolling ? 'Recording 3s Sample...' : voiceprint.enrolled ? 'Recalibrate Voiceprint' : 'Enroll Voiceprint'}
            </button>
            {voiceprint.enrolled && (
              <button
                type="button"
                onClick={handleClearVoiceprint}
                className="p-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-red-400"
                aria-label="Clear voiceprint"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Spoken Output (TTS) */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Volume2 className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">Voice Synthesis (TTS)</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Offline OS speech synthesis works with zero internet; optional Gemini TTS activates when online.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={props.onTestVoice}
            className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] transition-colors whitespace-nowrap shrink-0"
          >
            Test Voice Output
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="flex items-center justify-between gap-3 p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] cursor-pointer">
            <span className="text-xs font-medium text-[var(--text-primary)]">Speak Assistant Replies</span>
            <input
              type="checkbox"
              checked={props.speakReplies}
              onChange={(e) => props.setSpeakReplies(e.target.checked)}
              className="w-4 h-4 accent-[var(--accent-primary)]"
            />
          </label>

          <label className="flex items-center justify-between gap-3 p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] cursor-pointer">
            <span className="text-xs font-medium text-[var(--text-primary)]">Prefer Cloud Neural TTS</span>
            <input
              type="checkbox"
              checked={props.preferCloudTts}
              onChange={(e) => props.setPreferCloudTts(e.target.checked)}
              className="w-4 h-4 accent-[var(--accent-primary)]"
            />
          </label>

          <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            <span className="text-xs font-medium text-[var(--text-primary)]">Cloud Persona</span>
            <select
              value={props.ttsVoice}
              onChange={(e) => props.setTtsVoice(e.target.value)}
              className="px-2 py-1 text-xs rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
            >
              {['Fenrir', 'Charon', 'Kore', 'Puck', 'Zephyr'].map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>
    </div>
  );
}
