import {Monitor, Moon, Palette, Sun, TerminalSquare} from 'lucide-react';
import {THEME_PRESETS} from '../lib/themes';
import {AccentThemeId, ColorMode, CoreLook} from '../types';

interface ThemesTrayViewProps {
  colorMode: ColorMode;
  setColorMode: (mode: ColorMode) => void;
  accentTheme: AccentThemeId;
  setAccentTheme: (accent: AccentThemeId) => void;
  coreLook: CoreLook;
  setCoreLook: (look: CoreLook) => void;
  minimizeToTrayOnClose: boolean;
  setMinimizeToTrayOnClose: (v: boolean) => void;
  autostartEnabled: boolean;
  setAutostartEnabled: (v: boolean) => void;
  globalShortcut: string;
  isListening: boolean;
  onTrayAction: (action: 'toggle-voice' | 'cycle-theme' | 'minimize-orb') => void;
}

export function ThemesTrayView(props: ThemesTrayViewProps) {
  return (
    <div className="space-y-6 max-w-5xl">
      {/* Surface Mode & Visual Core */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Palette className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">Customizable Themes</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Applies immediately across the desktop HUD, Neural Core particle shader, and Floating Orb.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={() => props.setColorMode('dark')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                props.colorMode === 'dark'
                  ? 'text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              style={props.colorMode === 'dark' ? {backgroundColor: 'var(--accent-primary)'} : undefined}
            >
              <Moon className="w-3.5 h-3.5" />
              Dark Mode
            </button>
            <button
              type="button"
              onClick={() => props.setColorMode('light')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                props.colorMode === 'light'
                  ? 'text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              style={props.colorMode === 'light' ? {backgroundColor: 'var(--accent-primary)'} : undefined}
            >
              <Sun className="w-3.5 h-3.5" />
              Light Mode
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {THEME_PRESETS.map((preset) => {
            const active = props.accentTheme === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => props.setAccentTheme(preset.id)}
                className={`text-left p-4 rounded-xl border transition-colors ${
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-surface-alt)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">{preset.name}</span>
                  <span
                    className="w-4 h-4 rounded-full border border-white/20 shrink-0"
                    style={{backgroundColor: preset.swatchHex}}
                  />
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-1.5 leading-relaxed">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>

        <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-[var(--text-primary)]">Assistant Hologram Look</div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Switch between OpenUltron's 3D particle Neural Orb or the Sentinel Humanoid Hologram.
            </div>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={() => props.setCoreLook('orb')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                props.coreLook === 'orb'
                  ? 'text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              style={props.coreLook === 'orb' ? {backgroundColor: 'var(--accent-primary)'} : undefined}
            >
              Neural Orb
            </button>
            <button
              type="button"
              onClick={() => props.setCoreLook('humanoid')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                props.coreLook === 'humanoid'
                  ? 'text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              style={props.coreLook === 'humanoid' ? {backgroundColor: 'var(--accent-primary)'} : undefined}
            >
              Sentinel Humanoid
            </button>
          </div>
        </div>
      </section>

      {/* Windows System Tray Integration */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <Monitor className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Windows System Tray Integration
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Implemented natively in `src-tauri/src/lib.rs` via `TrayIconBuilder` and `WindowEvent::CloseRequested`.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2">
          <div className="lg:col-span-7 space-y-3">
            <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] cursor-pointer">
              <div>
                <div className="text-xs font-medium text-[var(--text-primary)]">
                  Close Window to System Tray
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Keeps offline wake-word detection active in the background when you click Close.
                </div>
              </div>
              <input
                type="checkbox"
                checked={props.minimizeToTrayOnClose}
                onChange={(e) => props.setMinimizeToTrayOnClose(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent-primary)]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] cursor-pointer">
              <div>
                <div className="text-xs font-medium text-[var(--text-primary)]">
                  Launch Minimized on Windows Sign-In
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Registers APPX StartupTask under Windows 11 Task Manager Startup Apps.
                </div>
              </div>
              <input
                type="checkbox"
                checked={props.autostartEnabled}
                onChange={(e) => props.setAutostartEnabled(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent-primary)]"
              />
            </label>

            <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
              <div>
                <div className="text-xs font-medium text-[var(--text-primary)]">Global Push-to-Talk Shortcut</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Triggers voice capture from any Windows 11 workspace or full-screen app.
                </div>
              </div>
              <kbd className="px-2.5 py-1 text-xs font-mono rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]">
                {props.globalShortcut}
              </kbd>
            </div>
          </div>

          {/* Interactive Tray Context Menu Preview */}
          <div className="lg:col-span-5 p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] mb-3">
                <TerminalSquare className="w-3.5 h-3.5" />
                <span>Interactive Tray Menu</span>
              </div>
              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)] overflow-hidden">
                <button
                  type="button"
                  onClick={() => props.onTrayAction('minimize-orb')}
                  className="w-full text-left px-3.5 py-2.5 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] transition-colors"
                >
                  Minimize to Floating Tray Orb
                </button>
                <button
                  type="button"
                  onClick={() => props.onTrayAction('toggle-voice')}
                  className="w-full text-left px-3.5 py-2.5 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] transition-colors"
                >
                  {props.isListening ? 'Pause Voice Recognition' : 'Start Voice Recognition'}
                </button>
                <button
                  type="button"
                  onClick={() => props.onTrayAction('cycle-theme')}
                  className="w-full text-left px-3.5 py-2.5 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] transition-colors"
                >
                  Cycle Accent Theme
                </button>
              </div>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] mt-3">
              Clicking any action above triggers the live interface state immediately, matching `openultron-tray` events.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
