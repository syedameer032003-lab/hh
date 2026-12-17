import {useCallback, useEffect, useState} from 'react';
import {
  ArrowLeft,
  Edit3,
  FilePlus,
  FileText,
  Folder,
  FolderPlus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  createWorkspaceFolder,
  deleteWorkspacePath,
  listWorkspaceFiles,
  readWorkspaceFile,
  renameWorkspacePath,
  searchWorkspace,
  writeWorkspaceFile,
} from '../lib/bridge';
import {WorkspaceEntry} from '../types';

function formatBytes(bytes: number): string {
  if (bytes === 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function FileManagerView({
  onAskAssistantAboutFile,
}: {
  onAskAssistantAboutFile: (filePath: string, content: string) => void;
}) {
  const [currentPath, setCurrentPath] = useState('');
  const [entries, setEntries] = useState<WorkspaceEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);

  const [selectedFile, setSelectedFile] = useState<{
    path: string;
    name: string;
    content: string;
    dirty: boolean;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  const [newItemMode, setNewItemMode] = useState<'file' | 'folder' | null>(null);
  const [newItemName, setNewItemName] = useState('');

  const [renameTarget, setRenameTarget] = useState<WorkspaceEntry | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const [pendingDelete, setPendingDelete] = useState<WorkspaceEntry | null>(null);

  const loadDirectory = useCallback(async (dirPath: string) => {
    setLoading(true);
    setError(null);
    try {
      const list = await listWorkspaceFiles(dirPath);
      setEntries(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load directory');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setIsSearching(false);
      loadDirectory(currentPath);
    }
  }, [currentPath, searchQuery, loadDirectory]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setIsSearching(false);
      loadDirectory(currentPath);
      return;
    }
    setLoading(true);
    setIsSearching(true);
    setError(null);
    try {
      const hits = await searchWorkspace(q);
      setEntries(hits);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenEntry = async (entry: WorkspaceEntry) => {
    if (entry.isDir) {
      setSearchQuery('');
      setIsSearching(false);
      setCurrentPath(entry.path);
      return;
    }
    try {
      const data = await readWorkspaceFile(entry.path);
      setSelectedFile({
        path: data.path,
        name: data.name,
        content: data.content,
        dirty: false,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open file');
    }
  };

  const handleSaveFile = async () => {
    if (!selectedFile) return;
    setSaving(true);
    setError(null);
    try {
      await writeWorkspaceFile(selectedFile.path, selectedFile.content);
      setSelectedFile({...selectedFile, dirty: false});
      await loadDirectory(currentPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save file');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newItemName.trim();
    if (!name || !newItemMode) return;
    const targetPath = currentPath ? `${currentPath}/${name}` : name;
    try {
      if (newItemMode === 'folder') {
        await createWorkspaceFolder(targetPath);
      } else {
        await writeWorkspaceFile(targetPath, `# ${name}\n\n`);
      }
      setNewItemMode(null);
      setNewItemName('');
      await loadDirectory(currentPath);
      if (newItemMode === 'file') {
        const opened = await readWorkspaceFile(targetPath);
        setSelectedFile({
          path: opened.path,
          name: opened.name,
          content: opened.content,
          dirty: false,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Creation failed');
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    const parent = renameTarget.path.includes('/')
      ? renameTarget.path.slice(0, renameTarget.path.lastIndexOf('/'))
      : '';
    const nextPath = parent ? `${parent}/${renameValue.trim()}` : renameValue.trim();
    try {
      await renameWorkspacePath(renameTarget.path, nextPath);
      if (selectedFile?.path === renameTarget.path) {
        setSelectedFile({...selectedFile, path: nextPath, name: renameValue.trim()});
      }
      setRenameTarget(null);
      setRenameValue('');
      await loadDirectory(currentPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rename failed');
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    try {
      await deleteWorkspacePath(pendingDelete.path);
      if (selectedFile?.path === pendingDelete.path) {
        setSelectedFile(null);
      }
      setPendingDelete(null);
      await loadDirectory(currentPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const goUp = () => {
    if (!currentPath) return;
    const parts = currentPath.split('/').filter(Boolean);
    parts.pop();
    setCurrentPath(parts.join('/'));
  };

  return (
    <div className="flex flex-col h-full gap-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={goUp}
            disabled={!currentPath}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] disabled:opacity-40 hover:bg-[var(--bg-surface-alt)] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Up
          </button>
          <div className="text-sm font-medium text-[var(--text-secondary)] truncate">
            <span>Workspace</span>
            {currentPath && (
              <>
                <span className="mx-1.5 text-[var(--text-muted)]">/</span>
                <span className="text-[var(--text-primary)] font-mono text-xs">{currentPath}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <form onSubmit={handleSearch} className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search local files..."
              className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] w-48"
            />
          </form>

          <button
            type="button"
            onClick={() => {
              setNewItemMode('file');
              setNewItemName('');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] transition-colors whitespace-nowrap shrink-0"
          >
            <FilePlus className="w-3.5 h-3.5" />
            New File
          </button>

          <button
            type="button"
            onClick={() => {
              setNewItemMode('folder');
              setNewItemName('');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] transition-colors whitespace-nowrap shrink-0"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            New Folder
          </button>

          <button
            type="button"
            onClick={() => loadDirectory(currentPath)}
            aria-label="Refresh files"
            className="inline-flex items-center justify-center p-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] transition-colors shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between px-4 py-2.5 text-xs rounded-lg border border-red-500/30 bg-red-500/10 text-red-400">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="p-1 hover:opacity-80">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {newItemMode && (
        <form
          onSubmit={handleCreateItem}
          className="flex items-center gap-2 p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
        >
          <span className="text-xs font-medium text-[var(--text-secondary)] whitespace-nowrap">
            {newItemMode === 'folder' ? 'Folder name:' : 'File name:'}
          </span>
          <input
            type="text"
            autoFocus
            value={newItemName}
            onChange={(e) => setNewItemName(e.target.value)}
            placeholder={newItemMode === 'folder' ? 'Projects' : 'meeting-notes.md'}
            className="flex-1 px-3 py-1.5 text-xs rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]"
          />
          <button
            type="submit"
            className="px-3 py-1.5 text-xs font-medium rounded-md text-white whitespace-nowrap shrink-0"
            style={{backgroundColor: 'var(--accent-primary)'}}
          >
            Create
          </button>
          <button
            type="button"
            onClick={() => setNewItemMode(null)}
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)] whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Split View: File Table + Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-0">
        {/* Directory Listing */}
        <div className="lg:col-span-6 flex flex-col rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="grid grid-cols-12 gap-2 px-4 py-2.5 text-xs font-medium text-[var(--text-muted)] border-b border-[var(--border-hairline)] bg-[var(--bg-surface-alt)]">
            <div className="col-span-6">Name</div>
            <div className="col-span-3 text-right">Size</div>
            <div className="col-span-3 text-right">Actions</div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)]">
            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3, 4].map((row) => (
                  <div key={row} className="h-8 rounded bg-[var(--bg-surface-alt)] animate-pulse" />
                ))}
              </div>
            ) : entries.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  {isSearching ? 'No matching files found' : 'This folder is empty'}
                </p>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Create a note or folder above, or ask OpenUltron by voice to generate one.
                </p>
              </div>
            ) : (
              entries.map((entry) => (
                <div
                  key={entry.path}
                  className={`grid grid-cols-12 gap-2 items-center px-4 py-2.5 text-xs hover:bg-[var(--bg-surface-alt)] transition-colors ${
                    selectedFile?.path === entry.path ? 'bg-[var(--accent-soft)]' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleOpenEntry(entry)}
                    className="col-span-6 flex items-center gap-2.5 text-left min-w-0"
                  >
                    {entry.isDir ? (
                      <Folder className="w-4 h-4 shrink-0" style={{color: 'var(--accent-primary)'}} />
                    ) : (
                      <FileText className="w-4 h-4 shrink-0 text-[var(--text-muted)]" />
                    )}
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--text-primary)] truncate">{entry.name}</div>
                      {entry.snippet && (
                        <div className="text-[11px] text-[var(--text-muted)] truncate">{entry.snippet}</div>
                      )}
                    </div>
                  </button>

                  <div className="col-span-3 text-right font-mono tabular-nums text-[var(--text-muted)]">
                    {entry.isDir ? 'Folder' : formatBytes(entry.size)}
                  </div>

                  <div className="col-span-3 flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setRenameTarget(entry);
                        setRenameValue(entry.name);
                      }}
                      title="Rename"
                      className="p-1.5 rounded hover:bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete(entry)}
                      title="Move to Recycle Bin"
                      className="p-1.5 rounded hover:bg-red-500/10 text-[var(--text-muted)] hover:text-red-500 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* File Preview & Editor */}
        <div className="lg:col-span-6 flex flex-col rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
          {selectedFile ? (
            <>
              <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-surface-alt)]">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    {selectedFile.name}
                    {selectedFile.dirty ? ' · Unsaved' : ''}
                  </div>
                  <div className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                    {selectedFile.path}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onAskAssistantAboutFile(selectedFile.path, selectedFile.content)}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] transition-colors whitespace-nowrap shrink-0"
                  >
                    Ask Assistant
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveFile}
                    disabled={!selectedFile.dirty || saving}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg text-white disabled:opacity-40 transition-opacity whitespace-nowrap shrink-0"
                    style={{backgroundColor: 'var(--accent-primary)'}}
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Saving' : 'Save'}
                  </button>
                </div>
              </div>
              <textarea
                value={selectedFile.content}
                onChange={(e) =>
                  setSelectedFile({...selectedFile, content: e.target.value, dirty: true})
                }
                spellCheck={false}
                className="flex-1 w-full p-4 text-xs font-mono leading-relaxed bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none resize-none min-h-[300px]"
              />
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <FileText className="w-8 h-8 text-[var(--text-muted)] mb-3" />
              <p className="text-sm font-medium text-[var(--text-primary)]">Select a local file to inspect or edit</p>
              <p className="text-xs text-[var(--text-muted)] mt-1 max-w-xs">
                Edits write directly to your local workspace, and you can send any file straight to OpenUltron for summarization.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Rename Modal */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleRenameSubmit}
            className="w-full max-w-md rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4"
          >
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Rename Item</h3>
            <input
              type="text"
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium rounded-lg text-white"
                style={{backgroundColor: 'var(--accent-primary)'}}
              >
                Save Name
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Approval Gate Delete Confirmation */}
      {pendingDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Approval Required: Delete Local Item
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-1.5 leading-relaxed">
                OpenUltron holds destructive filesystem actions until confirmed. Are you sure you want to delete{' '}
                <span className="font-mono text-[var(--text-primary)]">{pendingDelete.path}</span>?
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-red-600 hover:bg-red-700 text-white"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
