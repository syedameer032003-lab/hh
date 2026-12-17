export type NavSection =
  | 'assistant'
  | 'memory'
  | 'tools'
  | 'integrations'
  | 'files'
  | 'voice'
  | 'themes'
  | 'device';

export type AssistantMode = 'auto' | 'local' | 'cloud';

export type CloudProviderId = 'gemini' | 'openrouter' | 'nvidia' | 'deepseek' | 'openai';

export type CloudModelId =
  | 'gemini-4-hydrogen'
  | 'gemini-3.5-flash-lite'
  | 'nvidia/qwen/qwen3.5-35b-a3b'
  | 'openrouter/auto'
  | 'deepseek-chat'
  | 'gpt-4.1-mini';

export type CoreLook = 'orb' | 'humanoid';

export type OrbState = 'idle' | 'listening' | 'thinking' | 'tool' | 'speaking' | 'error';

export type AccentThemeId = 'crimson' | 'arctic' | 'amber' | 'emerald' | 'graphite';

export type ColorMode = 'dark' | 'light';

export interface ThemePreset {
  id: AccentThemeId;
  name: string;
  description: string;
  swatchHex: string;
  orbHex: string;
}

export interface PendingSystemAction {
  action: string;
  target: string;
  label: string;
  status?: 'pending' | 'approved' | 'cancelled';
  requiresAdmin?: boolean;
  doubleConfirmStep?: 1 | 2;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  engine?: string;
  model?: string;
  latencyMs?: number;
  redactedCount?: number;
  pendingApproval?: PendingSystemAction;
}

export interface WorkspaceEntry {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  modifiedAt: string;
  extension: string;
  snippet?: string;
}

export interface SystemProfile {
  deviceName: string;
  manufacturer: string;
  model: string;
  cpu: string;
  cpuBaseMhz: number;
  ramTotalGb: number;
  ramUsableGb: number;
  ramAvailableGb: number;
  virtualMemGb: number;
  osVersion: string;
  security: {
    secureBoot: boolean;
    vbsRunning: boolean;
    hvciRunning: boolean;
    kernelDmaProtection: boolean;
    appControlPolicy: string;
  };
  recommendedStack: {
    sttModel: string;
    sttRamMb: number;
    sttThreads: number;
    localLlm: string;
    localLlmRamGb: number;
    cloudModel: string;
  };
  runtime: {
    cloudConfigured: boolean;
    workspaceRootItems: number;
    hostPlatform: string;
    providers?: Record<CloudProviderId, boolean>;
    connectors?: {
      telegram: boolean;
      gmail: boolean;
      calendarIcs: boolean;
    };
  };
}

export interface MemoryFact {
  id: string;
  fact: string;
  category: 'preference' | 'identity' | 'project' | 'general';
  createdAt: string;
}

export interface UserProfileData {
  displayName: string;
  homeCity: string;
  creatorMaskEnabled: boolean;
  timezone: string;
  notes: string;
}

export interface ReminderItem {
  id: string;
  text: string;
  dueAt: string;
  completed: boolean;
  notified?: boolean;
  createdAt: string;
}

export interface RedactionEvent {
  id: string;
  timestamp: string;
  count: number;
  destination: string;
}

export interface UiElementNode {
  id: number;
  name: string;
  controlType: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface UiSnapshot {
  windowTitle: string;
  processName: string;
  elements: UiElementNode[];
}

export interface WindowInfo {
  title: string;
  processName: string;
  pid: number;
}

export interface BrowserTabInfo {
  id: string;
  title: string;
  url: string;
  type: string;
  webSocketDebuggerUrl?: string;
}

export interface WebSearchHit {
  title: string;
  url: string;
  snippet: string;
}

export interface UrlReadResult {
  url: string;
  title: string;
  excerpt: string;
  length: number;
}

export interface BugBountyScope {
  program: string;
  inScope: string[];
  outOfScope: string[];
  updatedAt: string;
}

export interface BugBountyReconResult {
  target: string;
  inScope: boolean;
  dnsRecords: string[];
  httpStatus?: number;
  headersAudit: Array<{header: string; present: boolean; value?: string}>;
  subdomains?: string[];
  deepFindings?: Array<{path: string; status: number}>;
  checkedAt: string;
}

export interface DigestReport {
  generatedAt: string;
  city: string;
  weatherSummary: string;
  remindersToday: ReminderItem[];
  calendarEvents: CalendarEvent[];
  unreadEmails: EmailSummary[];
  workspaceHighlights: string[];
}

export interface CalendarEvent {
  summary: string;
  start: string;
  end?: string;
  location?: string;
}

export interface EmailSummary {
  uid: string;
  from: string;
  subject: string;
  date: string;
}

export interface SkillPack {
  id: string;
  name: string;
  category: 'automation' | 'research' | 'security' | 'productivity' | 'system';
  description: string;
  promptTemplate: string;
  enabled: boolean;
}

export interface TraceEntry {
  id: string;
  timestamp: string;
  engine: string;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  isLocal: boolean;
  summary: string;
}

export interface VoiceprintProfile {
  enrolled: boolean;
  enrolledAt?: string;
  meanRms: number;
  spectralCentroidHz: number;
  zeroCrossingRate: number;
  threshold: number;
}
