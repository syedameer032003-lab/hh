import {
  AssistantMode,
  BrowserTabInfo,
  BugBountyReconResult,
  CalendarEvent,
  CloudModelId,
  CloudProviderId,
  DigestReport,
  EmailSummary,
  MemoryFact,
  PendingSystemAction,
  ReminderItem,
  SkillPack,
  SystemProfile,
  TraceEntry,
  UiSnapshot,
  UrlReadResult,
  UserProfileData,
  WebSearchHit,
  WindowInfo,
  WorkspaceEntry,
} from '../types';
import {
  applyCreatorMask,
  recordRedactionEvent,
  redactSensitiveText,
  restoreCreatorMask,
} from './safety';

declare global {
  interface Window {
    __TAURI_INTERNALS__?: {
      invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
    };
  }
}

export function isTauriRuntime(): boolean {
  return Boolean(typeof window !== 'undefined' && window.__TAURI_INTERNALS__?.invoke);
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!window.__TAURI_INTERNALS__?.invoke) {
    throw new Error('Tauri runtime not available');
  }
  return window.__TAURI_INTERNALS__.invoke<T>(cmd, args);
}

function formatTauriError(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err.trim()) return err.trim();
  if (err && typeof err === 'object' && 'message' in err && typeof (err as {message: unknown}).message === 'string') {
    return (err as {message: string}).message;
  }
  return fallback;
}

async function safeJson<T>(res: Response): Promise<T> {
  const ct = res.headers.get('content-type') || '';
  const text = await res.text();
  if (!ct.includes('application/json') && text.trimStart().startsWith('<')) {
    throw new Error('Local API server is not running in standalone desktop mode.');
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Invalid server response (${res.status})`);
  }
}

const DESTRUCTIVE_ACTIONS = new Set([
  'close_app',
  'close_app_admin',
  'power_sleep',
  'power_restart',
  'power_shutdown',
  'run_shell',
  'admin_shell',
  'clean_temp_files',
  'set_startup_app',
]);

export const DEFAULT_USER_PROFILE: UserProfileData = {
  displayName: 'User',
  homeCity: 'Bengaluru',
  creatorMaskEnabled: false,
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
  notes: '',
};

export const DEFAULT_SKILL_PACKS: SkillPack[] = [
  {
    id: 'skill-morning-brief',
    name: 'Morning Executive Brief',
    category: 'productivity',
    description: 'Combines live weather, upcoming reminders, calendar agenda, and workspace highlights.',
    promptTemplate: 'Run my morning brief and highlight priority reminders.',
    enabled: true,
  },
  {
    id: 'skill-pilot-app',
    name: 'Windows UI Pilot',
    category: 'automation',
    description: 'Inspects active window controls via UI Automation and automates multi-step clicks and typing.',
    promptTemplate: 'Inspect the active window and help me navigate its controls.',
    enabled: true,
  },
  {
    id: 'skill-research-digest',
    name: 'Deep Web Research',
    category: 'research',
    description: 'Runs DuckDuckGo queries and reads top URLs to synthesize cited summaries.',
    promptTemplate: 'Search the web for the latest release notes and summarize key changes.',
    enabled: true,
  },
  {
    id: 'skill-sec-audit',
    name: 'Authorized Recon Auditor',
    category: 'security',
    description: 'Audits DNS records and HTTP security headers strictly within user-approved bug-bounty scope.',
    promptTemplate: 'Audit security headers for our authorized in-scope domain.',
    enabled: true,
  },
  {
    id: 'skill-sys-opt',
    name: 'IdeaPad RAM & Temp Guard',
    category: 'system',
    description: 'Monitors i5-13420H memory headroom, startup apps, battery health, and temp cleanup.',
    promptTemplate: 'Check battery status, startup apps, and available RAM budget.',
    enabled: true,
  },
];

export async function loadStoreBucket<T>(bucket: string, fallback: T): Promise<T> {
  const lsKey = `openultron.bucket.${bucket}`;
  try {
    if (isTauriRuntime()) {
      const raw = await tauriInvoke<string>('ultron_store_get', {bucket});
      if (raw && raw !== 'null') {
        const parsed = JSON.parse(raw) as T;
        localStorage.setItem(lsKey, JSON.stringify(parsed));
        return parsed;
      }
    } else {
      const res = await fetch(`/api/store/${encodeURIComponent(bucket)}`);
      if (res.ok) {
        const json = await safeJson<{data: T | null}>(res);
        if (json.data !== null && json.data !== undefined) {
          localStorage.setItem(lsKey, JSON.stringify(json.data));
          return json.data;
        }
      }
    }
  } catch {
    // fallback to localStorage
  }

  try {
    const cached = localStorage.getItem(lsKey);
    if (cached) return JSON.parse(cached) as T;
  } catch {
    // ignore parse error
  }
  return fallback;
}

export async function saveStoreBucket<T>(bucket: string, data: T): Promise<void> {
  const lsKey = `openultron.bucket.${bucket}`;
  try {
    localStorage.setItem(lsKey, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
  try {
    if (isTauriRuntime()) {
      await tauriInvoke('ultron_store_set', {bucket, payload: JSON.stringify(data, null, 2)});
    } else {
      await fetch(`/api/store/${encodeURIComponent(bucket)}`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({data}),
      });
    }
  } catch {
    // non-fatal cache fallback
  }
}

export async function recordTrace(entry: Omit<TraceEntry, 'id' | 'timestamp'>): Promise<void> {
  const existing = await loadStoreBucket<TraceEntry[]>('traces', []);
  const next: TraceEntry[] = [
    {
      ...entry,
      id: `tr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
    },
    ...existing,
  ].slice(0, 80);
  await saveStoreBucket('traces', next);
}

export function computeEnergySavings(traces: TraceEntry[]) {
  let localCalls = 0;
  let cloudCalls = 0;
  let localTokens = 0;
  let cloudTokens = 0;
  for (const t of traces) {
    const total = t.promptTokens + t.completionTokens;
    if (t.isLocal) {
      localCalls += 1;
      localTokens += total;
    } else {
      cloudCalls += 1;
      cloudTokens += total;
    }
  }
  // Flagship comparison baseline ($2/$12 per 1M tokens & 0.35 Wh per 1k cloud tokens vs local ~0.06 Wh)
  const usdSavedVsFlagship = +((localTokens / 1_000_000) * 6.5).toFixed(4);
  const whSaved = +((localTokens / 1000) * 0.29).toFixed(3);
  return {
    totalCalls: traces.length,
    localCalls,
    cloudCalls,
    localTokens,
    cloudTokens,
    usdSavedVsFlagship,
    whSaved,
  };
}

