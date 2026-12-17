import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Brain,
  Check,
  Cpu,
  Eye,
  FolderOpen,
  Maximize2,
  Menu,
  Mic,
  MicOff,
  MousePointerClick,
  Palette,
  Plug,
  Send,
  ShieldAlert,
  Sliders,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import {DeviceAppxView} from './components/DeviceAppxView';
import {FileManagerView} from './components/FileManagerView';
import {IntegrationsView} from './components/IntegrationsView';
import {MemoryBriefView} from './components/MemoryBriefView';
import {NeuralCoreCanvas} from './components/NeuralCoreCanvas';
import {ThemesTrayView} from './components/ThemesTrayView';
import {ToolsReconView} from './components/ToolsReconView';
import {VoiceModelsView} from './components/VoiceModelsView';
import {useVoiceAssistant} from './hooks/useVoiceAssistant';
import {
  analyzeScreenVision,
  executeSystemCommand,
  fetchSystemProfile,
  isTauriRuntime,
  loadStoreBucket,
  runDesktopGuiAction,
  runPilotTask,
  saveStoreBucket,
  sendAssistantPrompt,
} from './lib/bridge';
import {applyThemeToDocument, THEME_PRESETS} from './lib/themes';
import {
  AccentThemeId,
  AssistantMode,
  ChatMessage,
  CloudModelId,
  CloudProviderId,
  ColorMode,
  CoreLook,
  NavSection,
  OrbState,
  ReminderItem,
  SystemProfile,
} from './types';

const QUICK_PROMPTS = [
  'Open Google Chrome',
  'What is on my screen?',
  'Morning brief',
  'Read clipboard',
  'List running Windows apps',
  'Remind me in 10 minutes to stretch',
];

const NAV_ITEMS: Array<{id: NavSection; label: string; icon: typeof Sparkles}> = [
  {id: 'assistant', label: 'Assistant HUD', icon: Sparkles},
  {id: 'memory', label: 'Memory & Brief', icon: Brain},
  {id: 'tools', label: 'Tools & Recon', icon: Wrench},
  {id: 'integrations', label: 'Integrations', icon: Plug},
  {id: 'files', label: 'Local Files', icon: FolderOpen},
  {id: 'voice', label: 'Voice & Models', icon: Sliders},
  {id: 'themes', label: 'Themes & Tray', icon: Palette},
  {id: 'device', label: 'Device & APPX', icon: Cpu},
];

