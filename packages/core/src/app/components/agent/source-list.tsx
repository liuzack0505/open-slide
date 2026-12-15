import { ChevronUp, FolderOpen, Plus, RotateCw, Trash2 } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { checkHost, fetchSshHosts, type HostStatus } from '@/lib/agent/story';
import { cn } from '@/lib/utils';
import {
  type BriefSource,
  emptySource,
  isLocalHost,
  LOCAL_HOST,
  remoteHosts,
} from '../../../agent/brief';
import { inputClass } from './brief-input';
import { FolderBrowser } from './folder-browser';
import { SessionField } from './session-picker';

const LOCAL_STATUS: HostStatus = { state: 'ready' };

export function notReadyMessage(hosts: string[]): string {
  return hosts.length > 1
    ? `${hosts.join(', ')} are not ready. Do what their source rows say and check again, or remove those sources.`
    : `${hosts[0]} is not ready. Do what its source row says and check again, or remove the source.`;
}

export function SourceList({
  sources,
  onChange,
  onNotReady,
  removeLast = false,
}: {
  sources: BriefSource[];
  onChange: (sources: BriefSource[]) => void;
  onNotReady: (hosts: string[]) => void;
  removeLast?: boolean;
}) {
  const [hosts, setHosts] = useState<string[]>([]);
  const [hostStatus, setHostStatus] = useState<Record<string, HostStatus>>({});
  const remote = useMemo(() => remoteHosts({ sources }), [sources]);

  useEffect(() => {
    let live = true;
    void fetchSshHosts()
      .then((list) => live && setHosts(list))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const runCheck = (host: string, fresh: boolean) => {
    setHostStatus((prev) => ({ ...prev, [host]: { state: 'checking' } }));
    void checkHost(host, fresh)
      .then((r) => setHostStatus((prev) => ({ ...prev, [host]: r })))
      .catch((err: Error) =>
        setHostStatus((prev) => ({
          ...prev,
          [host]: { state: 'unreachable', error: err.message, hint: `Can't check: ${err.message}` },
        })),
      );
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: runCheck only sets state
  useEffect(() => {
    for (const host of remote) if (!hostStatus[host]) runCheck(host, false);
  }, [remote, hostStatus]);

  // One string, so the effect below runs only when the set of hosts changes.
  const notReady = remote.filter((host) => hostStatus[host]?.state !== 'ready').join('\n');
  useEffect(() => {
    onNotReady(notReady ? notReady.split('\n') : []);
  }, [notReady, onNotReady]);

  return (
    <div className="flex flex-col gap-2">
      {sources.map((source, index) => (
        <SourceRow
          // biome-ignore lint/suspicious/noArrayIndexKey: rows have no identity besides their position
          key={index}
          source={source}
          hosts={hosts}
          status={isLocalHost(source.host) ? LOCAL_STATUS : hostStatus[source.host]}
          onRetry={() => runCheck(source.host, true)}
          onChange={(patch) =>
            onChange(sources.map((s, i) => (i === index ? { ...s, ...patch } : s)))
          }
          onRemove={
            sources.length > 1 || removeLast
              ? () => onChange(sources.filter((_, i) => i !== index))
              : undefined
          }
        />
      ))}
      <button
        type="button"
        onClick={() => onChange([...sources, emptySource()])}
        className="inline-flex w-fit items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground [&_svg]:size-3"
      >
        <Plus /> Add source
      </button>
    </div>
  );
}

export function Field({
  label,
  required,
  invalid,
  children,
}: {
  label: string;
  required?: boolean;
  invalid?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span
        className={cn(
          'text-[11px] font-medium',
          invalid ? 'text-destructive' : 'text-foreground/80',
        )}
      >
        {label}
        {required && <span className="text-muted-foreground"> *</span>}
      </span>
      {children}
    </div>
  );
}

function SourceRow({
  source,
  hosts,
  status,
  onRetry,
  onChange,
  onRemove,
}: {
  source: BriefSource;
  hosts: string[];
  status: HostStatus | undefined;
  onRetry: () => void;
  onChange: (patch: Partial<BriefSource>) => void;
  onRemove?: () => void;
}) {
  const [browsing, setBrowsing] = useState(false);
  const [wantsSession, setWantsSession] = useState(false);
  const blocked = status?.state !== 'ready';
  const kind = source.session || wantsSession ? 'session' : 'folder';
  const setKind = (next: 'folder' | 'session') => {
    setWantsSession(next === 'session');
    onChange(next === 'folder' ? { session: '' } : { path: '', files: [] });
    setBrowsing(false);
  };
  const options =
    hosts.includes(source.host) || isLocalHost(source.host) ? hosts : [source.host, ...hosts];
  return (
    <div className="flex flex-col gap-1.5 rounded-[6px] border border-hairline p-2">
      <div className="flex items-center gap-1.5">
        <select
          className={cn(inputClass, 'w-auto max-w-[55%] flex-1')}
          value={source.host}
          onChange={(e) => {
            setWantsSession(kind === 'session');
            setBrowsing(false);
            onChange({ host: e.target.value, session: '', path: '', files: [] });
          }}
        >
          <option value={LOCAL_HOST}>Local (this machine)</option>
          {options.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>
        <HostBadge status={status} />
        {status && BADGE[status.state].retry && (
          <button
            type="button"
            aria-label="Run the ready check again"
            title="Run the ready check again"
            onClick={onRetry}
            className="text-muted-foreground hover:text-foreground [&_svg]:size-3"
          >
            <RotateCw />
          </button>
        )}
        {onRemove && (
          <button
            type="button"
            aria-label="Remove source"
            onClick={onRemove}
            className="ml-auto text-muted-foreground hover:text-foreground [&_svg]:size-3.5"
          >
            <Trash2 />
          </button>
        )}
      </div>
      <div className="flex gap-0.5 rounded-[5px] bg-muted/50 p-0.5 text-[11px]">
        {(['folder', 'session'] as const).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => setKind(option)}
            className={cn(
              'flex-1 rounded-[4px] py-0.5',
              kind === option
                ? 'bg-background font-medium shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {option === 'folder' ? 'Folder' : 'Claude session'}
          </button>
        ))}
      </div>
      {kind === 'session' && (
        <SessionField
          host={source.host}
          value={source.session}
          disabled={blocked}
          onPick={(session) => onChange({ session })}
        />
      )}
      {kind === 'folder' && (
        <div className="flex items-center gap-1">
          <input
            className={inputClass}
            value={source.path}
            onChange={(e) => onChange({ path: e.target.value, files: [] })}
            placeholder={isLocalHost(source.host) ? '~/experiments/run-3' : '~/exp (on the host)'}
          />
          <Button
            size="xs"
            variant="ghost"
            disabled={blocked}
            onClick={() => setBrowsing((b) => !b)}
            title="Browse folders"
          >
            {browsing ? <ChevronUp className="size-3.5" /> : <FolderOpen className="size-3.5" />}
          </Button>
        </div>
      )}
      {kind === 'folder' && browsing && !blocked && (
        <FolderBrowser
          host={source.host}
          start={source.path || '~'}
          ticked={source.files}
          onPick={(path, files) => {
            onChange({ path, files });
            setBrowsing(false);
          }}
        />
      )}
      {source.files.length > 0 && (
        <p className="truncate text-[10.5px] text-muted-foreground" title={source.files.join(', ')}>
          Files: {source.files.join(', ')}
        </p>
      )}
      <input
        className={inputClass}
        value={source.fetch}
        onChange={(e) => onChange({ fetch: e.target.value })}
        placeholder="What to take from it (optional)"
      />
      {status?.hint && (
        <p className="text-[10.5px] leading-snug text-amber-600 dark:text-amber-400">
          {status.hint}
        </p>
      )}
    </div>
  );
}

const WARN = 'text-amber-600 dark:text-amber-400';

const BADGE: Record<HostStatus['state'], { label: string; className: string; retry: boolean }> = {
  checking: { label: 'checking…', className: 'text-muted-foreground', retry: false },
  ready: { label: 'ready', className: 'text-emerald-600 dark:text-emerald-400', retry: false },
  'needs-login': { label: 'needs login', className: WARN, retry: true },
  unreachable: { label: 'unreachable', className: WARN, retry: true },
  unsupported: { label: 'unsupported', className: WARN, retry: false },
};

function HostBadge({ status }: { status: HostStatus | undefined }) {
  if (!status) return null;
  const badge = BADGE[status.state];
  return (
    <span title={status.error} className={cn('shrink-0 text-[10.5px]', badge.className)}>
      ● {badge.label}
    </span>
  );
}