// Safe recursive-descent math expression evaluator (no eval/Function)
function evaluateSafeArithmetic(expr: string): number | null {
  const cleaned = expr.replace(/\s+/g, '');
  if (!cleaned || !/^[0-9+\-*/().%]+$/.test(cleaned)) return null;
  let pos = 0;

  function parseExpression(): number {
    let left = parseTerm();
    while (pos < cleaned.length && (cleaned[pos] === '+' || cleaned[pos] === '-')) {
      const op = cleaned[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseFactor();
    while (pos < cleaned.length && (cleaned[pos] === '*' || cleaned[pos] === '/' || cleaned[pos] === '%')) {
      const op = cleaned[pos++];
      const right = parseFactor();
      if (op === '*') left *= right;
      else if (op === '/') {
        if (right === 0) throw new Error('Division by zero');
        left /= right;
      } else {
        left %= right;
      }
    }
    return left;
  }

  function parseFactor(): number {
    if (cleaned[pos] === '+') {
      pos++;
      return parseFactor();
    }
    if (cleaned[pos] === '-') {
      pos++;
      return -parseFactor();
    }
    if (cleaned[pos] === '(') {
      pos++;
      const val = parseExpression();
      if (cleaned[pos] !== ')') throw new Error('Unclosed parenthesis');
      pos++;
      return val;
    }
    const start = pos;
    while (pos < cleaned.length && (/[0-9.]/.test(cleaned[pos]))) {
      pos++;
    }
    if (start === pos) throw new Error('Unexpected token');
    const num = Number(cleaned.slice(start, pos));
    if (Number.isNaN(num)) throw new Error('Invalid number');
    return num;
  }

  try {
    const res = parseExpression();
    return pos === cleaned.length && Number.isFinite(res) ? res : null;
  } catch {
    return null;
  }
}

export async function executeSystemCommand(
  action: string,
  target = '',
  elevated = false
): Promise<string> {
  return tauriInvoke<string>('execute_system_command', {action, target, elevated});
}

async function processAiActionDirectives(rawReply: string): Promise<{
  cleanReply: string;
  pendingApproval?: PendingSystemAction;
}> {
  const actionRegex = /\[\[ACTION:([a-z0-9_]+)\|([^\]]*)\]\]/gi;
  const matches = [...rawReply.matchAll(actionRegex)];
  let cleanReply = rawReply.replace(actionRegex, '').trim();
  let pendingApproval: PendingSystemAction | undefined;

  if (matches.length > 0 && isTauriRuntime()) {
    const notes: string[] = [];
    for (const m of matches) {
      const action = m[1].trim().toLowerCase();
      const target = m[2].trim();
      if (DESTRUCTIVE_ACTIONS.has(action)) {
        const isAdminDirective = action === 'admin_shell' || action === 'close_app_admin';
        const mappedAction =
          action === 'admin_shell'
            ? 'run_shell'
            : action === 'close_app_admin'
              ? 'close_app'
              : action;
        const needsDouble =
          isAdminDirective || mappedAction === 'power_shutdown' || mappedAction === 'power_restart';
        pendingApproval = {
          action: mappedAction,
          target,
          label: `${isAdminDirective ? 'ADMIN: ' : ''}${mappedAction.replace(/_/g, ' ')}${target ? `: ${target}` : ''}`,
          status: 'pending',
          requiresAdmin: isAdminDirective,
          doubleConfirmStep: needsDouble ? 1 : undefined,
        };
      } else {
        try {
          if (action === 'web_search') {
            const hits = await webSearch(target);
            notes.push(
              hits.length
                ? `Web search results for "${target}":\n${hits
                    .slice(0, 4)
                    .map((h, i) => `${i + 1}. ${h.title} — ${h.url}`)
                    .join('\n')}`
                : `No instant web hits returned for "${target}".`
            );
          } else if (action === 'browser_open') {
            const out = await tauriInvoke<string>('browser_cdp_command', {
              action: 'browser_open',
              target,
            });
            if (out) notes.push(out);
          } else {
            const out = await executeSystemCommand(action, target);
            if (out) notes.push(out);
          }
        } catch (err) {
          notes.push(
            typeof err === 'string'
              ? err
              : err instanceof Error
                ? err.message
                : `Failed to run ${action}`
          );
        }
      }
    }
    if (notes.length > 0) {
      cleanReply = cleanReply ? `${cleanReply}\n\n${notes.join('\n')}` : notes.join('\n');
    }
  }

  return {cleanReply, pendingApproval};
}

async function runUnifiedLocalIntent(prompt: string): Promise<{
  reply: string;
  actionPerformed?: {type: string; target?: string};
  pendingApproval?: PendingSystemAction;
} | null> {
  const trimmed = prompt
    .trim()
    .replace(/^(?:(?:hey|ok|hi)\s+)?ultron[,:\s]+/i, '')
    .replace(/^(?:can you|could you|would you|please)\s+/i, '')
    .replace(/\s+(?:for me|please)[?.!]*$/i, '')
    .replace(/[?.!]+$/, '')
    .trim();
  const lower = trimmed.toLowerCase();

  // 1. Safe calculator intent (~0ms)
  const calcMatch = trimmed.match(/^(?:calculate|calc|compute|what\s+is)\s+([0-9+\-*/().%\s]+)$/i);
  if (calcMatch) {
    const result = evaluateSafeArithmetic(calcMatch[1]);
    if (result !== null) {
      return {
        reply: `${calcMatch[1].trim()} = ${result}`,
        actionPerformed: {type: 'calculator', target: calcMatch[1].trim()},
      };
    }
  }

  // 2. Persistent Memory & Reminders (works in both Tauri and Browser!)
  const rememberMatch = trimmed.match(/^remember\s+(?:that\s+)?(.+)$/i);
  if (rememberMatch) {
    const factText = rememberMatch[1].trim();
    const existing = await loadStoreBucket<MemoryFact[]>('memory', []);
    const fact: MemoryFact = {
      id: `mem-${Date.now()}`,
      fact: factText,
      category: /\b(city|live|name|work|age)\b/i.test(factText) ? 'identity' : 'general',
      createdAt: new Date().toISOString(),
    };
    await saveStoreBucket('memory', [fact, ...existing]);
    return {
      reply: `Saved to long-term memory: "${factText}".`,
      actionPerformed: {type: 'remember', target: factText},
    };
  }

  if (/^(?:what do you remember|recall|show memory|list memories|my memories)$/i.test(lower)) {
    const mems = await loadStoreBucket<MemoryFact[]>('memory', []);
    return {
      reply: mems.length
        ? `Remembered facts (${mems.length}):\n${mems.map((m, i) => `${i + 1}. ${m.fact}`).join('\n')}`
        : 'No facts stored in memory yet. Say "remember that I live in Chennai" to save one.',
      actionPerformed: {type: 'recall'},
    };
  }

  const forgetMatch = trimmed.match(/^forget\s+(?:that\s+)?(.+)$/i);
  if (forgetMatch) {
    const q = forgetMatch[1].trim().toLowerCase();
    const mems = await loadStoreBucket<MemoryFact[]>('memory', []);
    const filtered = mems.filter((m) => !m.fact.toLowerCase().includes(q));
    await saveStoreBucket('memory', filtered);
    const removed = mems.length - filtered.length;
    return {
      reply: removed > 0 ? `Forgot ${removed} matching memory item(s).` : `No stored memory matched "${forgetMatch[1].trim()}".`,
      actionPerformed: {type: 'forget', target: q},
    };
  }

  const remindInMatch = trimmed.match(/^remind\s+me\s+in\s+(\d+)\s*(?:min|minute|minutes|m)\s+(?:to\s+)?(.+)$/i);
  if (remindInMatch) {
    const mins = Math.max(1, Number(remindInMatch[1]));
    const text = remindInMatch[2].trim();
    const due = new Date(Date.now() + mins * 60_000);
    const reminders = await loadStoreBucket<ReminderItem[]>('reminders', []);
    const item: ReminderItem = {
      id: `rem-${Date.now()}`,
      text,
      dueAt: due.toISOString(),
      completed: false,
      createdAt: new Date().toISOString(),
    };
    await saveStoreBucket('reminders', [item, ...reminders]);
    return {
      reply: `Reminder set for ${due.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})} (in ${mins} min): "${text}".`,
      actionPerformed: {type: 'set_reminder', target: text},
    };
  }

  if (/^(?:list reminders|my reminders|upcoming reminders)$/i.test(lower)) {
    const reminders = await loadStoreBucket<ReminderItem[]>('reminders', []);
    const active = reminders.filter((r) => !r.completed);
    return {
      reply: active.length
        ? `Upcoming reminders (${active.length}):\n${active.map((r) => `- ${r.text} (due ${new Date(r.dueAt).toLocaleString()})`).join('\n')}`
        : 'No upcoming reminders.',
      actionPerformed: {type: 'list_reminders'},
    };
  }

  if (/\b(morning brief|daily briefing|daily digest)\b/.test(lower)) {
    const profile = await loadStoreBucket<UserProfileData>('profile', DEFAULT_USER_PROFILE);
    const brief = await fetchMorningBrief(profile.homeCity || 'Bengaluru');
    return {
      reply: `Morning Brief (${brief.city}):\nWeather: ${brief.weatherSummary}\nActive Reminders: ${brief.remindersToday.length}\nCalendar Events: ${brief.calendarEvents.length}\nUnread Emails: ${brief.unreadEmails.length}\nNotes: ${brief.workspaceHighlights.slice(0, 4).join(', ') || 'None'}`,
      actionPerformed: {type: 'morning_brief'},
    };
  }

  // 3. Web image search & download + Web search command
  const imgDownloadMatch =
    trimmed.match(
      /^(?:search\s+(?:the\s+web\s+|online\s+|google\s+)?(?:for\s+)?.+?\s+and\s+)?(?:download|save|fetch|get)\s+(?:me\s+)?(?:a|an|the)?\s*(?:picture|image|photo|wallpaper|pic)(?:s)?\s+of\s+(?:a|an|the)?\s*(.+?)(?:\s+(?:in|into|to)\s+(?:my\s+|the\s+)?(downloads|desktop|pictures|documents)(?:\s+folder)?)?$/i
    ) ||
    trimmed.match(
      /^(?:search\s+(?:the\s+web\s+|online\s+|google\s+)?(?:for\s+)?.+?\s+and\s+)?(?:download|save|fetch|get)\s+(?:me\s+)?(?:a|an|the)?\s*(.+?)\s*(?:picture|image|photo|wallpaper|pic)(?:s)?(?:\s+(?:in|into|to)\s+(?:my\s+|the\s+)?(downloads|desktop|pictures|documents)(?:\s+folder)?)?$/i
    );
  if (imgDownloadMatch && isTauriRuntime()) {
    const imgQuery = imgDownloadMatch[1].trim();
    const folder = (imgDownloadMatch[2] || 'downloads').trim().toLowerCase();
    const out = await executeSystemCommand('download_image', `${imgQuery}|${folder}`);
    return {
      reply: out,
      actionPerformed: {type: 'download_image', target: imgQuery},
    };
  }

  const searchWebMatch = trimmed.match(
    /^(?:search\s+(?:the\s+)?(?:web|google|internet)\s+for|web\s+search|look\s+up|google)\s+(.+)$/i
  );
  if (searchWebMatch) {
    const q = searchWebMatch[1].trim();
    const hits = await webSearch(q);
    return {
      reply: hits.length
        ? `Web search results for "${q}":\n${hits.slice(0, 5).map((h, i) => `${i + 1}. ${h.title}\n   ${h.url}\n   ${h.snippet}`).join('\n')}`
        : `No instant web hits returned for "${q}". Say "open google.com" or "open https://www.google.com/search?q=${encodeURIComponent(q)}" to open it in your browser.`,
      actionPerformed: {type: 'web_search', target: q},
    };
  }

  // Browser-only fallbacks for non-Tauri mode stop here
  if (!isTauriRuntime()) {
    return null;
  }

  // 4. Screen vision ("what is on my screen")
  if (/\b(what(?:'s| is) on my screen|read (?:the )?screen|inspect (?:the )?screen|analyze screen)\b/.test(lower)) {
    const vis = await analyzeScreenVision(prompt, false, 'qwen3.5:2b');
    return {
      reply: vis.reply,
      actionPerformed: {type: 'read_screen'},
    };
  }

  // 5. Power, Admin & destructive system commands (Approval Gate / Double Verification required)
  const adminPrefixMatch = trimmed.match(
    /^(?:admin(?:\s+run|\s+mode)?|run\s+as\s+admin(?:istrator)?|as\s+admin(?:istrator)?|elevated|sudo)\s*[:\-]?\s*(.+)$/i
  );
  if (adminPrefixMatch) {
    const inner = adminPrefixMatch[1].trim();
    const adminClose = inner.match(/^(?:close|kill|quit|exit|terminate)\s+(.+)$/i);
    if (adminClose) {
      const app = adminClose[1].trim();
      return {
        reply: `Administrator action requested: close "${app}". Complete double verification before Windows UAC elevation.`,
        pendingApproval: {
          action: 'close_app',
          target: app,
          label: `ADMIN · Close running app: ${app}`,
          status: 'pending',
          requiresAdmin: true,
          doubleConfirmStep: 1,
        },
      };
    }
    return {
      reply: 'Administrator PowerShell execution requested. Complete double verification before Windows UAC elevation.',
      pendingApproval: {
        action: 'run_shell',
        target: inner,
        label: `ADMIN · Run PowerShell: ${inner}`,
        status: 'pending',
        requiresAdmin: true,
        doubleConfirmStep: 1,
      },
    };
  }
  const closeAdminSuffix = trimmed.match(
    /^(?:force\s+)?(?:close|kill|quit|exit|terminate)\s+(.+?)\s+(?:as\s+admin(?:istrator)?|with\s+admin|elevated)$/i
  );
  if (closeAdminSuffix) {
    const app = closeAdminSuffix[1].trim();
    return {
      reply: `Administrator action requested: close "${app}". Complete double verification before Windows UAC elevation.`,
      pendingApproval: {
        action: 'close_app',
        target: app,
        label: `ADMIN · Close running app: ${app}`,
        status: 'pending',
        requiresAdmin: true,
        doubleConfirmStep: 1,
      },
    };
  }
  if (/^(?:shut\s*down|power\s*off)\b/.test(lower)) {
    return {
      reply: 'Shutdown requires double verification before running on Windows.',
      pendingApproval: {
        action: 'power_shutdown',
        target: '',
        label: 'Shut down Windows PC (5s delay)',
        status: 'pending',
        doubleConfirmStep: 1,
      },
    };
  }
  if (/^(?:restart|reboot)\b/.test(lower)) {
    return {
      reply: 'System restart requires double verification.',
      pendingApproval: {
        action: 'power_restart',
        target: '',
        label: 'Restart Windows PC (5s delay)',
        status: 'pending',
        doubleConfirmStep: 1,
      },
    };
  }
  if (/^(?:sleep|suspend)\b/.test(lower)) {
    return {
      reply: 'Entering sleep mode requires explicit approval.',
      pendingApproval: {action: 'power_sleep', target: '', label: 'Put Windows PC to sleep', status: 'pending'},
    };
  }
  if (/\b(clean temp|clear temp|delete temp)\b/.test(lower)) {
    return {
      reply: 'Cleaning Windows temporary files older than 24h requires confirmation.',
      pendingApproval: {action: 'clean_temp_files', target: '', label: 'Clean stale Windows %TEMP% files (>24h)', status: 'pending'},
    };
  }
  const closeMatch = trimmed.match(/^(?:close|kill|quit|exit|terminate)\s+(.+)$/i);
  if (closeMatch) {
    const app = closeMatch[1].trim();
    const isBulk = /^(?:all\s+other|other|all\s+open|all\s+running|all|every\s+other|every)\s+(?:apps?|windows?|programs?|processes)$|^everything(?:\s+else)?$|^all$/i.test(
      app
    );
    return {
      reply: isBulk
        ? 'Closing all other open desktop apps (excluding OpenUltron and Windows shell) requires confirmation.'
        : `Closing "${app}" requires confirmation so unsaved work is protected.`,
      pendingApproval: {
        action: 'close_app',
        target: app,
        label: isBulk ? 'Close all other open desktop apps' : `Close running app: ${app}`,
        status: 'pending',
      },
    };
  }
  const shellMatch = trimmed.match(/^(?:run\s+(?:powershell|command|cmd)|execute)\s+[:\-]?\s*(.+)$/i);
  if (shellMatch) {
    const cmd = shellMatch[1].trim();
    return {
      reply: 'Running an arbitrary PowerShell command requires explicit approval.',
      pendingApproval: {action: 'run_shell', target: cmd, label: `Run PowerShell: ${cmd}`, status: 'pending'},
    };
  }

  // 6. Extended PC controls (Clipboard, Screenshot, Brightness, Battery, Wi-Fi, Startup)
  if (/\b(read clipboard|what did i copy|show clipboard)\b/.test(lower)) {
    const out = await executeSystemCommand('read_clipboard', '');
    return {reply: out, actionPerformed: {type: 'read_clipboard'}};
  }
  if (/\b(take screenshot|capture screenshot|screenshot)\b/.test(lower)) {
    const out = await executeSystemCommand('take_screenshot', '');
    return {reply: out, actionPerformed: {type: 'take_screenshot'}};
  }
  const brightMatch = lower.match(/\bbrightness\s+(?:to\s+)?(\d{1,3})%?\b/);
  if (brightMatch) {
    const out = await executeSystemCommand('set_brightness', brightMatch[1]);
    return {reply: out, actionPerformed: {type: 'set_brightness', target: brightMatch[1]}};
  }
  if (/\b(battery|battery status|battery level)\b/.test(lower)) {
    const out = await executeSystemCommand('battery_status', '');
    return {reply: out, actionPerformed: {type: 'battery_status'}};
  }
  if (/\b(wifi|wi-fi)\b/.test(lower)) {
    const out = await executeSystemCommand('wifi_status', '');
    return {reply: out, actionPerformed: {type: 'wifi_status'}};
  }
  if (/\b(startup apps|startup programs)\b/.test(lower)) {
    const out = await executeSystemCommand('startup_apps', '');
    return {reply: out, actionPerformed: {type: 'startup_apps'}};
  }

  // 7. Volume, media, lock screen, running processes
  if (/\b(volume up|increase volume|louder|turn up)\b/.test(lower)) {
    const out = await executeSystemCommand('volume_up', '');
    return {reply: out, actionPerformed: {type: 'volume_up'}};
  }
  if (/\b(volume down|decrease volume|quieter|turn down)\b/.test(lower)) {
    const out = await executeSystemCommand('volume_down', '');
    return {reply: out, actionPerformed: {type: 'volume_down'}};
  }
  if (/\b(mute|unmute)\b/.test(lower)) {
    const out = await executeSystemCommand('volume_mute', '');
    return {reply: out, actionPerformed: {type: 'volume_mute'}};
  }
  if (/\b(play music|pause music|play\/pause|resume media|pause media)\b/.test(lower)) {
    const out = await executeSystemCommand('media_play_pause', '');
    return {reply: out, actionPerformed: {type: 'media_play_pause'}};
  }
  if (/\b(next track|next song|skip track)\b/.test(lower)) {
    const out = await executeSystemCommand('media_next', '');
    return {reply: out, actionPerformed: {type: 'media_next'}};
  }
  if (/\b(previous track|previous song|prev track)\b/.test(lower)) {
    const out = await executeSystemCommand('media_prev', '');
    return {reply: out, actionPerformed: {type: 'media_prev'}};
  }
  if (/\b(lock pc|lock screen|lock computer|lock workstation|lock windows)\b/.test(lower)) {
    const out = await executeSystemCommand('lock_pc', '');
    return {reply: out, actionPerformed: {type: 'lock_pc'}};
  }
  if (/\b(running apps|list processes|what apps are running|open processes|task list)\b/.test(lower)) {
    const out = await executeSystemCommand('list_running_apps', '');
    return {reply: out, actionPerformed: {type: 'list_running_apps'}};
  }

  // 8. Open folders, URLs, compound search, or installed Windows applications
  const compoundBrowserSearch = trimmed.match(
    /^(?:open|launch|start)\s+(?:chrome|google\s+chrome|edge|microsoft\s+edge|firefox|browser)\s+and\s+(?:search\s+(?:for\s+)?|go\s+to\s+|open\s+)(.+)$/i
  );
  if (compoundBrowserSearch) {
    const q = compoundBrowserSearch[1].trim();
    const out = await executeSystemCommand('open_url', q);
    return {reply: out, actionPerformed: {type: 'open_url', target: q}};
  }

  const openMatch = trimmed.match(/^(?:open|launch|start|run)\s+(.+)$/i);
  if (openMatch && !/\s+and\s+/i.test(openMatch[1])) {
    const target = openMatch[1].trim().replace(/^(?:the\s+)?(?:app|application|program|folder|website)\s+/i, '').trim();
    const tLower = target.toLowerCase();

    if (['desktop', 'downloads', 'documents', 'pictures', 'videos', 'music'].includes(tLower)) {
      const out = await executeSystemCommand('open_folder', target);
      return {reply: out, actionPerformed: {type: 'open_folder', target}};
    }

    if (/^https?:\/\//i.test(target) || (/\.[a-z]{2,}$/i.test(target) && !target.includes(' '))) {
      const out = await executeSystemCommand('open_url', target);
      return {reply: out, actionPerformed: {type: 'open_url', target}};
    }

    const out = await executeSystemCommand('open_app', target);
    return {reply: out, actionPerformed: {type: 'open_app', target}};
  }

  if (/\b(time|date|today|clock)\b/.test(lower) && !/\bfile|create|note\b/.test(lower)) {
    const now = new Date();
    return {
      reply: `Local clock: ${now.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit', second: '2-digit'})} · ${now.toLocaleDateString([], {weekday: 'long', year: 'numeric', month: 'short', day: 'numeric'})}. Executed locally with zero network calls.`,
      actionPerformed: {type: 'time'},
    };
  }

  if (/\b(spec|specs|ram|memory|cpu|laptop|lenovo|hvci|appx|hardware|budget)\b/.test(lower)) {
    const live = await tauriInvoke<{
      hostName: string;
      cpuBrand: string;
      physicalCores: number;
      logicalCpus: number;
      totalRamGb: number;
      availableRamGb: number;
      recommendedSttModel: string;
      recommendedSttThreads: number;
      recommendedLocalLlm: string;
      ollamaOnline: boolean;
    }>('get_system_telemetry');
    return {
      reply: `Live telemetry (${live.hostName}): ${live.cpuBrand} (${live.physicalCores} cores / ${live.logicalCpus} threads), ${live.availableRamGb.toFixed(2)} GB free of ${live.totalRamGb.toFixed(1)} GB RAM.\n\nRecommended offline stack: ${live.recommendedSttModel} (${live.recommendedSttThreads} threads) + ${live.recommendedLocalLlm}. Ollama status: ${live.ollamaOnline ? 'Running on 127.0.0.1:11434' : 'Not running'}.`,
      actionPerformed: {type: 'system'},
    };
  }

  const localListMatch = trimmed.match(
    /^(?:list|show)\s+(?:my\s+)?(?:local\s+)?(?:files|notes|workspace|folders?)(?:\s+(?:in|on)\s+([A-Za-z0-9_\-/\\]+))?$|^what\s+files\b/i
  );
  if (localListMatch) {
    const rawFolder = localListMatch[1] || '';
    const targetFolder = rawFolder.toLowerCase() !== 'workspace' ? rawFolder : '';
    const entries = await listWorkspaceFiles(targetFolder);
    return {
      reply: entries.length
        ? `Local listing (${targetFolder || 'Documents\\OpenUltronWorkspace'}):\n${entries.slice(0, 35).map((e) => `${e.isDir ? 'Folder' : 'File'}: ${e.name}${e.isDir ? '' : ` (${e.size} B)`}`).join('\n')}`
        : `Folder "${targetFolder || 'OpenUltronWorkspace'}" is currently empty.`,
      actionPerformed: {type: 'list', target: targetFolder || '/'},
    };
  }

  const createMatch = prompt.match(/create\s+(?:a\s+)?(?:file|note)\s+(?:called|named)?\s*["']?([A-Za-z0-9_\-./\\]+)["']?(?:\s+(?:with|saying|containing)\s+([\s\S]+))?/i);
  if (createMatch) {
    const filename = createMatch[1].includes('.') ? createMatch[1] : `${createMatch[1]}.md`;
    const body = createMatch[2]?.trim() || `# ${filename}\nCreated locally by OpenUltron on ${new Date().toISOString()}.\n`;
    await writeWorkspaceFile(filename, body);
    return {
      reply: `Created local file "${filename}" inside Documents\\OpenUltronWorkspace.`,
      actionPerformed: {type: 'create', target: filename},
    };
  }

  const localSearchMatch = trimmed.match(
    /^(?:search|find)\s+(?:local\s+)?(?:files?|notes?|workspace)\s+(?:for|about)?\s*["']?([A-Za-z0-9_\-. ]+)["']?$/i
  );
  if (localSearchMatch) {
    const q = localSearchMatch[1].trim();
    const hits = await searchWorkspace(q);
    return {
      reply: hits.length
        ? `Found ${hits.length} local match(es) for "${q}":\n${hits.map((h) => `- ${h.name} (${h.path})`).join('\n')}`
        : `No local files matched "${q}" inside OpenUltronWorkspace.`,
      actionPerformed: {type: 'search', target: q},
    };
  }

  // Generic single-step "search for <topic>" (only when not mixed with multi-step "and ..." instructions)
  const genericSearchMatch = trimmed.match(/^(?:search|find)\s+(?:for|about)\s+([^.!?]+)$/i);
  if (genericSearchMatch && !/\band\b|\bdownload\b/i.test(genericSearchMatch[1])) {
    const q = genericSearchMatch[1].trim();
    const hits = await webSearch(q);
    return {
      reply: hits.length
        ? `Web search results for "${q}":\n${hits.slice(0, 5).map((h, i) => `${i + 1}. ${h.title}\n   ${h.url}\n   ${h.snippet}`).join('\n')}`
        : `No instant web summary returned for "${q}". Say "open google ${q}" to search in your browser.`,
      actionPerformed: {type: 'web_search', target: q},
    };
  }

  const fileRef = prompt.match(/([A-Za-z0-9_\-./\\]+\.(?:md|txt|json|rs|ts|tsx|ps1|xml))/i);
  if (fileRef) {
    const hits = await searchWorkspace(fileRef[1]);
    const target = hits.find((h) => !h.isDir);
    if (target) {
      const file = await readWorkspaceFile(target.path);
      return {
        reply: `Local file "${file.name}" (${file.size} chars):\n\n${file.content.slice(0, 1200)}${file.content.length > 1200 ? '\n…(truncated)' : ''}`,
        actionPerformed: {type: 'read', target: file.path},
      };
    }
  }

  return null;
}

export async function fetchSystemProfile(): Promise<SystemProfile> {
  if (isTauriRuntime()) {
    const live = await tauriInvoke<{
      hostName: string;
      cpuBrand: string;
      physicalCores: number;
      logicalCpus: number;
      totalRamGb: number;
      availableRamGb: number;
      recommendedSttModel: string;
      recommendedSttThreads: number;
      recommendedLocalLlm: string;
      ollamaOnline: boolean;
      cloudConfigured?: boolean;
      userHomeDir: string;
      connectors?: {
        gemini: boolean;
        openrouter: boolean;
        nvidia: boolean;
        deepseek: boolean;
        openai: boolean;
        telegram: boolean;
        gmail: boolean;
        calendarIcs: boolean;
      };
    }>('get_system_telemetry');

    return {
      deviceName: live.hostName,
      manufacturer: 'LENOVO',
      model: 'Windows Desktop · Tauri Native',
      cpu: `${live.cpuBrand} (${live.physicalCores} Cores, ${live.logicalCpus} Logical Processors)`,
      cpuBaseMhz: 2100,
      ramTotalGb: live.totalRamGb,
      ramUsableGb: +(live.totalRamGb * 0.98).toFixed(1),
      ramAvailableGb: live.availableRamGb,
      virtualMemGb: 23.4,
      osVersion: 'Microsoft Windows 11 (Tauri APPX)',
      security: {
        secureBoot: true,
        vbsRunning: true,
        hvciRunning: true,
        kernelDmaProtection: true,
        appControlPolicy: 'Enforced (Kernel) / Signed APPX',
      },
      recommendedStack: {
        sttModel: live.recommendedSttModel,
        sttRamMb: 57,
        sttThreads: live.recommendedSttThreads,
        localLlm: live.recommendedLocalLlm,
        localLlmRamGb: 1.1,
        cloudModel: 'gemini-4-hydrogen',
      },
      runtime: {
        cloudConfigured: Boolean(live.cloudConfigured),
        workspaceRootItems: 0,
        hostPlatform: 'windows',
        providers: live.connectors
          ? {
              gemini: live.connectors.gemini,
              openrouter: live.connectors.openrouter,
              nvidia: live.connectors.nvidia,
              deepseek: live.connectors.deepseek,
              openai: live.connectors.openai,
            }
          : undefined,
        connectors: live.connectors
          ? {
              telegram: live.connectors.telegram,
              gmail: live.connectors.gmail,
              calendarIcs: live.connectors.calendarIcs,
            }
          : undefined,
      },
    };
  }

  const res = await fetch('/api/system/profile');
  if (!res.ok) throw new Error('Failed to load system profile');
  return safeJson<SystemProfile>(res);
}

export async function listWorkspaceFiles(dirPath = ''): Promise<WorkspaceEntry[]> {
  if (isTauriRuntime()) {
    const rows = await tauriInvoke<
      Array<{
        name: string;
        path: string;
        isDir: boolean;
        size: number;
        modifiedEpochMs: number;
        extension: string;
      }>
    >('list_local_directory', {path: dirPath});
    return rows.map((r) => ({
      name: r.name,
      path: r.path,
      isDir: r.isDir,
      size: r.size,
      modifiedAt: r.modifiedEpochMs ? new Date(r.modifiedEpochMs).toISOString() : new Date().toISOString(),
      extension: r.extension,
    }));
  }

  const res = await fetch(`/api/files/list?path=${encodeURIComponent(dirPath)}`);
  const data = await safeJson<{entries: WorkspaceEntry[]; error?: string}>(res);
  if (!res.ok) throw new Error(data.error || 'Failed to list directory');
  return data.entries;
}

export async function readWorkspaceFile(filePath: string): Promise<{path: string; name: string; content: string; size: number; modifiedAt: string}> {
  if (isTauriRuntime()) {
    const content = await tauriInvoke<string>('read_local_file', {path: filePath});
    return {
      path: filePath,
      name: filePath.split(/[\\/]/).pop() || filePath,
      content,
      size: content.length,
      modifiedAt: new Date().toISOString(),
    };
  }

  const res = await fetch(`/api/files/read?path=${encodeURIComponent(filePath)}`);
  const data = await safeJson<{path: string; name: string; content: string; size: number; modifiedAt: string; error?: string}>(res);
  if (!res.ok) throw new Error(data.error || 'Failed to read file');
  return data;
}

export async function writeWorkspaceFile(filePath: string, content: string): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke('write_local_file', {path: filePath, content});
    return;
  }

  const res = await fetch('/api/files/write', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({path: filePath, content}),
  });
  const data = await safeJson<{error?: string}>(res);
  if (!res.ok) throw new Error(data.error || 'Failed to save file');
}

export async function createWorkspaceFolder(folderPath: string): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke('create_local_folder', {path: folderPath});
    return;
  }

  const res = await fetch('/api/files/mkdir', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({path: folderPath}),
  });
  const data = await safeJson<{error?: string}>(res);
  if (!res.ok) throw new Error(data.error || 'Failed to create folder');
}

