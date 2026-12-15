import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  type BriefField,
  emptyBrief,
  emptySource,
  inputToStamp,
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
import { Field, SourceList } from './source-list';

export type BriefFormProps = {
  slideId: string | null;
  providerId: AgentProviderId | null;
  permissionMode: AgentPermissionMode;
  onSubmit: (brief: StoryBrief) => Promise<void>;
};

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
  const [showMissing, setShowMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notReady, setNotReady] = useState<string[]>([]);

  const remote = useMemo(() => remoteHosts({ sources: brief.sources }), [brief.sources]);

  const set = <K extends keyof StoryBrief>(key: K, value: StoryBrief[K]) =>
    setBrief((prev) => ({ ...prev, [key]: value }));
  const setReport = (value: string) =>
    setBrief((prev) => {
      const autoReady = !prev.readyBy || prev.readyBy === readyByFor(prev.report);
      return { ...prev, report: value, readyBy: autoReady ? readyByFor(value) : prev.readyBy };
    });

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
    if (notReady.length) {
      setError(
        `${notReady.join(', ')} ${notReady.length > 1 ? 'are' : 'is'} not ready. Do what its source row says and check again, or remove the source.`,
      );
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
          <SourceList
            sources={brief.sources}
            onChange={(next) => set('sources', next)}
            onNotReady={setNotReady}
          />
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
