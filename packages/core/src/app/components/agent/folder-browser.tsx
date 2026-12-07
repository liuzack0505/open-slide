import { CornerLeftUp, Folder } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cachedListing, joinPath, listFolder } from '@/lib/agent/story';
import type { FolderEntry, FolderListing } from '../../../agent/types';

const entryToken = (entry: FolderEntry) => (entry.dir ? `${entry.name}/` : entry.name);

export function FolderBrowser({
  host,
  start,
  ticked,
  onPick,
}: {
  host: string;
  start: string;
  ticked: string[];
  onPick: (path: string, files: string[]) => void;
}) {
  const [target, setTarget] = useState(start);
  const [listing, setListing] = useState<FolderListing | null>(null);
  const [picked, setPicked] = useState<string[]>(ticked);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let live = true;
    const cached = cachedListing(host, target);
    if (cached) setListing(cached);
    // A cached folder shows at once; the fetch still runs to refresh it and to
    // prefetch the next level down.
    setLoading(!cached);
    void listFolder(host, target)
      .then((r) => {
        if (live && !(cached && r.error)) setListing(r);
      })
      .catch((err: Error) => {
        if (live && !cached) setListing({ path: target, entries: [], error: err.message });
      })
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [host, target]);

  const here = listing?.path || target;
  const open = (name: string) => {
    setPicked([]);
    setTarget(joinPath(here, name));
  };
  const up = () => {
    setPicked([]);
    setTarget(here.replace(/\/[^/]+\/?$/, '') || '/');
  };
  const toggle = (name: string) =>
    setPicked((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]));

  return (
    <div className="rounded-[5px] border border-hairline bg-muted/30">
      <div className="flex items-center gap-1 border-b border-hairline px-1.5 py-1">
        <button
          type="button"
          aria-label="Up one folder"
          onClick={up}
          className="text-muted-foreground hover:text-foreground [&_svg]:size-3.5"
        >
          <CornerLeftUp />
        </button>
        <span className="min-w-0 flex-1 truncate font-mono text-[10.5px]" title={here}>
          {here}
        </span>
      </div>
      <ul className="max-h-44 overflow-y-auto py-0.5">
        {loading && <li className="px-2 py-1 text-[11px] text-muted-foreground">Loading…</li>}
        {!loading && listing?.error && (
          <li className="px-2 py-1 text-[11px] text-destructive">{listing.error}</li>
        )}
        {!loading &&
          listing?.entries.map((entry) => (
            <li key={entry.name} className="flex items-center gap-1.5 px-2 py-0.5 hover:bg-muted">
              <input
                type="checkbox"
                aria-label={`Fetch ${entry.name}`}
                checked={picked.includes(entryToken(entry))}
                onChange={() => toggle(entryToken(entry))}
              />
              {entry.dir ? (
                <button
                  type="button"
                  onClick={() => open(entry.name)}
                  className="flex min-w-0 items-center gap-1 text-left text-[11.5px] hover:underline [&_svg]:size-3 [&_svg]:shrink-0"
                >
                  <Folder className="text-muted-foreground" />
                  <span className="truncate">{entry.name}</span>
                </button>
              ) : (
                <span className="truncate text-[11.5px] text-foreground/80">{entry.name}</span>
              )}
            </li>
          ))}
      </ul>
      <div className="flex items-center justify-end gap-1 border-t border-hairline px-1.5 py-1">
        <span className="mr-auto text-[10.5px] text-muted-foreground">
          {picked.length
            ? `${picked.length} ticked`
            : 'Tick what to fetch, or use the whole folder'}
        </span>
        <Button size="xs" disabled={loading} onClick={() => onPick(here, picked)}>
          Use this folder
        </Button>
      </div>
    </div>
  );
}