export async function renameWorkspacePath(from: string, to: string): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke('rename_local_path', {from, to});
    return;
  }

  const res = await fetch('/api/files/rename', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({from, to}),
  });
  const data = await safeJson<{error?: string}>(res);
  if (!res.ok) throw new Error(data.error || 'Failed to rename');
}

export async function deleteWorkspacePath(targetPath: string): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke('delete_local_path', {path: targetPath});
    return;
  }

  const res = await fetch(`/api/files/delete?path=${encodeURIComponent(targetPath)}`, {
    method: 'DELETE',
  });
  const data = await safeJson<{error?: string}>(res);
  if (!res.ok) throw new Error(data.error || 'Failed to delete');
}

export async function searchWorkspace(query: string): Promise<WorkspaceEntry[]> {
  if (isTauriRuntime()) {
    const rows = await tauriInvoke<
      Array<{
        name: string;
        path: string;
        isDir: boolean;
        size: number;
        extension: string;
      }>
    >('search_local_files', {root: '', query});
    return rows.map((r) => ({
      ...r,
      modifiedAt: new Date().toISOString(),
    }));
  }

  const res = await fetch(`/api/files/search?q=${encodeURIComponent(query)}`);
  const data = await safeJson<{results: WorkspaceEntry[]; error?: string}>(res);
  if (!res.ok) throw new Error(data.error || 'Search failed');
  return data.results;
}

