import { ChevronUp, FolderOpen, Plus, RotateCw, Trash2 } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { checkHost, fetchBrief, fetchSshHosts, type HostStatus } from '@/lib/agent/story';
import { cn } from '@/lib/utils';
import {
  type BriefField,
  type BriefSource,
  emptyBrief,
  emptySource,
  inputToStamp,
  isLocalHost,
  LOCAL_HOST,
  mergeBrief,
  missingBriefFields,
  readyByFor,
  remoteHosts,
  type StoryBrief,
  stampToInput,
  withReadyBy,
} from '../../../agent/brief';
import type { AgentPermissionMode, AgentProviderId } from '../../../agent/types';
import { inputClass } from './brief-input';
import { FolderBrowser } from './folder-browser';
import { SessionField } from './session-picker';

export type BriefFormProps = {
  slideId: string | null;
  providerId: AgentProviderId | null;
  permissionMode: AgentPermissionMode;
  onSubmit: (brief: StoryBrief) => Promise<void>;
};

const LOCAL_STATUS: HostStatus = { state: 'ready' };

export function BriefForm({
  slideId,
  prefill,
  providerId,
  permissionMode,
  submitted,
  onSubmit,
  onCancel,
}: BriefFormProps & {
  prefill?: Partial<StoryBrief>;
  submitted?: boolean;
  onCancel?: () => void;
}) {
  const [brief, setBrief] = useState<StoryBrief>(() =>
    withReadyBy(mergeBrief({ ...emptyBrief(), sources: [emptySource()] }, prefill ?? {})),
  );
  const [hosts, setHosts] = useState<string[]>([]);
  const [hostStatus, setHostStatus] = useState<Record<string, HostStatus>>({});
  const [showMissing, setShowMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once per deck; prefill comes from the same reply
  useEffect(() => {
    let live = true;
    void fetchSshHosts()
      .then((list) => live && setHosts(list))
      .catch(() => {});
    if (slideId) {
      void fetchBrief(slideId)
        .then((r) => {
          if (!live || !r.exists) return;
          const base = r.brief.sources.length ? r.brief : { ...r.brief, sources: [emptySource()] };
          setBrief(withReadyBy(mergeBrief(base, prefill ?? {})));
        })
        .catch(() => {});
    }
    return () => {
      live = false;
    };
  }, [slideId]);

  const sources = brief.sources;
  const remote = useMemo(() => remoteHosts({ sources }), [sources]);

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

  const set = <K extends keyof StoryBrief>(key: K, value: StoryBrief[K]) =>
    setBrief((prev) => ({ ...prev, [key]: value }));
  const setReport = (value: string) =>
    setBrief((prev) => {
      const autoReady = !prev.readyBy || prev.readyBy === readyByFor(prev.report);
      return { ...prev, report: value, readyBy: autoReady ? readyByFor(value) : prev.readyBy };
    });
  const setSource = (index: number, patch: Partial<BriefSource>) =>
    setBrief((prev) => ({
      ...prev,
      sources: prev.sources.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    }));

  const missing = missingBriefFields(brief);
  const flag = (field: BriefField) => showMissing && missing.includes(field);
  const codexNeedsFullAccess =
    providerId === 'codex' && remote.length > 0 && permissionMode !== 'fullAccess';

  if (submitted) {
    return (
      <p className="text-[11.5px] leading-5 text-muted-foreground">
        Brief sent · <span className="text-foreground/80">{brief.topic || 'story deck'}</span>
      </p>
    );
  }

  const submit = async () => {
    if (missing.length) {
      setShowMissing(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(brief);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-[8px] border border-hairline bg-background px-3 pt-3 pb-2.5">
      <h3 className="text-[12.5px] font-medium">Story deck brief</h3>
      <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
        The agent plans the story, gathers the assets from your sources and builds the deck.
      </p>
      <div className="mt-3 flex flex-col gap-2.5">
        <Field label="Topic" required invalid={flag('topic')}>
          <input
            className={inputClass}
            aria-invalid={flag('topic')}
            value={brief.topic}
            onChange={(e) => set('topic', e.target.value)}
            placeholder="What the talk is about"
          />
        </Field>
        <Field label="Audience" required invalid={flag('audience')}>
          <input
            className={inputClass}
            aria-invalid={flag('audience')}
            value={brief.audience}
            onChange={(e) => set('audience', e.target.value)}
            placeholder="Who listens, and what they already know"
          />
        </Field>
        <div className="flex flex-col gap-2.5">
          <Field label="Report time" required invalid={flag('report')}>
            <input
              type="datetime-local"
              className={inputClass}
              aria-invalid={flag('report')}
              value={stampToInput(brief.report)}
              onChange={(e) => setReport(inputToStamp(e.target.value))}
            />
          </Field>
          <Field label="Ready by">
            <input
              type="datetime-local"
              className={inputClass}
              value={stampToInput(brief.readyBy)}
              onChange={(e) => set('readyBy', inputToStamp(e.target.value))}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Length">
            <input
              className={inputClass}
              value={brief.length}
              onChange={(e) => set('length', e.target.value)}
              placeholder="20 min"
            />
          </Field>
          <Field label="Theme">
            <input
              className={inputClass}
              value={brief.theme}
              onChange={(e) => set('theme', e.target.value)}
              placeholder="none"
            />
          </Field>
        </div>
        <Field label="Draft structure">
          <textarea
            rows={3}
            className={cn(inputClass, 'h-auto resize-y py-1.5 leading-snug')}
            value={brief.structure}
            onChange={(e) => set('structure', e.target.value)}
            placeholder="Sections in any form (optional)"
          />
        </Field>

        <Field label="Sources" required invalid={flag('sources')}>
          <div className="flex flex-col gap-2">
            {brief.sources.map((source, index) => (
              <SourceRow
                // biome-ignore lint/suspicious/noArrayIndexKey: rows have no identity besides their position
                key={index}
                source={source}
                hosts={hosts}
                status={isLocalHost(source.host) ? LOCAL_STATUS : hostStatus[source.host]}
                onRetry={() => runCheck(source.host, true)}
                onChange={(patch) => setSource(index, patch)}
                onRemove={
                  brief.sources.length > 1
                    ? () =>
                        set(
                          'sources',
                          brief.sources.filter((_, i) => i !== index),
                        )
                    : undefined
                }
              />
            ))}
            <button
              type="button"
              onClick={() => set('sources', [...brief.sources, emptySource()])}
              className="inline-flex w-fit items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground [&_svg]:size-3"
            >
              <Plus /> Add source
            </button>
          </div>
        </Field>

        <Field label="Previous decks">
          <input
            className={inputClass}
            value={brief.previousDecks}
            onChange={(e) => set('previousDecks', e.target.value)}
            placeholder="slides/old-talk, ~/talks/q3.pdf (optional)"
          />
        </Field>
        <label className="flex items-center gap-2 text-[11.5px]">
          <input
            type="checkbox"
            checked={brief.review}
            onChange={(e) => set('review', e.target.checked)}
          />
          Review the plan before producing assets
        </label>
      </div>

      {codexNeedsFullAccess && (
        <p className="mt-2.5 text-[11px] leading-snug text-amber-600 dark:text-amber-400">
          Codex can only reach SSH sources in Full Access mode.
        </p>
      )}
      {!slideId && (
        <p className="mt-2.5 text-[11px] leading-snug text-muted-foreground">
          Open or create a deck first: the brief is saved inside it.
        </p>
      )}
      {error && <p className="mt-2.5 text-[11px] leading-snug text-destructive">{error}</p>}
      <div className="mt-3 flex justify-end gap-1">
        {onCancel && (
          <Button size="xs" variant="ghost" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button size="xs" disabled={busy || !slideId} onClick={() => void submit()}>
          Start slide-plan
        </Button>
      </div>
    </div>
  );
}

function Field({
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
          <option value={LOCAL_HOST}>Local (this Mac)</option>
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
            aria-label="Check the connection again"
            title="Check the connection again"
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
            placeholder={isLocalHost(source.host) ? '~/experiments/run-3' : '~/exp (on the server)'}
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
