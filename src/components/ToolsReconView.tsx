import {useEffect, useState} from 'react';
import {
  Camera,
  Clipboard,
  Globe,
  Monitor,
  MousePointerClick,
  Search,
  Shield,
  Terminal,
} from 'lucide-react';
import {
  analyzeScreenVision,
  executeSystemCommand,
  fetchUrlContent,
  getUiSnapshot,
  isTauriRuntime,
  listBrowserTabs,
  listDesktopWindows,
  loadStoreBucket,
  runBrowserCdp,
  runBugBountyRecon,
  runDesktopGuiAction,
  saveStoreBucket,
  webSearch,
} from '../lib/bridge';
import {
  BrowserTabInfo,
  BugBountyReconResult,
  BugBountyScope,
  UiSnapshot,
  UrlReadResult,
  WebSearchHit,
  WindowInfo,
} from '../types';

export function ToolsReconView() {
  // Desktop UI Automation & Screen Vision
  const [uiSnap, setUiSnap] = useState<UiSnapshot | null>(null);
  const [windows, setWindows] = useState<WindowInfo[]>([]);
  const [visionQuestion, setVisionQuestion] = useState('What application is open and what actions are visible?');
  const [visionUseCloud, setVisionUseCloud] = useState(false);
  const [visionResult, setVisionResult] = useState<string>('');
  const [visionBusy, setVisionBusy] = useState(false);
  const [pcOutput, setPcOutput] = useState<string>('');
  const [typeInput, setTypeInput] = useState('');

  // Browser CDP & Web Search
  const [browserUrl, setBrowserUrl] = useState('https://news.ycombinator.com');
  const [browserTabs, setBrowserTabs] = useState<BrowserTabInfo[]>([]);
  const [browserOutput, setBrowserOutput] = useState('');
  const [browserClickTarget, setBrowserClickTarget] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<WebSearchHit[]>([]);
  const [fetchUrlInput, setFetchUrlInput] = useState('');
  const [urlReadResult, setUrlReadResult] = useState<UrlReadResult | null>(null);
  const [webBusy, setWebBusy] = useState(false);
  const [webError, setWebError] = useState<string | null>(null);

  // Authorized Bug Bounty Recon
  const [scope, setScope] = useState<BugBountyScope>({
    program: 'Authorized Lab',
    inScope: ['example.com'],
    outOfScope: [],
    updatedAt: new Date().toISOString(),
  });
  const [inScopeDraft, setInScopeDraft] = useState('example.com');
  const [outScopeDraft, setOutScopeDraft] = useState('');
  const [reconTarget, setReconTarget] = useState('example.com');
  const [deepPendingConfirm, setDeepPendingConfirm] = useState(false);
  const [reconResult, setReconResult] = useState<BugBountyReconResult | null>(null);
  const [reconError, setReconError] = useState<string | null>(null);
  const [reconBusy, setReconBusy] = useState(false);

  useEffect(() => {
    loadStoreBucket<BugBountyScope>('bugbounty', scope).then((loaded) => {
      setScope(loaded);
      setInScopeDraft(loaded.inScope.join(', '));
      setOutScopeDraft(loaded.outOfScope.join(', '));
      if (loaded.inScope[0]) setReconTarget(loaded.inScope[0]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleInspectUi = async () => {
    try {
      const [snap, wins] = await Promise.all([getUiSnapshot(), listDesktopWindows()]);
      setUiSnap(snap);
      setWindows(wins);
    } catch (err) {
      setPcOutput(err instanceof Error ? err.message : 'UI inspection failed');
    }
  };

  const handleScreenVision = async () => {
    setVisionBusy(true);
    setVisionResult('');
    try {
      const res = await analyzeScreenVision(visionQuestion, visionUseCloud, 'qwen3.5:2b');
      setVisionResult(`${res.reply}\n\nEngine: ${res.model} · ${res.latencyMs} ms`);
    } catch (err) {
      setVisionResult(err instanceof Error ? err.message : 'Screen vision failed');
    } finally {
      setVisionBusy(false);
    }
  };

  const handleQuickPc = async (action: string, target = '') => {
    if (!isTauriRuntime()) {
      setPcOutput(`Action "${action}" executes natively inside the Windows Tauri desktop app.`);
      return;
    }
    try {
      const out = await executeSystemCommand(action, target);
      setPcOutput(out);
    } catch (err) {
      setPcOutput(err instanceof Error ? err.message : 'System command failed');
    }
  };

  const handleWebSearch = async () => {
    if (!searchQuery.trim()) return;
    setWebBusy(true);
    setWebError(null);
    try {
      const hits = await webSearch(searchQuery);
      setSearchHits(hits);
    } catch (err) {
      setWebError(err instanceof Error ? err.message : 'Web search failed');
    } finally {
      setWebBusy(false);
    }
  };

  const handleFetchUrl = async (targetUrl?: string) => {
    const u = (targetUrl || fetchUrlInput).trim();
    if (!u) return;
    setWebBusy(true);
    setWebError(null);
    try {
      const res = await fetchUrlContent(u);
      setUrlReadResult(res);
    } catch (err) {
      setWebError(err instanceof Error ? err.message : 'URL fetch failed');
    } finally {
      setWebBusy(false);
    }
  };

  const handleSaveScope = async () => {
    const next: BugBountyScope = {
      program: scope.program,
      inScope: inScopeDraft.split(',').map((s) => s.trim()).filter(Boolean),
      outOfScope: outScopeDraft.split(',').map((s) => s.trim()).filter(Boolean),
      updatedAt: new Date().toISOString(),
    };
    setScope(next);
    await saveStoreBucket('bugbounty', next);
  };

  const handleRunRecon = async (deep: boolean) => {
    setReconBusy(true);
    setReconError(null);
    setDeepPendingConfirm(false);
    try {
      const inList = inScopeDraft.split(',').map((s) => s.trim()).filter(Boolean);
      const outList = outScopeDraft.split(',').map((s) => s.trim()).filter(Boolean);
      const res = await runBugBountyRecon({
        target: reconTarget,
        inScope: inList,
        outOfScope: outList,
        deep,
      });
      setReconResult(res);
    } catch (err) {
      setReconError(err instanceof Error ? err.message : 'Recon failed');
    } finally {
      setReconBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Desktop UI Automation, Screen Vision & Extended PC Tools */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Monitor className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Desktop UI Automation, Screen Vision &amp; PC Utilities
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Inspect Windows UI Automation trees, read screen contents locally via Ollama Vision, and run instant OS controls.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleInspectUi}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] whitespace-nowrap"
            >
              <MousePointerClick className="w-3.5 h-3.5" />
              Inspect Active Window
            </button>
            <button
              type="button"
              onClick={() => handleQuickPc('read_clipboard')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] whitespace-nowrap"
            >
              <Clipboard className="w-3.5 h-3.5" />
              Read Clipboard
            </button>
            <button
              type="button"
              onClick={() => handleQuickPc('take_screenshot')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] whitespace-nowrap"
            >
              <Camera className="w-3.5 h-3.5" />
              Save Screenshot
            </button>
            <button
              type="button"
              onClick={() => handleQuickPc('battery_status')}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] whitespace-nowrap"
            >
              Battery
            </button>
            <button
              type="button"
              onClick={() => handleQuickPc('startup_apps')}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] whitespace-nowrap"
            >
              Startup Apps
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Screen Vision Analyzer */}
          <div className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-primary)]">Screen Vision Reader</span>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={visionUseCloud}
                  onChange={(e) => setVisionUseCloud(e.target.checked)}
                  className="accent-[var(--accent-primary)]"
                />
                Escalate to Gemini Vision
              </label>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={visionQuestion}
                onChange={(e) => setVisionQuestion(e.target.value)}
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={handleScreenVision}
                disabled={visionBusy}
                className="px-3.5 py-2 text-xs font-medium rounded-lg text-white whitespace-nowrap shrink-0 disabled:opacity-50"
                style={{backgroundColor: 'var(--accent-primary)'}}
              >
                {visionBusy ? 'Analyzing...' : 'Read Screen'}
              </button>
            </div>
            {visionResult && (
              <pre className="text-xs whitespace-pre-wrap text-[var(--text-secondary)] p-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] max-h-40 overflow-y-auto">
                {visionResult}
              </pre>
            )}
          </div>

          {/* Live Window / Keyboard Typing Controls */}
          <div className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] space-y-3">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              Type &amp; Key Injection into Active Window
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={typeInput}
                onChange={(e) => setTypeInput(e.target.value)}
                placeholder="Text to type into active desktop window..."
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={() =>
                  isTauriRuntime()
                    ? runDesktopGuiAction({action: 'type_text', target: typeInput}).then(setPcOutput)
                    : setPcOutput('Desktop typing requires Windows Tauri runtime.')
                }
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] whitespace-nowrap"
              >
                Type Text
              </button>
            </div>
            {pcOutput && (
              <pre className="text-xs whitespace-pre-wrap text-[var(--text-secondary)] p-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] max-h-40 overflow-y-auto">
                {pcOutput}
              </pre>
            )}
          </div>
        </div>

        {uiSnap && uiSnap.elements.length > 0 && (
          <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] space-y-2">
            <div className="text-xs font-medium text-[var(--text-primary)]">
              Foreground: {uiSnap.windowTitle} ({uiSnap.processName}) · {uiSnap.elements.length} controls
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
              {uiSnap.elements.slice(0, 36).map((el) => (
                <button
                  key={el.id}
                  type="button"
                  onClick={() =>
                    runDesktopGuiAction({action: 'click_at', x: el.x, y: el.y}).then(setPcOutput)
                  }
                  className="px-2.5 py-1 text-[11px] rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  #{el.id} {el.name} ({el.controlType})
                </button>
              ))}
            </div>
            {windows.length > 0 && (
              <div className="text-[11px] text-[var(--text-muted)] pt-1">
                Open Windows: {windows.slice(0, 8).map((w) => w.processName).join(' · ')}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Browser CDP Automation + Web Search & URL Reader */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Browser CDP Automation</h2>
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            Launch Edge/Chrome with DevTools port 9222, inspect live DOM controls, read page text, and click links.
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={browserUrl}
              onChange={(e) => setBrowserUrl(e.target.value)}
              className="flex-1 px-3 py-2 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
            />
            <button
              type="button"
              onClick={() => runBrowserCdp('browser_open', browserUrl).then(setBrowserOutput).catch((e) => setBrowserOutput(e.message))}
              className="px-3 py-2 text-xs font-medium rounded-lg text-white whitespace-nowrap shrink-0"
              style={{backgroundColor: 'var(--accent-primary)'}}
            >
              Launch Browser
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => listBrowserTabs().then(setBrowserTabs).catch((e) => setBrowserOutput(e.message))}
              className="px-3 py-1.5 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
            >
              List Tabs
            </button>
            <button
              type="button"
              onClick={() => runBrowserCdp('browser_read').then(setBrowserOutput).catch((e) => setBrowserOutput(e.message))}
              className="px-3 py-1.5 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
            >
              Read Active Page
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={browserClickTarget}
              onChange={(e) => setBrowserClickTarget(e.target.value)}
              placeholder="Link or button text to click..."
              className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
            />
            <button
              type="button"
              onClick={() => runBrowserCdp('browser_click', browserClickTarget).then(setBrowserOutput).catch((e) => setBrowserOutput(e.message))}
              className="px-3 py-1.5 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] whitespace-nowrap"
            >
              Click Element
            </button>
          </div>
          {browserTabs.length > 0 && (
            <div className="text-[11px] text-[var(--text-muted)] space-y-1">
              {browserTabs.slice(0, 5).map((t) => (
                <div key={t.id} className="truncate">
                  {t.title} · {t.url}
                </div>
              ))}
            </div>
          )}
          {browserOutput && (
            <pre className="text-xs whitespace-pre-wrap text-[var(--text-secondary)] p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] max-h-44 overflow-y-auto">
              {browserOutput}
            </pre>
          )}
        </section>

        {/* Web Search & SSRF-Safe URL Reader */}
        <section className="lg:col-span-7 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Search className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Web Search &amp; URL Reader</h2>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleWebSearch()}
              placeholder="Search DuckDuckGo (e.g. Tauri v2 release notes)"
              className="flex-1 px-3 py-2 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
            />
            <button
              type="button"
              onClick={handleWebSearch}
              disabled={webBusy}
              className="px-3.5 py-2 text-xs font-medium rounded-lg text-white whitespace-nowrap"
              style={{backgroundColor: 'var(--accent-primary)'}}
            >
              Search
            </button>
          </div>

          <div className="flex gap-2">
            <input
              type="url"
              value={fetchUrlInput}
              onChange={(e) => setFetchUrlInput(e.target.value)}
              placeholder="https://example.com (blocks private/loopback IPs)"
              className="flex-1 px-3 py-2 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
            />
            <button
              type="button"
              onClick={() => handleFetchUrl()}
              disabled={webBusy}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] whitespace-nowrap"
            >
              Read Page
            </button>
          </div>

          {webError && <div className="text-xs text-red-400">{webError}</div>}

          {searchHits.length > 0 && (
            <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-lg bg-[var(--bg-canvas)] max-h-44 overflow-y-auto">
              {searchHits.map((hit, i) => (
                <div key={`${hit.url}-${i}`} className="p-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[var(--text-primary)] truncate">{hit.title}</div>
                    <div className="text-[11px] text-[var(--text-muted)] line-clamp-2">{hit.snippet}</div>
                  </div>
                  {hit.url && (
                    <button
                      type="button"
                      onClick={() => {
                        setFetchUrlInput(hit.url);
                        handleFetchUrl(hit.url);
                      }}
                      className="text-[11px] font-medium px-2.5 py-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] shrink-0"
                    >
                      Read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {urlReadResult && (
            <div className="p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] space-y-1">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                {urlReadResult.title} · <span className="font-mono tabular-nums">{urlReadResult.length} chars</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] max-h-36 overflow-y-auto leading-relaxed">
                {urlReadResult.excerpt}
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Authorized Bug Bounty Recon */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Shield className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Authorized Security &amp; Bug Bounty Recon (Scope-Leashed)
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Audits DNS and HTTP security headers strictly for hosts matching your explicitly saved authorized scope.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSaveScope}
            className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] whitespace-nowrap"
          >
            Save Scope Leash
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="space-y-1">
            <span className="text-[11px] text-[var(--text-muted)]">Program Name</span>
            <input
              type="text"
              value={scope.program}
              onChange={(e) => setScope({...scope, program: e.target.value})}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-[var(--text-muted)]">In-Scope Domains (comma-separated)</span>
            <input
              type="text"
              value={inScopeDraft}
              onChange={(e) => setInScopeDraft(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-[var(--text-muted)]">Out-of-Scope Exclusions</span>
            <input
              type="text"
              value={outScopeDraft}
              onChange={(e) => setOutScopeDraft(e.target.value)}
              placeholder="admin.example.com"
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={reconTarget}
            onChange={(e) => setReconTarget(e.target.value)}
            placeholder="Target host (must match In-Scope)"
            className="flex-1 min-w-[220px] px-3 py-2 text-xs font-mono rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
          />
          <button
            type="button"
            onClick={() => handleRunRecon(false)}
            disabled={reconBusy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg text-white whitespace-nowrap"
            style={{backgroundColor: 'var(--accent-primary)'}}
          >
            <Terminal className="w-3.5 h-3.5" />
            {reconBusy ? 'Scanning...' : 'Run Header & DNS Audit'}
          </button>
          <button
            type="button"
            onClick={() => setDeepPendingConfirm(true)}
            disabled={reconBusy}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] whitespace-nowrap"
          >
            Active Path Probe (Gated)
          </button>
        </div>

        {deepPendingConfirm && (
          <div className="p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[var(--text-primary)]">
              Confirm active path check (/.well-known/security.txt, /robots.txt, /.git/config, /.env) on authorized host "{reconTarget}"?
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleRunRecon(true)}
                className="px-3 py-1.5 text-xs font-semibold rounded-md text-white"
                style={{backgroundColor: 'var(--accent-primary)'}}
              >
                Approve Probe
              </button>
              <button
                type="button"
                onClick={() => setDeepPendingConfirm(false)}
                className="px-3 py-1.5 text-xs rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {reconError && (
          <div className="text-xs text-red-400 px-3 py-2 rounded-lg border border-red-500/30 bg-red-500/10">
            {reconError}
          </div>
        )}

        {reconResult && (
          <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] space-y-2 text-xs">
            <div className="font-mono tabular-nums text-[var(--text-primary)]">
              {reconResult.target} · HTTP {reconResult.httpStatus ?? 'N/A'} · DNS: {reconResult.dnsRecords.join(', ') || 'None'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {reconResult.headersAudit.map((h) => (
                <div
                  key={h.header}
                  className="p-2 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-between gap-2"
                >
                  <span className="font-mono text-[11px] truncate">{h.header}</span>
                  <span className={`text-[11px] font-medium ${h.present ? 'text-emerald-500' : 'text-amber-500'}`}>
                    {h.present ? 'Present' : 'Missing'}
                  </span>
                </div>
              ))}
            </div>
            {reconResult.deepFindings && reconResult.deepFindings.length > 0 && (
              <div className="text-[11px] font-mono text-[var(--text-muted)] pt-1">
                Active Probes: {reconResult.deepFindings.map((f) => `${f.path} (${f.status})`).join(' · ')}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