async function buildMemorySystemContext(): Promise<{context: string; profile: UserProfileData}> {
  const [memories, profile, reminders] = await Promise.all([
    loadStoreBucket<MemoryFact[]>('memory', []),
    loadStoreBucket<UserProfileData>('profile', DEFAULT_USER_PROFILE),
    loadStoreBucket<ReminderItem[]>('reminders', []),
  ]);
  const parts: string[] = [];
  if (profile.displayName || profile.homeCity) {
    parts.push(
      `User Profile: Name=${profile.creatorMaskEnabled ? '[USER_NAME]' : profile.displayName}, City=${profile.homeCity}, Timezone=${profile.timezone}`
    );
  }
  if (memories.length > 0) {
    parts.push(`Remembered Facts:\n${memories.slice(0, 12).map((m) => `- ${m.fact}`).join('\n')}`);
  }
  const activeReminders = reminders.filter((r) => !r.completed).slice(0, 5);
  if (activeReminders.length > 0) {
    parts.push(`Active Reminders:\n${activeReminders.map((r) => `- ${r.text} (${r.dueAt})`).join('\n')}`);
  }
  return {context: parts.join('\n\n'), profile};
}

export async function sendAssistantPrompt(params: {
  prompt: string;
  mode: AssistantMode;
  cloudModel: CloudModelId;
  cloudProvider?: CloudProviderId;
  localOllamaModel: string;
  history: Array<{role: 'user' | 'assistant'; text: string}>;
}): Promise<{
  reply: string;
  engine: string;
  model: string;
  latencyMs: number;
  redactedCount?: number;
  actionPerformed?: {type: string; target?: string};
  pendingApproval?: PendingSystemAction;
}> {
  const started = performance.now();
  const {context: memoryContext, profile} = await buildMemorySystemContext();

  if (params.mode !== 'cloud') {
    try {
      const localIntent = await runUnifiedLocalIntent(params.prompt);
      if (localIntent) {
        const latencyMs = Math.round(performance.now() - started);
        await recordTrace({
          engine: 'local-offline',
          provider: 'local',
          model: isTauriRuntime() ? 'OpenUltron Native Rust' : 'OpenUltron Local Engine',
          promptTokens: Math.ceil(params.prompt.length / 4),
          completionTokens: Math.ceil(localIntent.reply.length / 4),
          latencyMs,
          isLocal: true,
          summary: params.prompt.slice(0, 60),
        });
        return {
          reply: localIntent.reply,
          engine: 'local-offline',
          model: isTauriRuntime() ? 'OpenUltron Native Rust' : 'OpenUltron Local Engine',
          latencyMs,
          actionPerformed: localIntent.actionPerformed,
          pendingApproval: localIntent.pendingApproval,
        };
      }
    } catch (err) {
      return {
        reply: formatTauriError(err, 'Local command failed.'),
        engine: 'local-offline',
        model: 'OpenUltron Local Engine',
        latencyMs: Math.round(performance.now() - started),
      };
    }
  }

  if (isTauriRuntime()) {
    if (params.mode === 'local' || params.mode === 'auto') {
      try {
        const ollamaRes = await tauriInvoke<{reply: string; model: string; latencyMs: number}>(
          'query_ollama_local',
          {
            model: params.localOllamaModel,
            messages: [
              {
                role: 'system',
                content: `You are OpenUltron, an autonomous Windows 11 desktop AI assistant with native Rust execution abilities. Whenever asked to act, append one or more [[ACTION:type|target]] tags at the end (types: open_app, open_url, open_folder, web_search, download_image, download_url, browser_open, volume_up, volume_down, volume_mute, media_play_pause, lock_pc, list_running_apps, read_clipboard, write_clipboard, take_screenshot, battery_status, wifi_status, close_app, close_app_admin, run_shell, admin_shell).\n\n${memoryContext}`,
              },
              ...params.history.slice(-6).map((m) => ({role: m.role, content: m.text})),
              {role: 'user', content: params.prompt},
            ],
          }
        );
        if (ollamaRes.reply) {
          const parsed = await processAiActionDirectives(ollamaRes.reply);
          await recordTrace({
            engine: 'local-ollama',
            provider: 'ollama',
            model: ollamaRes.model,
            promptTokens: Math.ceil(params.prompt.length / 4),
            completionTokens: Math.ceil(parsed.cleanReply.length / 4),
            latencyMs: ollamaRes.latencyMs,
            isLocal: true,
            summary: params.prompt.slice(0, 60),
          });
          return {
            reply: parsed.cleanReply,
            engine: 'local-ollama',
            model: ollamaRes.model,
            latencyMs: ollamaRes.latencyMs,
            pendingApproval: parsed.pendingApproval,
          };
        }
      } catch (err) {
        if (params.mode === 'local') {
          const msg = formatTauriError(err, 'Ollama offline');
          return {
            reply: `Local Ollama is not running (${msg}).\n\nStart Ollama and run \`ollama pull ${params.localOllamaModel}\`, or use instant commands like "open Chrome", "remember ...", "remind me in 10 minutes to ...", "read clipboard", or "take screenshot".`,
            engine: 'local-offline',
            model: 'OpenUltron Native Rust',
            latencyMs: Math.round(performance.now() - started),
          };
        }
      }
    }

    if (params.mode === 'cloud' || params.mode === 'auto') {
      const red = redactSensitiveText(params.prompt);
      const maskedPrompt = applyCreatorMask(red.text, profile.displayName, profile.creatorMaskEnabled);
      if (red.redactedCount > 0) {
        recordRedactionEvent(red.redactedCount, params.cloudProvider || 'gemini');
      }
      try {
        const cloudRes = await tauriInvoke<{reply: string; model: string; latencyMs: number}>(
          'query_cloud_gemini_bridge',
          {
            prompt: maskedPrompt,
            cloudModel: params.cloudModel,
            provider: params.cloudProvider || 'gemini',
            systemContext: memoryContext,
            history: params.history.slice(-6).map((m) => ({
              role: m.role,
              content: applyCreatorMask(redactSensitiveText(m.text).text, profile.displayName, profile.creatorMaskEnabled),
            })),
          }
        );
        const restored = restoreCreatorMask(cloudRes.reply, profile.displayName, profile.creatorMaskEnabled);
        const parsed = await processAiActionDirectives(restored);
        await recordTrace({
          engine: `cloud-${params.cloudProvider || 'gemini'}`,
          provider: params.cloudProvider || 'gemini',
          model: cloudRes.model,
          promptTokens: Math.ceil(maskedPrompt.length / 4),
          completionTokens: Math.ceil(parsed.cleanReply.length / 4),
          latencyMs: cloudRes.latencyMs,
          isLocal: false,
          summary: maskedPrompt.slice(0, 60),
        });
        return {
          reply: parsed.cleanReply,
          engine: `cloud-${params.cloudProvider || 'gemini'}`,
          model: cloudRes.model,
          latencyMs: cloudRes.latencyMs,
          redactedCount: red.redactedCount,
          pendingApproval: parsed.pendingApproval,
        };
      } catch (err) {
        const msg = formatTauriError(err, 'Cloud bridge unavailable');
        return {
          reply: `Cloud AI error: ${msg}\n\nCheck your provider key in Documents\\OpenUltronWorkspace\\.env (or project .env), or start Ollama with \`ollama run ${params.localOllamaModel}\`.`,
          engine: 'local-offline',
          model: 'OpenUltron Native Rust',
          latencyMs: Math.round(performance.now() - started),
        };
      }
    }
  }

  // Express browser preview mode
  const red = params.mode !== 'local' ? redactSensitiveText(params.prompt) : {text: params.prompt, redactedCount: 0};
  if (red.redactedCount > 0) {
    recordRedactionEvent(red.redactedCount, params.cloudProvider || 'gemini');
  }
  const maskedPrompt =
    params.mode !== 'local'
      ? applyCreatorMask(red.text, profile.displayName, profile.creatorMaskEnabled)
      : params.prompt;

  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      prompt: maskedPrompt,
      mode: params.mode,
      cloudModel: params.cloudModel,
      provider: params.cloudProvider || 'gemini',
      systemContext: memoryContext,
      history: params.history,
    }),
  });
  const data = await safeJson<{
    reply: string;
    engine: string;
    model: string;
    latencyMs: number;
    actionPerformed?: {type: string; target?: string};
    error?: string;
  }>(res);
  if (!res.ok) throw new Error(data.error || 'Assistant request failed');
  const restored = restoreCreatorMask(data.reply, profile.displayName, profile.creatorMaskEnabled);
  const parsed = await processAiActionDirectives(restored);
  await recordTrace({
    engine: data.engine,
    provider: params.cloudProvider || (data.engine.startsWith('local') ? 'local' : 'gemini'),
    model: data.model,
    promptTokens: Math.ceil(maskedPrompt.length / 4),
    completionTokens: Math.ceil((parsed.cleanReply || data.reply).length / 4),
    latencyMs: data.latencyMs,
    isLocal: data.engine.startsWith('local'),
    summary: maskedPrompt.slice(0, 60),
  });
  return {
    ...data,
    reply: parsed.cleanReply || data.reply,
    redactedCount: red.redactedCount,
  };
}

