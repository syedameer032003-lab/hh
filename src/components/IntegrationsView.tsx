import {useEffect, useMemo, useState} from 'react';
import {
  Activity,
  Calendar,
  Cpu,
  Mail,
  MessageSquare,
  Play,
  RefreshCw,
  Send,
  Zap,
} from 'lucide-react';
import {
  computeEnergySavings,
  DEFAULT_SKILL_PACKS,
  fetchCalendarEvents,
  fetchGmailInbox,
  loadStoreBucket,
  saveStoreBucket,
  sendGmailEmail,
  sendTelegramMessage,
} from '../lib/bridge';
import {
  CalendarEvent,
  CloudModelId,
  CloudProviderId,
  EmailSummary,
  SkillPack,
  SystemProfile,
  TraceEntry,
} from '../types';

interface IntegrationsViewProps {
  profile: SystemProfile | null;
  cloudProvider: CloudProviderId;
  setCloudProvider: (p: CloudProviderId) => void;
  cloudModel: CloudModelId;
  setCloudModel: (m: CloudModelId) => void;
  onRunSkillPrompt: (prompt: string) => void;
}

const PROVIDER_OPTIONS: Array<{
  id: CloudProviderId;
  label: string;
  envVar: string;
  defaultModel: CloudModelId;
  note: string;
}> = [
  {
    id: 'gemini',
    label: 'Google Gemini',
    envVar: 'GEMINI_API_KEY',
    defaultModel: 'gemini-4-hydrogen',
    note: 'Default multimodal Interactions & Flash reasoning.',
  },
  {
    id: 'nvidia',
    label: 'NVIDIA NIM',
    envVar: 'NVIDIA_API_KEY',
    defaultModel: 'nvidia/qwen/qwen3.5-35b-a3b',
    note: 'Fast Pilot-mode and tool-calling NIM routing.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    envVar: 'OPENROUTER_API_KEY',
    defaultModel: 'openrouter/auto',
    note: 'Unified multi-model failover across open & frontier models.',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    envVar: 'DEEPSEEK_API_KEY',
    defaultModel: 'deepseek-chat',
    note: 'Low-cost coding and reasoning endpoint.',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    envVar: 'OPENAI_API_KEY',
    defaultModel: 'gpt-4.1-mini',
    note: 'Optional OpenAI chat completions fallback.',
  },
];

