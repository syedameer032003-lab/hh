import {useEffect, useState} from 'react';
import {
  Bell,
  Brain,
  Check,
  Clock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_USER_PROFILE,
  fetchMorningBrief,
  loadStoreBucket,
  saveStoreBucket,
} from '../lib/bridge';
import {getRedactionEvents} from '../lib/safety';
import {
  DigestReport,
  MemoryFact,
  RedactionEvent,
  ReminderItem,
  UserProfileData,
} from '../types';

export function MemoryBriefView() {
  const [memories, setMemories] = useState<MemoryFact[]>([]);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [profile, setProfile] = useState<UserProfileData>(DEFAULT_USER_PROFILE);
  const [redactions, setRedactions] = useState<RedactionEvent[]>([]);
  const [brief, setBrief] = useState<DigestReport | null>(null);
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);

  const [newFact, setNewFact] = useState('');
  const [newCategory, setNewCategory] = useState<MemoryFact['category']>('general');
  const [newReminderText, setNewReminderText] = useState('');
  const [newReminderMinutes, setNewReminderMinutes] = useState(15);
  const [profileSaved, setProfileSaved] = useState(false);

  useEffect(() => {
    Promise.all([
      loadStoreBucket<MemoryFact[]>('memory', []),
      loadStoreBucket<ReminderItem[]>('reminders', []),
      loadStoreBucket<UserProfileData>('profile', DEFAULT_USER_PROFILE),
    ]).then(([m, r, p]) => {
      setMemories(m);
      setReminders(r);
      setProfile(p);
    });
    setRedactions(getRedactionEvents());
  }, []);

  const handleAddFact = async () => {
    const trimmed = newFact.trim();
    if (!trimmed) return;
    const item: MemoryFact = {
      id: `mem-${Date.now()}`,
      fact: trimmed,
      category: newCategory,
      createdAt: new Date().toISOString(),
    };
    const next = [item, ...memories];
    setMemories(next);
    setNewFact('');
    await saveStoreBucket('memory', next);
  };

  const handleDeleteFact = async (id: string) => {
    const next = memories.filter((m) => m.id !== id);
    setMemories(next);
    await saveStoreBucket('memory', next);
  };

  const handleAddReminder = async () => {
    const trimmed = newReminderText.trim();
    if (!trimmed) return;
    const mins = Math.max(1, Number(newReminderMinutes) || 15);
    const due = new Date(Date.now() + mins * 60_000);
    const item: ReminderItem = {
      id: `rem-${Date.now()}`,
      text: trimmed,
      dueAt: due.toISOString(),
      completed: false,
      createdAt: new Date().toISOString(),
    };
    const next = [item, ...reminders];
    setReminders(next);
    setNewReminderText('');
    await saveStoreBucket('reminders', next);
  };

  const handleToggleReminder = async (id: string) => {
    const next = reminders.map((r) => (r.id === id ? {...r, completed: !r.completed} : r));
    setReminders(next);
    await saveStoreBucket('reminders', next);
  };

  const handleDeleteReminder = async (id: string) => {
    const next = reminders.filter((r) => r.id !== id);
    setReminders(next);
    await saveStoreBucket('reminders', next);
  };

  const handleSaveProfile = async () => {
    await saveStoreBucket('profile', profile);
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 1800);
  };

  const handleRunBrief = async () => {
    setBriefLoading(true);
    setBriefError(null);
    try {
      const report = await fetchMorningBrief(profile.homeCity || 'Bengaluru');
      setBrief(report);
    } catch (err) {
      setBriefError(err instanceof Error ? err.message : 'Unable to assemble morning brief');
    } finally {
      setBriefLoading(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Morning Brief Digest */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Sun className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Morning Brief &amp; Daily Digest
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Pulls local weather for {profile.homeCity || 'Bengaluru'}, due reminders, calendar agenda, and workspace highlights.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRunBrief}
            disabled={briefLoading}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg text-white whitespace-nowrap shrink-0 disabled:opacity-50"
            style={{backgroundColor: 'var(--accent-primary)'}}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${briefLoading ? 'animate-spin' : ''}`} />
            {briefLoading ? 'Generating...' : 'Generate Morning Brief'}
          </button>
        </div>

        {briefError && (
          <div className="text-xs text-red-400 px-3 py-2 rounded-lg border border-red-500/30 bg-red-500/10">
            {briefError}
          </div>
        )}

        {brief ? (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-2 border-t border-[var(--border-hairline)]">
            <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] space-y-1">
              <div className="text-[11px] text-[var(--text-muted)]">Weather · {brief.city}</div>
              <div className="text-xs font-medium text-[var(--text-primary)]">{brief.weatherSummary}</div>
            </div>
            <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] space-y-1">
              <div className="text-[11px] text-[var(--text-muted)]">Active Reminders</div>
              <div className="text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                {brief.remindersToday.length}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] truncate">
                {brief.remindersToday[0]?.text || 'No pending reminders'}
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] space-y-1">
              <div className="text-[11px] text-[var(--text-muted)]">Calendar Events</div>
              <div className="text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                {brief.calendarEvents.length}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] truncate">
                {brief.calendarEvents[0]?.summary || 'No ICS events loaded'}
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] space-y-1">
              <div className="text-[11px] text-[var(--text-muted)]">Inbox &amp; Notes</div>
              <div className="text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                {brief.unreadEmails.length} mail · {brief.workspaceHighlights.length} notes
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] truncate">
                {brief.workspaceHighlights[0] || 'Workspace indexed'}
              </div>
            </div>
          </div>
        ) : (
          <div className="text-xs text-[var(--text-muted)] pt-1">
            Click Generate Morning Brief or say "Ultron, morning brief" in the Assistant HUD.
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Long-Term Persistent Memory */}
        <section className="lg:col-span-7 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Brain className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
              <h2 className="text-base font-semibold text-[var(--text-primary)]">Long-Term Memory</h2>
            </div>
            <span className="text-xs text-[var(--text-muted)] tabular-nums">
              {memories.length} stored facts
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={newFact}
              onChange={(e) => setNewFact(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAddFact()}
              placeholder="Add a fact to remember (e.g. Prefer TypeScript strict mode)"
              className="flex-1 min-w-[200px] px-3 py-2 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
            />
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as MemoryFact['category'])}
              className="px-2.5 py-2 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
            >
              <option value="general">General</option>
              <option value="identity">Identity</option>
              <option value="preference">Preference</option>
              <option value="project">Project</option>
            </select>
            <button
              type="button"
              onClick={handleAddFact}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg text-white whitespace-nowrap shrink-0"
              style={{backgroundColor: 'var(--accent-primary)'}}
            >
              <Plus className="w-3.5 h-3.5" />
              Save Fact
            </button>
          </div>

          {memories.length === 0 ? (
            <div className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs text-[var(--text-muted)]">
              No saved memories yet. Say "remember that I live in Chennai" or add a preference above.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-lg bg-[var(--bg-canvas)]">
              {memories.map((m) => (
                <div key={m.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs text-[var(--text-primary)]">{m.fact}</div>
                    <div className="text-[11px] text-[var(--text-muted)] tabular-nums mt-0.5">
                      {m.category} · {new Date(m.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteFact(m.id)}
                    className="p-1.5 text-[var(--text-muted)] hover:text-red-400 shrink-0"
                    aria-label="Forget fact"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Proactive Reminders */}
        <section className="lg:col-span-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
              <h2 className="text-base font-semibold text-[var(--text-primary)]">Proactive Reminders</h2>
            </div>
            <span className="text-xs text-[var(--text-muted)] tabular-nums">
              {reminders.filter((r) => !r.completed).length} active
            </span>
          </div>

          <div className="space-y-2">
            <input
              type="text"
              value={newReminderText}
              onChange={(e) => setNewReminderText(e.target.value)}
              placeholder="Reminder text (e.g. Join standup)"
              className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
            />
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                <Clock className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={newReminderMinutes}
                  onChange={(e) => setNewReminderMinutes(Number(e.target.value))}
                  className="w-14 text-xs font-mono tabular-nums bg-transparent text-[var(--text-primary)] focus:outline-none"
                />
                <span className="text-[11px] text-[var(--text-muted)]">min</span>
              </div>
              <button
                type="button"
                onClick={handleAddReminder}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg text-white whitespace-nowrap shrink-0"
                style={{backgroundColor: 'var(--accent-primary)'}}
              >
                <Plus className="w-3.5 h-3.5" />
                Schedule Reminder
              </button>
            </div>
          </div>

          {reminders.length === 0 ? (
            <div className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs text-[var(--text-muted)]">
              No reminders scheduled. Due reminders trigger automatic HUD &amp; desktop notifications.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-lg bg-[var(--bg-canvas)] max-h-64 overflow-y-auto">
              {reminders.map((r) => (
                <div key={r.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleReminder(r.id)}
                    className="flex items-start gap-2.5 text-left min-w-0 flex-1"
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        r.completed
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-hairline)]'
                      }`}
                    >
                      {r.completed && <Check className="w-3 h-3" style={{color: 'var(--accent-primary)'}} />}
                    </span>
                    <div className="min-w-0">
                      <div
                        className={`text-xs truncate ${
                          r.completed ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {r.text}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        Due {new Date(r.dueAt).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteReminder(r.id)}
                    className="p-1 text-[var(--text-muted)] hover:text-red-400 shrink-0"
                    aria-label="Delete reminder"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* User Profile & Secret Redaction Shield */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              User Profile &amp; Identity Mask
            </h2>
            <button
              type="button"
              onClick={handleSaveProfile}
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] whitespace-nowrap"
            >
              {profileSaved ? 'Saved' : 'Save Profile'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-[11px] text-[var(--text-muted)]">Display Name</span>
              <input
                type="text"
                value={profile.displayName}
                onChange={(e) => setProfile({...profile, displayName: e.target.value})}
                className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[var(--text-muted)]">Home City (Morning Brief)</span>
              <input
                type="text"
                value={profile.homeCity}
                onChange={(e) => setProfile({...profile, homeCity: e.target.value})}
                className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
              />
            </label>
          </div>

          <label className="flex items-center justify-between gap-3 p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] cursor-pointer">
            <div>
              <div className="text-xs font-medium text-[var(--text-primary)]">
                Hide My Name in Cloud Prompts
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Replaces your display name with [USER_NAME] before sending prompts to cloud AI, then restores it locally.
              </div>
            </div>
            <input
              type="checkbox"
              checked={profile.creatorMaskEnabled}
              onChange={(e) => setProfile({...profile, creatorMaskEnabled: e.target.checked})}
              className="w-4 h-4 accent-[var(--accent-primary)]"
            />
          </label>
        </section>

        <section className="lg:col-span-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Outbound Secret Redaction Shield
              </h2>
            </div>
            <span className="text-xs text-[var(--text-muted)] tabular-nums">
              {redactions.reduce((acc, r) => acc + r.count, 0)} items shielded
            </span>
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            Automatically strips API keys, Bearer tokens, OTPs, labelled passwords, and Luhn-valid card numbers before any prompt routes to a cloud provider.
          </p>

          {redactions.length === 0 ? (
            <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs text-[var(--text-muted)]">
              No secrets detected in outbound cloud traffic during this session.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-lg bg-[var(--bg-canvas)] max-h-36 overflow-y-auto">
              {redactions.map((ev) => (
                <div key={ev.id} className="px-3.5 py-2 flex items-center justify-between text-xs tabular-nums">
                  <span className="text-[var(--text-primary)]">
                    Shielded {ev.count} sensitive token(s)
                  </span>
                  <span className="text-[var(--text-muted)]">
                    {ev.destination} · {ev.timestamp}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