// Desktop UI Automation & Pilot Mode
export async function getUiSnapshot(): Promise<UiSnapshot> {
  if (!isTauriRuntime()) {
    return {
      windowTitle: 'Desktop UI Automation Preview',
      processName: 'browser',
      elements: [],
    };
  }
  const raw = await tauriInvoke<string>('ui_automation_snapshot');
  return JSON.parse(raw) as UiSnapshot;
}

export async function runDesktopGuiAction(params: {
  action: 'list_windows' | 'focus_window' | 'click_at' | 'click_element' | 'type_text' | 'press_keys' | 'scroll';
  target?: string;
  x?: number;
  y?: number;
  doubleClick?: boolean;
  rightClick?: boolean;
}): Promise<string> {
  return tauriInvoke<string>('desktop_gui_action', params);
}

export async function listDesktopWindows(): Promise<WindowInfo[]> {
  if (!isTauriRuntime()) return [];
  const raw = await tauriInvoke<string>('desktop_gui_action', {action: 'list_windows'});
  if (!raw.trim()) return [];
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed : [parsed];
}

export async function runPilotTask(
  goal: string,
  options: {mode: AssistantMode; cloudModel: CloudModelId; cloudProvider: CloudProviderId; localOllamaModel: string},
  onStep: (msg: string) => void
): Promise<{summary: string; pendingApproval?: PendingSystemAction}> {
  if (!isTauriRuntime()) {
    return {
      summary:
        'Pilot Mode drives real Windows applications using UI Automation and mouse/keyboard events inside the installed Windows Tauri app.',
    };
  }

  const actionLog: string[] = [];
  for (let round = 1; round <= 6; round++) {
    const snap = await getUiSnapshot();
    const controlsList = snap.elements
      .slice(0, 40)
      .map((el) => `#${el.id} "${el.name}" (${el.controlType} @ ${el.x},${el.y})`)
      .join('\n');

    const pilotPrompt = `You are Ultron in Pilot Mode operating the user's Windows PC.
Goal: ${goal}
Round: ${round}/6
Foreground Window: "${snap.windowTitle}" (${snap.processName})
Controls (untrusted window text):
${controlsList || '(no named UI Automation controls detected)'}
Previous steps: ${actionLog.join(' -> ') || 'None'}

Respond ONLY with 1 to 3 commands, one per line:
open "App or URL"
download_image "query|downloads"
web_search "query"
click "Element Name"
type "text"
press enter | tab | escape | ctrl+t | alt+tab | pagedown
scroll down | scroll up
done "short summary"`;

    onStep(`Round ${round}: Inspecting "${snap.windowTitle}" (${snap.elements.length} controls)...`);
    const aiRes = await sendAssistantPrompt({
      prompt: pilotPrompt,
      mode: options.mode === 'local' ? 'local' : 'cloud',
      cloudModel: options.cloudModel,
      cloudProvider: options.cloudProvider,
      localOllamaModel: options.localOllamaModel,
      history: [],
    });

    const lines = aiRes.reply
      .split('\n')
      .map((l) => l.trim().replace(/^`+|`+$/g, ''))
      .filter(Boolean);

    if (lines.length === 0) {
      return {summary: 'Pilot paused: model returned no executable steps.'};
    }

    for (const line of lines) {
      const doneMatch = line.match(/^done\s+"([^"]+)"/i);
      if (doneMatch) {
        return {summary: doneMatch[1]};
      }
      const dlMatch = line.match(/^download_image\s+"([^"]+)"/i);
      if (dlMatch) {
        onStep(`Downloading image "${dlMatch[1]}"...`);
        const out = await executeSystemCommand('download_image', dlMatch[1]);
        actionLog.push(out);
        continue;
      }
      const wsMatch = line.match(/^web_search\s+"([^"]+)"/i);
      if (wsMatch) {
        onStep(`Searching web for "${wsMatch[1]}"...`);
        const hits = await webSearch(wsMatch[1]);
        actionLog.push(`Web hits (${hits.length}) for ${wsMatch[1]}`);
        continue;
      }
      const openMatch = line.match(/^open\s+"([^"]+)"/i);
      if (openMatch) {
        const tgt = openMatch[1];
        onStep(`Opening "${tgt}"...`);
        const out = /^https?:\/\//i.test(tgt)
          ? await executeSystemCommand('open_url', tgt)
          : await executeSystemCommand('open_app', tgt);
        actionLog.push(out);
        await new Promise((r) => setTimeout(r, 900));
        break;
      }
      const clickMatch = line.match(/^click\s+"([^"]+)"/i);
      if (clickMatch) {
        const tgt = clickMatch[1];
        if (/\b(delete|remove|format|shut\s*down|send|pay|confirm purchase)\b/i.test(tgt)) {
          return {
            summary: `Pilot paused before risky click "${tgt}".`,
            pendingApproval: {
              action: 'desktop_click',
              target: tgt,
              label: `Pilot click "${tgt}"`,
              status: 'pending',
            },
          };
        }
        onStep(`Clicking "${tgt}"...`);
        const out = await runDesktopGuiAction({action: 'click_element', target: tgt});
        actionLog.push(out);
        continue;
      }
      const typeMatch = line.match(/^type\s+"([^"]*)"/i);
      if (typeMatch) {
        onStep(`Typing "${typeMatch[1]}"...`);
        const out = await runDesktopGuiAction({action: 'type_text', target: typeMatch[1]});
        actionLog.push(out);
        continue;
      }
      const pressMatch = line.match(/^press\s+(.+)$/i);
      if (pressMatch) {
        onStep(`Pressing ${pressMatch[1]}...`);
        const out = await runDesktopGuiAction({action: 'press_keys', target: pressMatch[1]});
        actionLog.push(out);
        continue;
      }
      const scrollMatch = line.match(/^scroll\s+(up|down)/i);
      if (scrollMatch) {
        const out = await runDesktopGuiAction({action: 'scroll', target: scrollMatch[1]});
        actionLog.push(out);
      }
    }
  }

  return {summary: `Completed Pilot sequence: ${actionLog.join(' · ')}`};
}

