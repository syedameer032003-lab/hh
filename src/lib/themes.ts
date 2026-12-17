import {AccentThemeId, ColorMode, ThemePreset} from '../types';

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'crimson',
    name: 'Crimson Core',
    description: 'Signature OpenUltron red neural accent with deep obsidian slate.',
    swatchHex: '#dc2626',
    orbHex: '#ef4444',
  },
  {
    id: 'arctic',
    name: 'Arctic Slate',
    description: 'Cool precision cyan-blue tuned for extended coding and reading.',
    swatchHex: '#0284c7',
    orbHex: '#38bdf8',
  },
  {
    id: 'amber',
    name: 'Solar Amber',
    description: 'Warm studio instrumentation amber for low-glare evening sessions.',
    swatchHex: '#d97706',
    orbHex: '#f59e0b',
  },
  {
    id: 'emerald',
    name: 'Emerald Matrix',
    description: 'Balanced forest green telemetry accent for local automation.',
    swatchHex: '#16a34a',
    orbHex: '#22c55e',
  },
  {
    id: 'graphite',
    name: 'Graphite Mono',
    description: 'Restrained neutral monochrome slate with minimal visual distraction.',
    swatchHex: '#475569',
    orbHex: '#94a3b8',
  },
];

export function applyThemeToDocument(colorMode: ColorMode, accent: AccentThemeId): void {
  const root = document.documentElement;
  if (colorMode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  root.setAttribute('data-accent', accent);
}