export default function App() {
  const [nav, setNav] = useState<NavSection>('assistant');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Persisted UI preferences
  const [colorMode, setColorMode] = useState<ColorMode>(() => {
    return (localStorage.getItem('openultron.colorMode') as ColorMode) || 'dark';
  });
  const [accentTheme, setAccentTheme] = useState<AccentThemeId>(() => {
    return (localStorage.getItem('openultron.accent') as AccentThemeId) || 'crimson';
  });
  const [coreLook, setCoreLook] = useState<CoreLook>(() => {
    return (localStorage.getItem('openultron.coreLook') as CoreLook) || 'orb';
  });

  // Assistant & Voice configuration
  const [mode, setMode] = useState<AssistantMode>('auto');
  const [cloudProvider, setCloudProvider] = useState<CloudProviderId>('gemini');
  const [cloudModel, setCloudModel] = useState<CloudModelId>('gemini-4-hydrogen');
  const [localOllamaModel, setLocalOllamaModel] = useState('qwen3.5:0.8b');
  const [sttModel, setSttModel] = useState('ggml-base.en-q5_1.bin');
  const [wakeWordEnabled, setWakeWordEnabled] = useState(true);
  const [alwaysOnWakeDaemon, setAlwaysOnWakeDaemon] = useState(false);
  const [voiceprintGate, setVoiceprintGate] = useState(true);
  const [speakReplies, setSpeakReplies] = useState(true);
  const [preferCloudTts, setPreferCloudTts] = useState(false);
  const [ttsVoice, setTtsVoice] = useState('Fenrir');
  const [pilotModeEnabled, setPilotModeEnabled] = useState(false);

  // System Tray state
  const [minimizeToTrayOnClose, setMinimizeToTrayOnClose] = useState(true);
  const [autostartEnabled, setAutostartEnabled] = useState(false);
  const [isTrayMinimized, setIsTrayMinimized] = useState(false);

  // Assistant runtime state
  const [profile, setProfile] = useState<SystemProfile | null>(null);
  const [inputText, setInputText] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [pilotStatus, setPilotStatus] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-1',
      role: 'assistant',
      text: 'OpenUltron ready. Say "Ultron" or type any command to launch apps, run Pilot UI automation, inspect your screen, manage memories/reminders, search the web, or manage files.',
      timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}),
      engine: 'local-offline',
      model: 'Local Core',
      latencyMs: 8,
    },
  ]);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const imageUploadRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    applyThemeToDocument(colorMode, accentTheme);
    localStorage.setItem('openultron.colorMode', colorMode);
    localStorage.setItem('openultron.accent', accentTheme);
    localStorage.setItem('openultron.coreLook', coreLook);
  }, [colorMode, accentTheme, coreLook]);

  useEffect(() => {
    fetchSystemProfile()
      .then((p) => {
        setProfile(p);
        if (p.recommendedStack.sttModel) setSttModel(p.recommendedStack.sttModel);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({behavior: 'smooth'});
  }, [messages, isThinking, pilotStatus]);

  // Proactive background reminder checker (triggers HUD message + OS notification when due)
  useEffect(() => {
    const id = window.setInterval(async () => {
      try {
        const list = await loadStoreBucket<ReminderItem[]>('reminders', []);
        const now = Date.now();
        let changed = false;
        const next = list.map((rem) => {
          if (!rem.completed && !rem.notified && new Date(rem.dueAt).getTime() <= now) {
            changed = true;
            setMessages((prev) => [
              ...prev,
              {
                id: `rem-alert-${Date.now()}`,
                role: 'assistant',
                text: `Reminder due: ${rem.text}`,
                timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}),
                engine: 'local-scheduler',
                model: 'Proactive Scheduler',
              },
            ]);
            speakTextRef.current(`Reminder: ${rem.text}`);
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              new Notification('OpenUltron Reminder', {body: rem.text});
            }
            return {...rem, notified: true};
          }
          return rem;
        });
        if (changed) {
          await saveStoreBucket('reminders', next);
        }
      } catch {
        // ignore polling error
      }
    }, 15_000);
    return () => clearInterval(id);
  }, []);

  const activePreset = useMemo(
    () => THEME_PRESETS.find((t) => t.id === accentTheme) || THEME_PRESETS[0],
    [accentTheme]
  );

  const handleSendPrompt = useCallback(
    async (rawPrompt: string) => {
      const prompt = rawPrompt.trim();
      if (!prompt || isThinking) return;

      const lower = prompt.toLowerCase();
      if (lower.includes('humanoid mode')) {
        setCoreLook('humanoid');
      } else if (lower.includes('back to the orb') || lower.includes('orb mode')) {
        setCoreLook('orb');
      }

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: prompt,
        timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}),
      };
      setMessages((prev) => [...prev, userMsg]);
      setInputText('');
      setChatError(null);
      setIsThinking(true);

      try {
        if (pilotModeEnabled || /^pilot:\s*/i.test(prompt)) {
          const goal = prompt.replace(/^pilot:\s*/i, '').trim();
          const pilotRes = await runPilotTask(
            goal,
            {mode, cloudModel, cloudProvider, localOllamaModel},
            (statusText) => setPilotStatus(statusText)
          );
          setPilotStatus(null);
          const botMsg: ChatMessage = {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: pilotRes.summary,
            timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}),
            engine: 'pilot-automation',
            model: 'UI Automation Pilot',
            pendingApproval: pilotRes.pendingApproval,
          };
          setMessages((prev) => [...prev, botMsg]);
          speakTextRef.current(pilotRes.summary);
          return;
        }

        const res = await sendAssistantPrompt({
          prompt,
          mode,
          cloudModel,
          cloudProvider,
          localOllamaModel,
          history: messages.slice(-6).map((m) => ({role: m.role, text: m.text})),
        });

        const botMsg: ChatMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}),
          engine: res.engine,
          model: res.model,
          latencyMs: res.latencyMs,
          redactedCount: res.redactedCount,
          pendingApproval: res.pendingApproval,
        };
        setMessages((prev) => [...prev, botMsg]);
        speakTextRef.current(res.reply);
      } catch (err) {
        setPilotStatus(null);
        setChatError(err instanceof Error ? err.message : 'Assistant request failed');
      } finally {
        setIsThinking(false);
      }
    },
    [cloudModel, cloudProvider, isThinking, localOllamaModel, messages, mode, pilotModeEnabled]
  );

  const handleInspectScreenClick = async () => {
    if (isThinking) return;
    if (!isTauriRuntime()) {
      imageUploadRef.current?.click();
      return;
    }
    setIsThinking(true);
    setChatError(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: 'Inspect what is currently on my screen',
      timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}),
    };
    setMessages((prev) => [...prev, userMsg]);
    try {
      const vis = await analyzeScreenVision(
        'Describe what is on my screen right now and summarize key visible information.',
        mode === 'cloud',
        localOllamaModel
      );
      const botMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: vis.reply,
        timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}),
        engine: 'screen-vision',
        model: vis.model,
        latencyMs: vis.latencyMs,
      };
      setMessages((prev) => [...prev, botMsg]);
      speakTextRef.current(vis.reply);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Screen vision failed');
    } finally {
      setIsThinking(false);
    }
  };

  const handleUploadVisionImage = async (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const base64 = dataUrl.split(',')[1];
      if (!base64) return;
      setIsThinking(true);
      setChatError(null);
      setMessages((prev) => [
        ...prev,
        {
          id: `u-${Date.now()}`,
          role: 'user',
          text: `Inspect uploaded screenshot (${file.name})`,
          timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}),
        },
      ]);
      try {
        const vis = await analyzeScreenVision(
          'Describe what is shown in this screenshot and highlight key details.',
          true,
          localOllamaModel,
          base64
        );
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: vis.reply,
            timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}),
            engine: 'screen-vision',
            model: vis.model,
            latencyMs: vis.latencyMs,
          },
        ]);
      } catch (err) {
        setChatError(err instanceof Error ? err.message : 'Vision analysis failed');
      } finally {
        setIsThinking(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePendingApproval = useCallback(
    async (msgId: string, approve: boolean) => {
      const targetMsg = messages.find((m) => m.id === msgId);
      const pending = targetMsg?.pendingApproval;
      if (!pending || pending.status !== 'pending') return;

      if (!approve) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId && m.pendingApproval
              ? {
                  ...m,
                  pendingApproval: {
                    ...m.pendingApproval,
                    status: 'cancelled',
                  },
                }
              : m
          )
        );
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: `Cancelled system command: ${pending.label}.`,
            timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}),
            engine: 'local-offline',
            model: 'Approval Gate',
          },
        ]);
        return;
      }

      // Double Verification Gate: Step 1 -> advance to Step 2 before executing
      if (pending.doubleConfirmStep === 1) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId && m.pendingApproval
              ? {
                  ...m,
                  pendingApproval: {
                    ...m.pendingApproval,
                    doubleConfirmStep: 2,
                  },
                }
              : m
          )
        );
        return;
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId && m.pendingApproval
            ? {
                ...m,
                pendingApproval: {
                  ...m.pendingApproval,
                  status: 'approved',
                },
              }
            : m
        )
      );

      if (!isTauriRuntime()) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: `System execution (${pending.label}) runs inside the installed Windows Tauri desktop app.`,
            timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}),
            engine: 'local-offline',
            model: 'Approval Gate',
          },
        ]);
        return;
      }

      try {
        const started = performance.now();
        const result =
          pending.action === 'desktop_click'
            ? await runDesktopGuiAction({action: 'click_element', target: pending.target})
            : await executeSystemCommand(
                pending.action,
                pending.target,
                Boolean(pending.requiresAdmin)
              );
        const doneMsg: ChatMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: result || `Executed ${pending.label}.`,
          timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}),
          engine: 'local-offline',
          model: pending.requiresAdmin ? 'OpenUltron Native Rust (Admin UAC)' : 'OpenUltron Native Rust',
          latencyMs: Math.round(performance.now() - started),
        };
        setMessages((prev) => [...prev, doneMsg]);
        speakTextRef.current(doneMsg.text);
      } catch (err) {
        const errText =
          typeof err === 'string' && err.trim()
            ? err
            : err instanceof Error && err.message
              ? err.message
              : `Failed to execute ${pending.label}.`;
        const canEscalate =
          !pending.requiresAdmin &&
          /access denied|administrator|elevat|privilege/i.test(errText) &&
          ['close_app', 'run_shell', 'clean_temp_files', 'set_brightness'].includes(pending.action);

        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: canEscalate
              ? `${errText}\n\nYou can retry this exact action with Windows Administrator (UAC) privileges using double verification below:`
              : errText,
            timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}),
            engine: 'local-offline',
            model: 'OpenUltron Native Rust',
            pendingApproval: canEscalate
              ? {
                  action: pending.action,
                  target: pending.target,
                  label: `ADMIN · ${pending.label}`,
                  status: 'pending',
                  requiresAdmin: true,
                  doubleConfirmStep: 1,
                }
              : undefined,
          },
        ]);
      }
    },
    [messages]
  );

  const voice = useVoiceAssistant({
    wakeWordEnabled,
    speakReplies,
    preferCloudTts: preferCloudTts && mode !== 'local',
    ttsVoice,
    onTranscriptReady: (transcript) => {
      handleSendPrompt(transcript);
    },
    onSpeakingChange: setIsSpeaking,
  });

  const speakTextRef = useRef(voice.speakText);
  speakTextRef.current = voice.speakText;

  // Global keyboard shortcut (Ctrl+Shift+U) matching Windows Tauri shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'u') {
        e.preventDefault();
        if (voice.isListening) {
          voice.stopListening();
        } else {
          voice.startListening();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [voice]);

  const orbState: OrbState = chatError
    ? 'error'
    : voice.isListening
      ? 'listening'
      : isThinking
        ? 'thinking'
        : isSpeaking
          ? 'speaking'
          : 'idle';

  const handleCycleTheme = () => {
    const idx = THEME_PRESETS.findIndex((t) => t.id === accentTheme);
    const next = THEME_PRESETS[(idx + 1) % THEME_PRESETS.length];
    setAccentTheme(next.id);
  };

  const handleAskAboutFile = (filePath: string, content: string) => {
    setNav('assistant');
    const prompt = `Summarize this local file (${filePath}):\n\n${content.slice(0, 1800)}`;
    handleSendPrompt(prompt);
  };

  const handleRunSkillPrompt = (prompt: string) => {
    setNav('assistant');
    handleSendPrompt(prompt);
  };

  const currentNavTitle = NAV_ITEMS.find((item) => item.id === nav)?.label || 'Assistant HUD';

  // Minimized to Windows System Tray Floating Orb Mode
  if (isTrayMinimized) {
    return (
      <div className="min-h-screen w-full bg-[var(--bg-canvas)] flex flex-col items-center justify-center p-6">
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 flex flex-col items-center gap-4 max-w-sm w-full">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            Minimized to System Tray · {voice.isListening ? 'Listening' : 'Standby'}
          </div>
          <NeuralCoreCanvas
            state={orbState}
            look={coreLook}
            micLevel={voice.micLevel}
            accentHex={activePreset.orbHex}
            size={180}
          />
          {voice.interimText && (
            <div className="text-xs text-[var(--text-primary)] text-center px-3 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] w-full">
              {voice.interimText}
            </div>
          )}
          <div className="flex items-center gap-2 w-full">
            <button
              type="button"
              onClick={() => (voice.isListening ? voice.stopListening() : voice.startListening())}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg text-white transition-opacity"
              style={{backgroundColor: 'var(--accent-primary)'}}
            >
              {voice.isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              {voice.isListening ? 'Stop Mic' : 'Speak'}
            </button>
            <button
              type="button"
              onClick={() => setIsTrayMinimized(false)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)]"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Restore
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-[var(--bg-canvas)] text-[var(--text-primary)] flex">
      {/* Hidden input for screenshot upload in browser preview */}
      <input
        ref={imageUploadRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadVisionImage(f);
          e.target.value = '';
        }}
      />

      {/* Desktop Sidebar (252px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[252px] border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-col justify-between transition-transform lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          {/* Brand Wordmark */}
          <div className="h-14 px-5 flex items-center justify-between border-b border-[var(--border-hairline)]">
            <span className="font-display text-base font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0">
              OpenUltron
            </span>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="lg:hidden p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Primary Navigation */}
          <nav className="p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = nav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setNav(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-alt)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon
                    className="w-4 h-4 shrink-0"
                    style={active ? {color: 'var(--accent-primary)'} : undefined}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Hardware & Runtime Summary */}
        <div className="p-4 border-t border-[var(--border-hairline)] space-y-1.5 text-[11px] text-[var(--text-muted)]">
          <div className="font-medium text-[var(--text-secondary)]">
            {isTauriRuntime() ? 'Windows Tauri Native' : 'Desktop Workspace Preview'}
          </div>
          <div className="font-mono tabular-nums">
            {profile?.deviceName || 'LAPTOP-79G42SDS'} · {profile?.ramAvailableGb.toFixed(2) || '3.65'} GB free
          </div>
          <div className="truncate">
            STT: <span className="font-mono">{sttModel.replace('.bin', '')}</span>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        {/* Top Bar Contract: Breadcrumb (Left) + Single Primary Action (Right) */}
        <header className="h-14 px-5 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-between gap-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)]"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm font-medium text-[var(--text-secondary)] truncate">
              <span>OpenUltron</span>
              <span className="mx-2 text-[var(--text-muted)]">/</span>
              <span className="text-[var(--text-primary)]">{currentNavTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setIsTrayMinimized(true)}
              className="px-4 py-2 text-xs font-medium rounded-lg text-white transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
              style={{backgroundColor: 'var(--accent-primary)'}}
            >
              Minimize to Tray
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 overflow-y-auto p-5 lg:p-6">
          {nav === 'assistant' && (
            <div className="max-w-6xl mx-auto h-full flex flex-col gap-5">
              {/* Workspace Mode Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
                  {(
                    [
                      {id: 'auto', label: 'Hybrid Auto'},
                      {id: 'local', label: 'Offline Local'},
                      {id: 'cloud', label: 'Cloud AI'},
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setMode(item.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        mode === item.id
                          ? 'text-white'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                      style={mode === item.id ? {backgroundColor: 'var(--accent-primary)'} : undefined}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPilotModeEnabled((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                      pilotModeEnabled
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <MousePointerClick className="w-3.5 h-3.5" />
                    {pilotModeEnabled ? 'Pilot Mode On' : 'Pilot Mode Off'}
                  </button>

                  <button
                    type="button"
                    onClick={handleInspectScreenClick}
                    disabled={isThinking}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Inspect Screen
                  </button>

                  <button
                    type="button"
                    onClick={() => setSpeakReplies((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                  >
                    {speakReplies ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                    {speakReplies ? 'Voice On' : 'Muted'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setCoreLook(coreLook === 'orb' ? 'humanoid' : 'orb')}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                  >
                    {coreLook === 'orb' ? 'Switch to Humanoid' : 'Switch to Orb'}
                  </button>
                </div>
              </div>

              {/* Assistant Split Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1 min-h-0">
                {/* Left Column: Reactive Neural Core + Mic Controls */}
                <div className="lg:col-span-5 flex flex-col justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                    <span>
                      {orbState === 'listening'
                        ? 'Listening for command'
                        : orbState === 'thinking'
                          ? 'Processing request'
                          : orbState === 'speaking'
                            ? 'Speaking response'
                            : 'Standby · Wake word "Ultron"'}
                    </span>
                    <span className="font-mono">Ctrl+Shift+U</span>
                  </div>

                  <div className="flex flex-col items-center justify-center py-4">
                    <NeuralCoreCanvas
                      state={orbState}
                      look={coreLook}
                      micLevel={voice.micLevel}
                      accentHex={activePreset.orbHex}
                      size={236}
                    />
                    {voice.interimText && (
                      <p className="mt-2 text-xs text-center text-[var(--text-primary)] px-3 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] max-w-full">
                        {voice.interimText}
                      </p>
                    )}
                    {voice.voiceError && (
                      <p className="mt-2 text-xs text-center text-red-400">{voice.voiceError}</p>
                    )}
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          voice.isListening ? voice.stopListening() : voice.startListening()
                        }
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg text-white transition-opacity hover:opacity-90 whitespace-nowrap"
                        style={{backgroundColor: 'var(--accent-primary)'}}
                      >
                        {voice.isListening ? (
                          <>
                            <MicOff className="w-4 h-4" />
                            Stop Listening
                          </>
                        ) : (
                          <>
                            <Mic className="w-4 h-4" />
                            Start Voice Recognition
                          </>
                        )}
                      </button>

                      {isSpeaking && (
                        <button
                          type="button"
                          onClick={voice.stopSpeaking}
                          className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] whitespace-nowrap shrink-0"
                        >
                          <Square className="w-3.5 h-3.5" />
                          Stop Audio
                        </button>
                      )}
                    </div>

                    <div className="text-[11px] text-[var(--text-muted)] flex items-center justify-between pt-1">
                      <span>STT: {voice.sttEngineLabel === 'offline-browser' ? 'Local Speech / Whisper' : 'Gemini 3.5 Transcribe'}</span>
                      <span className="font-mono tabular-nums">
                        {mode === 'local' ? localOllamaModel : `${cloudProvider} · ${cloudModel}`}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right Column: Conversation & Quick Commands */}
                <div className="lg:col-span-7 flex flex-col rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden min-h-[420px]">
                  <div className="flex-1 overflow-y-auto p-5 space-y-4">
                    {messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          msg.role === 'user' ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div
                          className={`max-w-[88%] rounded-xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                            msg.role === 'user'
                              ? 'text-white'
                              : 'border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]'
                          }`}
                          style={
                            msg.role === 'user' ? {backgroundColor: 'var(--accent-primary)'} : undefined
                          }
                        >
                          <div>{msg.text}</div>
                          {msg.pendingApproval && (
                            <div className="mt-3 pt-3 border-t border-[var(--border-hairline)] space-y-2.5">
                              <div className="flex items-center gap-2 text-[11px] font-medium text-[var(--text-secondary)]">
                                <ShieldAlert className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--accent-primary)'}} />
                                <span>
                                  {msg.pendingApproval.requiresAdmin
                                    ? 'Admin Control (UAC) · '
                                    : 'Approval Gate · '}
                                  {msg.pendingApproval.label}
                                </span>
                              </div>
                              {msg.pendingApproval.status === 'pending' &&
                                msg.pendingApproval.doubleConfirmStep === 2 && (
                                  <div className="px-2.5 py-2 rounded-md border border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-200">
                                    Second verification required: clicking below will{' '}
                                    {msg.pendingApproval.requiresAdmin
                                      ? 'launch Windows UAC Administrator elevation and execute this command.'
                                      : 'immediately execute this system power command.'}
                                  </div>
                                )}
                              {msg.pendingApproval.status === 'pending' ? (
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handlePendingApproval(msg.id, true)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-md text-white transition-opacity hover:opacity-90"
                                    style={{backgroundColor: 'var(--accent-primary)'}}
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    {msg.pendingApproval.doubleConfirmStep === 1
                                      ? 'Verify Action (Step 1/2)'
                                      : msg.pendingApproval.doubleConfirmStep === 2
                                        ? msg.pendingApproval.requiresAdmin
                                          ? 'Final Confirm · Run as Admin (Step 2/2)'
                                          : 'Final Confirm · Execute (Step 2/2)'
                                        : 'Approve & Run'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handlePendingApproval(msg.id, false)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div className="text-[11px] text-[var(--text-muted)]">
                                  {msg.pendingApproval.status === 'approved' ? 'Approved and executed' : 'Cancelled by user'}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--text-muted)] tabular-nums">
                          <span>{msg.timestamp}</span>
                          {msg.model && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{msg.model}</span>
                            </>
                          )}
                          {typeof msg.latencyMs === 'number' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{msg.latencyMs} ms</span>
                            </>
                          )}
                          {typeof msg.redactedCount === 'number' && msg.redactedCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{msg.redactedCount} secret(s) redacted</span>
                            </>
                          )}
                        </div>
                      </div>
                    ))}

                    {pilotStatus && (
                      <div className="text-xs text-[var(--text-secondary)] font-mono">
                        {pilotStatus}
                      </div>
                    )}

                    {isThinking && !pilotStatus && (
                      <div className="text-xs text-[var(--text-muted)]">
                        Generating response...
                      </div>
                    )}

                    {chatError && (
                      <div className="px-3.5 py-2.5 text-xs rounded-lg border border-red-500/30 bg-red-500/10 text-red-400">
                        {chatError}
                      </div>
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Quick Local & Hybrid Starters */}
                  <div className="px-4 py-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] flex items-center gap-2 overflow-x-auto">
                    {QUICK_PROMPTS.map((qp) => (
                      <button
                        key={qp}
                        type="button"
                        onClick={() => handleSendPrompt(qp)}
                        className="px-3 py-1.5 text-[11px] font-medium rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0"
                      >
                        {qp}
                      </button>
                    ))}
                  </div>

                  {/* Text Input */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSendPrompt(inputText);
                    }}
                    className="p-3.5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      placeholder={
                        pilotModeEnabled
                          ? 'Pilot Mode active — describe a multi-step Windows desktop task...'
                          : 'Ask OpenUltron to open apps, remember facts, search the web, or manage files...'
                      }
                      className="flex-1 px-3.5 py-2 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]"
                    />
                    <button
                      type="submit"
                      disabled={!inputText.trim() || isThinking}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg text-white disabled:opacity-40 transition-opacity whitespace-nowrap shrink-0"
                      style={{backgroundColor: 'var(--accent-primary)'}}
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send
                    </button>
                  </form>
                </div>
              </div>
            </div>
          )}

          {nav === 'memory' && <MemoryBriefView />}

          {nav === 'tools' && <ToolsReconView />}

          {nav === 'integrations' && (
            <IntegrationsView
              profile={profile}
              cloudProvider={cloudProvider}
              setCloudProvider={setCloudProvider}
              cloudModel={cloudModel}
              setCloudModel={setCloudModel}
              onRunSkillPrompt={handleRunSkillPrompt}
            />
          )}

          {nav === 'files' && <FileManagerView onAskAssistantAboutFile={handleAskAboutFile} />}

          {nav === 'voice' && (
            <VoiceModelsView
              mode={mode}
              setMode={setMode}
              cloudModel={cloudModel}
              setCloudModel={setCloudModel}
              localOllamaModel={localOllamaModel}
              setLocalOllamaModel={setLocalOllamaModel}
              sttModel={sttModel}
              setSttModel={setSttModel}
              wakeWordEnabled={wakeWordEnabled}
              setWakeWordEnabled={setWakeWordEnabled}
              alwaysOnWakeDaemon={alwaysOnWakeDaemon}
              setAlwaysOnWakeDaemon={setAlwaysOnWakeDaemon}
              voiceprintGate={voiceprintGate}
              setVoiceprintGate={setVoiceprintGate}
              speakReplies={speakReplies}
              setSpeakReplies={setSpeakReplies}
              preferCloudTts={preferCloudTts}
              setPreferCloudTts={setPreferCloudTts}
              ttsVoice={ttsVoice}
              setTtsVoice={setTtsVoice}
              onTestVoice={() =>
                voice.speakText(
                  'OpenUltron offline speech pipeline verified on IdeaPad Slim 3 hardware.'
                )
              }
              cloudConfigured={Boolean(profile?.runtime.cloudConfigured)}
            />
          )}

          {nav === 'themes' && (
            <ThemesTrayView
              colorMode={colorMode}
              setColorMode={setColorMode}
              accentTheme={accentTheme}
              setAccentTheme={setAccentTheme}
              coreLook={coreLook}
              setCoreLook={setCoreLook}
              minimizeToTrayOnClose={minimizeToTrayOnClose}
              setMinimizeToTrayOnClose={setMinimizeToTrayOnClose}
              autostartEnabled={autostartEnabled}
              setAutostartEnabled={setAutostartEnabled}
              globalShortcut="Ctrl+Shift+U"
              isListening={voice.isListening}
              onTrayAction={(action) => {
                if (action === 'toggle-voice') {
                  if (voice.isListening) voice.stopListening();
                  else voice.startListening();
                } else if (action === 'cycle-theme') {
                  handleCycleTheme();
                } else if (action === 'minimize-orb') {
                  setIsTrayMinimized(true);
                }
              }}
            />
          )}

          {nav === 'device' && <DeviceAppxView profile={profile} />}
        </main>
      </div>
    </div>
  );
}