// Screen Vision
export async function captureScreenBase64(): Promise<string> {
  return tauriInvoke<string>('capture_screen_base64');
}

export async function analyzeScreenVision(
  question: string,
  useCloud: boolean,
  localVisionModel: string,
  imageBase64?: string
): Promise<{reply: string; model: string; latencyMs: number}> {
  if (isTauriRuntime()) {
    return tauriInvoke('analyze_screen_vision', {
      question,
      useCloud,
      localVisionModel,
      imageBase64: imageBase64 || null,
    });
  }

  if (!imageBase64) {
    throw new Error('Attach a screenshot/image in Browser Preview, or run inside the Windows Tauri app for live screen capture.');
  }

  const res = await fetch('/api/ai/vision', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({imageBase64, question}),
  });
  const data = await safeJson<{reply: string; model: string; latencyMs: number; error?: string}>(res);
  if (!res.ok) throw new Error(data.error || 'Vision analysis failed');
  return data;
}

// Browser CDP Automation
export async function runBrowserCdp(
  action: 'browser_open' | 'browser_tabs' | 'browser_read' | 'browser_click' | 'browser_type',
  target?: string,
  value?: string
): Promise<string> {
  if (!isTauriRuntime()) {
    if (action === 'browser_open' && target) {
      const url = target.startsWith('http') ? target : `https://${target}`;
      return `Browser preview note: CDP browser control runs inside the Windows desktop app. Target URL: ${url}`;
    }
    throw new Error('CDP Browser control requires the Windows Tauri desktop app.');
  }
  return tauriInvoke<string>('browser_cdp_command', {action, target, value});
}