export function IntegrationsView({
  profile,
  cloudProvider,
  setCloudProvider,
  cloudModel,
  setCloudModel,
  onRunSkillPrompt,
}: IntegrationsViewProps) {
  const [skills, setSkills] = useState<SkillPack[]>(DEFAULT_SKILL_PACKS);
  const [traces, setTraces] = useState<TraceEntry[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [emails, setEmails] = useState<EmailSummary[]>([]);
  const [connectorMsg, setConnectorMsg] = useState<string | null>(null);
  const [telegramDraft, setTelegramDraft] = useState('');
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [emailConfirmOpen, setEmailConfirmOpen] = useState(false);

  const reloadTelemetry = () => {
    loadStoreBucket<TraceEntry[]>('traces', []).then(setTraces);
  };

  useEffect(() => {
    loadStoreBucket<SkillPack[]>('skills', DEFAULT_SKILL_PACKS).then((loaded) => {
      if (loaded.length > 0) setSkills(loaded);
    });
    reloadTelemetry();
  }, []);

  const savings = useMemo(() => computeEnergySavings(traces), [traces]);

  const handleToggleSkill = async (id: string) => {
    const next = skills.map((s) => (s.id === id ? {...s, enabled: !s.enabled} : s));
    setSkills(next);
    await saveStoreBucket('skills', next);
  };

  const handleLoadCalendar = async () => {
    setConnectorMsg(null);
    try {
      const res = await fetchCalendarEvents();
      setCalendarEvents(res.events || []);
      if (!res.configured) {
        setConnectorMsg('Set CALENDAR_ICS_URL in .env or Documents\\OpenUltronWorkspace\\.env to load agenda events.');
      }
    } catch (err) {
      setConnectorMsg(err instanceof Error ? err.message : 'Calendar load failed');
    }
  };

  const handleLoadGmail = async () => {
    setConnectorMsg(null);
    try {
      const list = await fetchGmailInbox();
      setEmails(list);
    } catch (err) {
      setConnectorMsg(err instanceof Error ? err.message : 'Gmail load failed');
    }
  };

  const handleSendTelegram = async () => {
    if (!telegramDraft.trim()) return;
    setConnectorMsg(null);
    try {
      const status = await sendTelegramMessage(telegramDraft);
      setTelegramDraft('');
      setConnectorMsg(status);
    } catch (err) {
      setConnectorMsg(err instanceof Error ? err.message : 'Telegram send failed');
    }
  };

  const handleConfirmEmailSend = async () => {
    setEmailConfirmOpen(false);
    setConnectorMsg(null);
    try {
      const status = await sendGmailEmail(emailTo, emailSubject, emailBody);
      setEmailTo('');
      setEmailSubject('');
      setEmailBody('');
      setConnectorMsg(status);
    } catch (err) {
      setConnectorMsg(err instanceof Error ? err.message : 'Email send failed');
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Multi-Provider Cloud Failover */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Multi-Provider Cloud Router
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Google Gemini (plus optional offline Ollama) handles everything on its own. Other providers below are completely optional if you ever add their keys to .env.
            </p>
          </div>
          <span className="text-xs font-mono text-[var(--text-secondary)]">
            Active: {cloudProvider} · {cloudModel}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {PROVIDER_OPTIONS.map((p) => {
            const configured = Boolean(profile?.runtime.providers?.[p.id]);
            const selected = cloudProvider === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setCloudProvider(p.id);
                  setCloudModel(p.defaultModel);
                }}
                className={`text-left p-3.5 rounded-lg border transition-colors ${
                  selected
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-surface-alt)]'
                }`}
              >
                <div className="text-xs font-semibold text-[var(--text-primary)]">{p.label}</div>
                <div className="text-[11px] font-mono text-[var(--text-muted)] mt-1">
                  {configured ? 'Ready (.env)' : `Optional (${p.envVar})`}
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] mt-1.5 leading-snug">{p.note}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* External Connectors: Calendar, Gmail, Telegram */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Calendar, Gmail &amp; Telegram Connectors
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Backed by CALENDAR_ICS_URL, GMAIL_USER / GMAIL_APP_PASSWORD, and TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID in .env.
            </p>
          </div>
          {connectorMsg && (
            <div className="text-xs text-[var(--text-secondary)]">{connectorMsg}</div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Calendar ICS */}
          <div className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                <Calendar className="w-3.5 h-3.5" style={{color: 'var(--accent-primary)'}} />
                Google Calendar (.ics)
              </div>
              <button
                type="button"
                onClick={handleLoadCalendar}
                className="text-[11px] px-2.5 py-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              >
                Sync Agenda
              </button>
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Status: {profile?.runtime.connectors?.calendarIcs ? 'Configured in .env' : 'Not set in .env'}
            </div>
            {calendarEvents.length > 0 && (
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {calendarEvents.slice(0, 5).map((ev, i) => (
                  <div key={i} className="p-2 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px]">
                    <div className="font-medium text-[var(--text-primary)] truncate">{ev.summary}</div>
                    <div className="font-mono text-[var(--text-muted)]">{ev.start}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Gmail IMAP / SMTP */}
          <div className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                <Mail className="w-3.5 h-3.5" style={{color: 'var(--accent-primary)'}} />
                Gmail IMAP / SMTP
              </div>
              <button
                type="button"
                onClick={handleLoadGmail}
                className="text-[11px] px-2.5 py-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              >
                Fetch Inbox
              </button>
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Status: {profile?.runtime.connectors?.gmail ? 'Configured in .env' : 'Not set in .env'}
            </div>
            <div className="space-y-1.5">
              <input
                type="email"
                value={emailTo}
                onChange={(e) => setEmailTo(e.target.value)}
                placeholder="Recipient email"
                className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              />
              <input
                type="text"
                value={emailSubject}
                onChange={(e) => setEmailSubject(e.target.value)}
                placeholder="Subject"
                className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              />
              <textarea
                rows={2}
                value={emailBody}
                onChange={(e) => setEmailBody(e.target.value)}
                placeholder="Message body..."
                className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              />
              {!emailConfirmOpen ? (
                <button
                  type="button"
                  disabled={!emailTo.trim() || !emailSubject.trim()}
                  onClick={() => setEmailConfirmOpen(true)}
                  className="w-full py-1.5 text-xs font-medium rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] disabled:opacity-40"
                >
                  Review &amp; Send Email
                </button>
              ) : (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleConfirmEmailSend}
                    className="flex-1 py-1.5 text-xs font-semibold rounded text-white"
                    style={{backgroundColor: 'var(--accent-primary)'}}
                  >
                    Approve Send
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmailConfirmOpen(false)}
                    className="px-3 py-1.5 text-xs rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
            {emails.length > 0 && (
              <div className="space-y-1 max-h-28 overflow-y-auto pt-1">
                {emails.slice(0, 4).map((m) => (
                  <div key={m.uid} className="text-[11px] truncate text-[var(--text-secondary)]">
                    {m.subject} · {m.from}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Telegram Bot Bridge */}
          <div className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
              <MessageSquare className="w-3.5 h-3.5" style={{color: 'var(--accent-primary)'}} />
              Telegram Bot Bridge
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Status: {profile?.runtime.connectors?.telegram ? 'Configured in .env' : 'Not set in .env'}
            </div>
            <textarea
              rows={3}
              value={telegramDraft}
              onChange={(e) => setTelegramDraft(e.target.value)}
              placeholder="Send a note or reminder notification to your paired Telegram chat..."
              className="w-full px-2.5 py-2 text-xs rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
            />
            <button
              type="button"
              onClick={handleSendTelegram}
              disabled={!telegramDraft.trim()}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-lg text-white disabled:opacity-40"
              style={{backgroundColor: 'var(--accent-primary)'}}
            >
              <Send className="w-3.5 h-3.5" />
              Send via Telegram
            </button>
          </div>
        </div>
      </section>

      {/* Agent Packs / Skills Registry */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Cpu className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Skills &amp; Agent Workflow Packs
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {skills.map((skill) => (
            <div
              key={skill.id}
              className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">{skill.name}</span>
                  <input
                    type="checkbox"
                    checked={skill.enabled}
                    onChange={() => handleToggleSkill(skill.id)}
                    className="accent-[var(--accent-primary)]"
                  />
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{skill.category}</div>
                <p className="text-[11px] text-[var(--text-secondary)] mt-1.5 leading-relaxed">
                  {skill.description}
                </p>
              </div>
              <button
                type="button"
                disabled={!skill.enabled}
                onClick={() => onRunSkillPrompt(skill.promptTemplate)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] disabled:opacity-40"
              >
                <Play className="w-3 h-3" />
                Run in Assistant HUD
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Energy / Cost Savings & Execution Trace Log */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Energy, Cost Savings &amp; Execution Trace Log
            </h2>
          </div>
          <button
            type="button"
            onClick={reloadTelemetry}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            <div className="text-[11px] text-[var(--text-muted)]">Local vs Cloud Calls</div>
            <div className="text-base font-semibold font-mono tabular-nums text-[var(--text-primary)] mt-0.5">
              {savings.localCalls} / {savings.cloudCalls}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            <div className="text-[11px] text-[var(--text-muted)]">Local Tokens Processed</div>
            <div className="text-base font-semibold font-mono tabular-nums text-[var(--text-primary)] mt-0.5">
              {savings.localTokens}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            <div className="text-[11px] text-[var(--text-muted)]">Est. Cloud Spend Saved</div>
            <div className="text-base font-semibold font-mono tabular-nums text-[var(--text-primary)] mt-0.5">
              ${savings.usdSavedVsFlagship.toFixed(4)}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            <div className="text-[11px] text-[var(--text-muted)]">Est. Energy Saved</div>
            <div className="text-base font-semibold font-mono tabular-nums text-[var(--text-primary)] mt-0.5">
              {savings.whSaved} Wh
            </div>
          </div>
        </div>

        {traces.length === 0 ? (
          <div className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs text-[var(--text-muted)]">
            No recorded assistant runs yet. Send commands in Assistant HUD to populate real latency and token traces.
          </div>
        ) : (
          <div className="overflow-x-auto border border-[var(--border-hairline)] rounded-lg bg-[var(--bg-canvas)]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-hairline)] text-[var(--text-muted)]">
                <tr>
                  <th className="py-2 px-3 font-medium">Summary</th>
                  <th className="py-2 px-3 font-medium">Engine · Model</th>
                  <th className="py-2 px-3 font-medium text-right">Tokens</th>
                  <th className="py-2 px-3 font-medium text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {traces.slice(0, 15).map((t) => (
                  <tr key={t.id}>
                    <td className="py-2 px-3 text-[var(--text-primary)] max-w-[260px] truncate">{t.summary}</td>
                    <td className="py-2 px-3 text-[var(--text-secondary)] font-mono">
                      <Activity className="w-3 h-3 inline mr-1.5" style={{color: 'var(--accent-primary)'}} />
                      {t.engine} · {t.model}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                      {t.promptTokens + t.completionTokens}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                      {t.latencyMs} ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
