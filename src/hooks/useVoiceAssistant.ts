import {useCallback, useEffect, useRef, useState} from 'react';
import {
  isTauriRuntime,
  listenWindowsOfflineSpeech,
  syncTrayListeningState,
  synthesizeSpeechCloud,
  transcribeAudioCloud,
} from '../lib/bridge';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: {error: string}) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface UseVoiceAssistantOptions {
  wakeWordEnabled: boolean;
  speakReplies: boolean;
  preferCloudTts: boolean;
  ttsVoice: string;
  onTranscriptReady: (transcript: string) => void;
  onSpeakingChange?: (speaking: boolean) => void;
}

export function useVoiceAssistant(options: UseVoiceAssistantOptions) {
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [sttEngineLabel, setSttEngineLabel] = useState<'offline-browser' | 'cloud-gemini'>('offline-browser');
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const stopMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const stopListening = useCallback(() => {
    setIsListening(false);
    setInterimText('');
    syncTrayListeningState(false);

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }

    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    stopMeter();
  }, [stopMeter]);

  const startMeter = useCallback(async (): Promise<MediaStream | null> => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      streamRef.current = stream;

      const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const update = () => {
        analyser.getByteTimeDomainData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          const val = (dataArray[i] - 128) / 128;
          sum += val * val;
        }
        const rms = Math.sqrt(sum / dataArray.length);
        setMicLevel(Math.min(1, rms * 4.5));
        rafRef.current = requestAnimationFrame(update);
      };
      update();
      return stream;
    } catch {
      return null;
    }
  }, []);

  const startListening = useCallback(async () => {
    setVoiceError(null);
    const stream = await startMeter();

    if (isTauriRuntime()) {
      setSttEngineLabel('offline-browser');
      setIsListening(true);
      setInterimText('Listening via Windows Offline Speech...');
      syncTrayListeningState(true);
      try {
        const spoken = await listenWindowsOfflineSpeech();
        let cleaned = spoken.trim();
        if (optionsRef.current.wakeWordEnabled) {
          cleaned = cleaned.replace(/^(?:hey\s+)?ultron[,\s]*/i, '').trim();
        }
        if (cleaned) {
          optionsRef.current.onTranscriptReady(cleaned);
        } else {
          setVoiceError('No speech detected. Speak clearly after clicking Start Voice Recognition.');
        }
      } catch (err) {
        setVoiceError(err instanceof Error ? err.message : 'Windows speech recognition failed');
      } finally {
        setIsListening(false);
        setInterimText('');
        syncTrayListeningState(false);
        stopMeter();
      }
      return;
    }

    const SpeechRecCtor =
      (window as unknown as {SpeechRecognition?: new () => SpeechRecognitionInstance}).SpeechRecognition ||
      (window as unknown as {webkitSpeechRecognition?: new () => SpeechRecognitionInstance}).webkitSpeechRecognition;

    if (SpeechRecCtor) {
      try {
        setSttEngineLabel('offline-browser');
        const recognition = new SpeechRecCtor();
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.lang = 'en-US';

        recognition.onresult = (event) => {
          let finalTranscript = '';
          let interim = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const text = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
              finalTranscript += text;
            } else {
              interim += text;
            }
          }
          setInterimText(interim || finalTranscript);
          if (finalTranscript.trim()) {
            let cleaned = finalTranscript.trim();
            if (optionsRef.current.wakeWordEnabled) {
              cleaned = cleaned.replace(/^(?:hey\s+)?ultron[,\s]*/i, '').trim();
            }
            if (cleaned) {
              optionsRef.current.onTranscriptReady(cleaned);
            }
            stopListening();
          }
        };

        recognition.onerror = (ev) => {
          if (ev.error !== 'aborted' && ev.error !== 'no-speech') {
            setVoiceError(`Voice input error: ${ev.error}`);
          }
          stopListening();
        };

        recognition.onend = () => {
          setIsListening(false);
          syncTrayListeningState(false);
          stopMeter();
        };

        recognitionRef.current = recognition;
        recognition.start();
        setIsListening(true);
        syncTrayListeningState(true);
        return;
      } catch {
        // Fall through to MediaRecorder + Gemini Transcribe
      }
    }

    // Fallback to MediaRecorder + Gemini 3.5 Transcribe
    if (!stream) {
      setVoiceError('Microphone access denied or unavailable in this browser.');
      return;
    }

    setSttEngineLabel('cloud-gemini');
    chunksRef.current = [];
    const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
    const recorder = new MediaRecorder(stream, {mimeType});
    recorderRef.current = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };

    recorder.onstop = async () => {
      const blob = new Blob(chunksRef.current, {type: mimeType});
      if (blob.size < 400) return;
      const reader = new FileReader();
      reader.onloadend = async () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const base64 = result.split(',')[1];
        if (!base64) return;
        try {
          setInterimText('Transcribing audio...');
          const res = await transcribeAudioCloud(base64, mimeType);
          if (res.text) {
            optionsRef.current.onTranscriptReady(res.text);
          }
        } catch (err) {
          setVoiceError(err instanceof Error ? err.message : 'Cloud transcription failed');
        } finally {
          setInterimText('');
        }
      };
      reader.readAsDataURL(blob);
    };

    recorder.start();
    setIsListening(true);
    syncTrayListeningState(true);
  }, [startMeter, stopListening, stopMeter]);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    optionsRef.current.onSpeakingChange?.(false);
  }, []);

  const speakText = useCallback(async (text: string) => {
    if (!optionsRef.current.speakReplies || !text.trim()) return;
    stopSpeaking();

    const cleanText = text.replace(/[`#*_-]{2,}/g, ' ').replace(/\s+/g, ' ').trim();
    optionsRef.current.onSpeakingChange?.(true);

    if (optionsRef.current.preferCloudTts) {
      const dataUri = await synthesizeSpeechCloud(cleanText, optionsRef.current.ttsVoice);
      if (dataUri) {
        const audio = new Audio(dataUri);
        activeAudioRef.current = audio;
        audio.onended = () => optionsRef.current.onSpeakingChange?.(false);
        audio.onerror = () => optionsRef.current.onSpeakingChange?.(false);
        try {
          await audio.play();
          return;
        } catch {
          // fallback to browser speechSynthesis
        }
      }
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const utter = new SpeechSynthesisUtterance(cleanText.slice(0, 420));
      utter.rate = 1.04;
      utter.pitch = 0.88;
      utter.onend = () => optionsRef.current.onSpeakingChange?.(false);
      utter.onerror = () => optionsRef.current.onSpeakingChange?.(false);
      window.speechSynthesis.speak(utter);
    } else {
      optionsRef.current.onSpeakingChange?.(false);
    }
  }, [stopSpeaking]);

  useEffect(() => {
    return () => {
      stopListening();
      stopSpeaking();
    };
  }, [stopListening, stopSpeaking]);

  return {
    isListening,
    interimText,
    micLevel,
    sttEngineLabel,
    voiceError,
    startListening,
    stopListening,
    speakText,
    stopSpeaking,
  };
}