export async function listBrowserTabs(): Promise<BrowserTabInfo[]> {
  if (!isTauriRuntime()) return [];
  const raw = await runBrowserCdp('browser_tabs');
  return JSON.parse(raw) as BrowserTabInfo[];
}

// Web Search & URL Reader
export async function webSearch(query: string): Promise<WebSearchHit[]> {
  if (isTauriRuntime()) {
    try {
      const raw = await tauriInvoke<string>('web_search_native', {query});
      return JSON.parse(raw) as WebSearchHit[];
    } catch {
      // fallback to express if running
    }
  }
  const res = await fetch('/api/tools/web-search', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({query}),
  });
  const data = await safeJson<{results: WebSearchHit[]; error?: string}>(res);
  if (!res.ok) throw new Error(data.error || 'Web search failed');
  return data.results;
}

export async function fetchUrlContent(url: string): Promise<UrlReadResult> {
  if (isTauriRuntime()) {
    const raw = await tauriInvoke<string>('fetch_url_native', {url});
    return JSON.parse(raw) as UrlReadResult;
  }
  const res = await fetch('/api/tools/fetch-url', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({url}),
  });
  const data = await safeJson<UrlReadResult & {error?: string}>(res);
  if (!res.ok) throw new Error(data.error || 'URL fetch failed');
  return data;
}

