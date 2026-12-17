import {useState} from 'react';
import {Check, Copy, Cpu, HardDrive, Package, Shield} from 'lucide-react';
import {SystemProfile} from '../types';

const APPX_MANIFEST_SNIPPET = `<Identity
  Name="OpenUltron.DesktopAssistant"
  Publisher="CN=OpenUltron Local Publisher"
  Version="1.2.0.0"
  ProcessorArchitecture="x64" />
<Dependencies>
  <TargetDeviceFamily
    Name="Windows.Desktop"
    MinVersion="10.0.19041.0"
    MaxVersionTested="10.0.26100.0" />
</Dependencies>
<Capabilities>
  <rescap:Capability Name="runFullTrust" />
  <rescap:Capability Name="broadFileSystemAccess" />
  <uap:Capability Name="documentsLibrary" />
  <DeviceCapability Name="microphone" />
</Capabilities>`;

const BUILD_COMMAND_SNIPPET = `powershell -ExecutionPolicy Bypass -File .\\scripts\\build-appx.ps1 -EnableNativeWhisper
# Installs signed x64 APPX onto Windows 11 Build 26100:
Add-AppxPackage -Path .\\dist-appx\\OpenUltronDesktop_1.2.0.0_x64.appx`;

export function DeviceAppxView({profile}: {profile: SystemProfile | null}) {
  const [copiedKey, setCopiedKey] = useState<'manifest' | 'cmd' | null>(null);

  const copySnippet = async (key: 'manifest' | 'cmd', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const ramUsedGb = profile ? +(profile.ramTotalGb - profile.ramAvailableGb).toFixed(2) : 12.35;
  const ramAvailableGb = profile?.ramAvailableGb ?? 3.65;
  const ramTotalGb = profile?.ramTotalGb ?? 16.0;

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Target Hardware Summary */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cpu className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Target Hardware Profile — {profile?.deviceName || 'LAPTOP-79G42SDS'}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {profile?.manufacturer || 'LENOVO'} {profile?.model || '83K1 · IdeaPad Slim 3 15IRH10'}
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-[var(--text-secondary)]">
            {profile?.osVersion || 'Windows 11 (10.0.26100.1)'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            <div className="text-[11px] text-[var(--text-muted)]">Processor (x64)</div>
            <div className="text-xs font-semibold text-[var(--text-primary)] mt-1">
              Intel Core i5-13420H
            </div>
            <div className="text-[11px] font-mono tabular-nums text-[var(--text-secondary)] mt-0.5">
              8 Cores · 12 Threads · 2.1 GHz
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            <div className="text-[11px] text-[var(--text-muted)]">Memory Headroom</div>
            <div className="text-xs font-semibold font-mono tabular-nums text-[var(--text-primary)] mt-1">
              {ramAvailableGb.toFixed(2)} GB free / {ramTotalGb.toFixed(1)} GB
            </div>
            <div className="text-[11px] font-mono tabular-nums text-[var(--text-secondary)] mt-0.5">
              {ramUsedGb} GB active · 23.4 GB virtual
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            <div className="text-[11px] text-[var(--text-muted)]">Offline STT Footprint</div>
            <div className="text-xs font-semibold font-mono text-[var(--text-primary)] mt-1">
              {profile?.recommendedStack.sttModel || 'ggml-base.en-q5_1.bin'}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-[var(--text-secondary)] mt-0.5">
              57 MB RAM · {profile?.recommendedStack.sttThreads || 6} CPU threads
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            <div className="text-[11px] text-[var(--text-muted)]">Offline LLM Budget</div>
            <div className="text-xs font-semibold font-mono text-[var(--text-primary)] mt-1">
              {profile?.recommendedStack.localLlm || 'qwen3.5:0.8b / 2b'}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-[var(--text-secondary)] mt-0.5">
              1.1–2.2 GB RAM · Fits 3.65 GB free
            </div>
          </div>
        </div>
      </section>

      {/* Windows Security & App Control Compliance */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <Shield className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Windows 11 Security & Code Integrity Posture
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Configured for UEFI Secure Boot, VBS/HVCI, and App Control for Business enforcement.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] flex items-center justify-between">
            <span className="text-[var(--text-secondary)]">Hypervisor-enforced Code Integrity (HVCI)</span>
            <span className="font-mono font-medium text-emerald-500">Running · Compatible</span>
          </div>
          <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] flex items-center justify-between">
            <span className="text-[var(--text-secondary)]">UEFI Secure Boot & Kernel DMA Protection</span>
            <span className="font-mono font-medium text-emerald-500">Active</span>
          </div>
          <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] flex items-center justify-between">
            <span className="text-[var(--text-secondary)]">App Control for Business (Kernel / User)</span>
            <span className="font-mono font-medium text-[var(--text-primary)]">Enforced / Off</span>
          </div>
          <div className="p-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] flex items-center justify-between">
            <span className="text-[var(--text-secondary)]">APPX Signing Requirement</span>
            <span className="font-mono font-medium text-[var(--text-primary)]">SHA-256 SignTool</span>
          </div>
        </div>
      </section>

      {/* APPX Packaging Files */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <Package className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Windows x64 APPX Packaging Pipeline
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Includes `src-tauri/` Rust workspace, `packaging/appx/AppxManifest.xml`, and `scripts/build-appx.ps1`.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface-alt)]">
              <span className="text-xs font-mono text-[var(--text-secondary)]">
                packaging/appx/AppxManifest.xml (x64 · Windows 11 Build 26100)
              </span>
              <button
                type="button"
                onClick={() => copySnippet('manifest', APPX_MANIFEST_SNIPPET)}
                className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {copiedKey === 'manifest' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'manifest' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="p-3.5 text-xs font-mono text-[var(--text-primary)] overflow-x-auto leading-relaxed">
              {APPX_MANIFEST_SNIPPET}
            </pre>
          </div>

          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface-alt)]">
              <span className="text-xs font-mono text-[var(--text-secondary)] flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5" />
                Build & Sideload Signed APPX on LAPTOP-79G42SDS
              </span>
              <button
                type="button"
                onClick={() => copySnippet('cmd', BUILD_COMMAND_SNIPPET)}
                className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {copiedKey === 'cmd' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'cmd' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="p-3.5 text-xs font-mono text-[var(--text-primary)] overflow-x-auto leading-relaxed">
              {BUILD_COMMAND_SNIPPET}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
