import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { fetchBrief } from '@/lib/agent/story';
import { cn } from '@/lib/utils';
import { type BriefSource, isFilledSource, remoteHosts } from '../../../agent/brief';
import type { PatchRequest } from '../../../agent/prompt';
import type { AgentPermissionMode, AgentProviderId } from '../../../agent/types';
import { inputClass } from './brief-input';
import { Field, SourceList } from './source-list';

const sourceLabel = (s: BriefSource) => `${s.host}:${s.session ? `session=${s.session}` : s.path}`;

export function PatchForm({
  slideId,
  providerId,
  permissionMode,
  onSubmit,
  onCancel,
}: {
  slideId: string;
  providerId: AgentProviderId | null;
  permissionMode: AgentPermissionMode;
  onSubmit: (patch: PatchRequest) => Promise<void>;
  onCancel: () => void;
}) {
  const [change, setChange] = useState('');
  const [structure, setStructure] = useState('');
  const [sources, setSources] = useState<BriefSource[]>([]);
  const [plan, setPlan] = useState<{ sections: string[]; sources: BriefSource[] } | null>(null);
  const [showMissing, setShowMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notReady, setNotReady] = useState<string[]>([]);

  useEffect(() => {
    let live = true;
    void fetchBrief(slideId)
      .then((r) => live && setPlan({ sections: r.sections, sources: r.brief.sources }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [slideId]);

  const remote = useMemo(() => remoteHosts({ sources }), [sources]);
  const missing = !change.trim() && !structure.trim();
  const codexNeedsFullAccess =
    providerId === 'codex' && remote.length > 0 && permissionMode !== 'fullAccess';

  const submit = async () => {
    if (missing) {
      setShowMissing(true);
      return;
    }
    if (notReady.length) {
      setError(
        `${notReady.join(', ')} ${notReady.length > 1 ? 'are' : 'is'} not ready. Do what its source row says and check again, or remove the source.`,
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ change, structure, sources: sources.filter(isFilledSource) });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-[8px] border border-hairline bg-background px-3 pt-3 pb-2.5">
      <h3 className="text-[12.5px] font-medium">Patch the plan</h3>
      <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
        The agent changes the plan, gathers what the patch needs from the sources and updates only
        the pages it touches.
      </p>
      <div className="mt-3 flex flex-col gap-2.5">
        <Field label="What to patch" required invalid={showMissing && missing}>
          <textarea
            rows={3}
            className={cn(inputClass, 'h-auto resize-y py-1.5 leading-snug')}
            aria-invalid={showMissing && missing}
            value={change}
            onChange={(e) => setChange(e.target.value)}
            placeholder="Add a Failure cases section after Results, or change a slide"
          />
        </Field>
        <Field label="Draft structure">
          {plan && plan.sections.length > 0 && (
            <p className="text-[10.5px] leading-snug text-muted-foreground">
              Now: {plan.sections.join(' · ')}
            </p>
          )}
          <textarea
            rows={3}
            className={cn(inputClass, 'h-auto resize-y py-1.5 leading-snug')}
            value={structure}
            onChange={(e) => setStructure(e.target.value)}
            placeholder="The new part only, in any form (optional)"
          />
        </Field>
        <Field label="Sources">
          {plan && plan.sources.length > 0 && (
            <ul className="flex flex-col gap-0.5 text-[10.5px] text-muted-foreground">
              {plan.sources.map((s) => (
                <li key={sourceLabel(s)} className="truncate" title={sourceLabel(s)}>
                  {sourceLabel(s)}
                </li>
              ))}
            </ul>
          )}
          <SourceList sources={sources} onChange={setSources} onNotReady={setNotReady} removeLast />
        </Field>
      </div>

      {codexNeedsFullAccess && (
        <p className="mt-2.5 text-[11px] leading-snug text-amber-600 dark:text-amber-400">
          Codex can only reach SSH sources in Full Access mode.
        </p>
      )}
      {error && <p className="mt-2.5 text-[11px] leading-snug text-destructive">{error}</p>}
      <div className="mt-3 flex justify-end gap-1">
        <Button size="xs" variant="ghost" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button size="xs" disabled={busy} onClick={() => void submit()}>
          Start slide-patch
        </Button>
      </div>
    </div>
  );
}
