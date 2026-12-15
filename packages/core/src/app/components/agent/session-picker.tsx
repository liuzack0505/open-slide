import { ChevronUp, History } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cachedSessions, fetchSessions } from '@/lib/agent/story';
import { formatSize, relativeTime } from '@/lib/format';
import { useLocale } from '@/lib/use-locale';
import { cn } from '@/lib/utils';
import type { ClaudeSession } from '../../../agent/types';
import { inputClass } from './brief-input';

const SESSION_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const sessionLabel = (s: ClaudeSession) => s.title || 'Untitled session';

export function SessionField({
  host,
  value,
  disabled,
  onPick,
}: {
  host: string;
  value: string;
  disabled: boolean;
  onPick: (session: string) => void;
}) {
  const [open, setOpen] = useState(!value);
  const [query, setQuery] = useState('');
  const [sessions, setSessions] = useState<ClaudeSession[] | null>(
    () => cachedSessions(host) ?? null,
  );
  const [error, setError] = useState<string | null>(null);
  const t = useLocale();

  useEffect(() => {
    if (disabled) return;
    let live = true;
    setSessions(cachedSessions(host) ?? null);
    setError(null);
    void fetchSessions(host)
      .then((r) => {
        if (!live) return;
        if (r.error) setError(r.error);
        else setSessions(r.sessions);
      })
      .catch((err: Error) => live && setError(err.message));
    return () => {
      live = false;
    };
  }, [host, disabled]);

  const picked = sessions?.find((s) => s.id === value);
  const q = query.trim().toLowerCase();
  const shown = (sessions ?? []).filter(
    (s) => !q || [s.id, s.title, s.cwd].some((field) => field?.toLowerCase().includes(q)),
  );
  const pastedId = SESSION_ID_RE.test(query.trim()) && !shown.some((s) => s.id === query.trim());

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1">
        <div
          className="min-w-0 flex-1 truncate text-[11.5px]"
          title={picked ? `${picked.id}\n${picked.cwd ?? ''}` : value}
        >
          {value ? (
            <>
              {picked ? sessionLabel(picked) : value}
              {picked?.cwd && <span className="text-muted-foreground"> · {picked.cwd}</span>}
            </>
          ) : (
            <span className="text-muted-foreground">No Claude session picked</span>
          )}
        </div>
        <Button
          size="xs"
          variant="ghost"
          disabled={disabled}
          onClick={() => setOpen((o) => !o)}
          title="Pick a Claude session"
        >
          {open ? <ChevronUp className="size-3.5" /> : <History className="size-3.5" />}
        </Button>
      </div>
      {open && !disabled && (
        <div className="rounded-[5px] border border-hairline bg-muted/30">
          <input
            className={cn(
              inputClass,
              'rounded-none border-0 border-b border-hairline bg-transparent',
            )}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or folder, or paste a Claude session id"
          />
          <ul className="max-h-48 overflow-y-auto py-0.5">
            {!sessions && !error && (
              <li className="px-2 py-1 text-[11px] text-muted-foreground">
                Loading Claude sessions…
              </li>
            )}
            {error && <li className="px-2 py-1 text-[11px] text-destructive">{error}</li>}
            {sessions && shown.length === 0 && !pastedId && (
              <li className="px-2 py-1 text-[11px] text-muted-foreground">
                No Claude sessions found
              </li>
            )}
            {pastedId && (
              <li>
                <button
                  type="button"
                  onClick={() => {
                    onPick(query.trim());
                    setOpen(false);
                  }}
                  className="w-full px-2 py-1 text-left text-[11.5px] hover:bg-muted"
                >
                  Use Claude session id <span className="font-mono">{query.trim()}</span>
                </button>
              </li>
            )}
            {shown.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => {
                    onPick(s.id);
                    setOpen(false);
                  }}
                  className={cn(
                    'flex w-full flex-col px-2 py-1 text-left hover:bg-muted',
                    s.id === value && 'bg-muted',
                  )}
                >
                  <span className="truncate text-[11.5px]">{sessionLabel(s)}</span>
                  <span className="truncate text-[10.5px] text-muted-foreground">
                    {s.cwd ?? 'unknown folder'} · {relativeTime(s.modified, t.id, Date.now())} ·{' '}
                    {formatSize(s.size)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