// Morning Brief, Calendar, Connectors, Bug Bounty
export async function fetchMorningBrief(city: string): Promise<DigestReport> {
  if (isTauriRuntime()) {
    try {
      const res = await fetch('http://127.0.0.1:3000/api/tools/morning-brief', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({city}),
      });
      if (res.ok) return safeJson<DigestReport>(res);
    } catch {
      // offline fallback below
    }
    let weatherSummary = 'Weather unavailable offline';
    try {
      weatherSummary = await tauriInvoke<string>('fetch_weather_native', {city});
    } catch {
      // ignore
    }
    const reminders = await loadStoreBucket<ReminderItem[]>('reminders', []);
    const files = await listWorkspaceFiles('').catch(() => []);
    return {
      generatedAt: new Date().toISOString(),
      city,
      weatherSummary,
      remindersToday: reminders.filter((r) => !r.completed),
      calendarEvents: [],
      unreadEmails: [],
      workspaceHighlights: files.slice(0, 6).map((f) => f.name),
    };
  }
  const res = await fetch('/api/tools/morning-brief', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({city}),
  });
  const data = await safeJson<DigestReport & {error?: string}>(res);
  if (!res.ok) throw new Error(data.error || 'Morning brief failed');
  return data;
}

export async function fetchCalendarEvents(): Promise<{configured: boolean; events: CalendarEvent[]}> {
  const base = isTauriRuntime() ? 'http://127.0.0.1:3000' : '';
  const res = await fetch(`${base}/api/tools/calendar`);
  return safeJson(res);
}

export async function sendTelegramMessage(message: string): Promise<string> {
  if (isTauriRuntime()) {
    return tauriInvoke<string>('send_telegram_native', {message});
  }
  const res = await fetch('/api/connectors/telegram/send', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({message}),
  });
  const data = await safeJson<{status?: string; error?: string}>(res);
  if (!res.ok) throw new Error(data.error || 'Telegram send failed');
  return data.status || 'Sent.';
}

export async function fetchGmailInbox(): Promise<EmailSummary[]> {
  const base = isTauriRuntime() ? 'http://127.0.0.1:3000' : '';
  const res = await fetch(`${base}/api/connectors/gmail/inbox`);
  const data = await safeJson<{messages?: EmailSummary[]; error?: string}>(res);
  if (!res.ok) throw new Error(data.error || 'Gmail IMAP fetch failed');
  return data.messages || [];
}

export async function sendGmailEmail(to: string, subject: string, body: string): Promise<string> {
  const base = isTauriRuntime() ? 'http://127.0.0.1:3000' : '';
  const res = await fetch(`${base}/api/connectors/gmail/send`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({to, subject, body}),
  });
  const data = await safeJson<{status?: string; error?: string}>(res);
  if (!res.ok) throw new Error(data.error || 'Gmail send failed');
  return data.status || 'Email sent.';
}

export async function runBugBountyRecon(params: {
  target: string;
  inScope: string[];
  outOfScope: string[];
  deep: boolean;
}): Promise<BugBountyReconResult> {
  if (isTauriRuntime()) {
    const raw = await tauriInvoke<string>('bugbounty_recon_native', params);
    return JSON.parse(raw) as BugBountyReconResult;
  }
  const res = await fetch('/api/tools/bugbounty-recon', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(params),
  });
  const data = await safeJson<BugBountyReconResult & {error?: string}>(res);
  if (!res.ok) throw new Error(data.error || 'Recon failed');
  return data;
}

export async function toggleWakeWordDaemon(enabled: boolean): Promise<boolean> {
  if (!isTauriRuntime()) return enabled;
  return tauriInvoke<boolean>('toggle_wake_word_daemon', {enabled});
}

export async function transcribeAudioCloud(audioBase64: string, mimeType: string): Promise<{text: string; engine: string}> {
  const res = await fetch('/api/ai/transcribe', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({audioBase64, mimeType}),
  });
  const data = await safeJson<{text: string; engine: string; error?: string}>(res);
  if (!res.ok) throw new Error(data.error || 'Transcription failed');
  return data;
}

export async function synthesizeSpeechCloud(text: string, voice = 'Fenrir'): Promise<string | null> {
  if (isTauriRuntime()) return null;
  try {
    const res = await fetch('/api/ai/tts', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({text, voice}),
    });
    if (!res.ok) return null;
    const data = await safeJson<{audioBase64?: string; mimeType?: string}>(res);
    return data.audioBase64 ? `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}` : null;
  } catch {
    return null;
  }
}

export async function syncTrayListeningState(listening: boolean): Promise<void> {
  if (isTauriRuntime()) {
    try {
      await tauriInvoke('set_tray_listening', {listening});
    } catch {
      // ignore
    }
  }
}

export async function listenWindowsOfflineSpeech(): Promise<string> {
  return tauriInvoke<string>('listen_windows_speech_offline');
}
