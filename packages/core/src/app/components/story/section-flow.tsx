import { ArrowRight, Hammer, MessageSquare, Pencil, Trash2, Workflow } from 'lucide-react';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useInspector } from '@/components/inspector/inspector-provider';
import { Button } from '@/components/ui/button';
import {
  addPlanComment,
  type PlanView,
  removePlanComment,
  updatePlanComment,
} from '@/lib/agent/story';
import { requestAgent, useAgentSessions } from '@/lib/agent/use-agent';
import { cn, pad2 } from '@/lib/utils';
import { PLAN_COMMENT_MAX, type PlanComment } from '../../../agent/plan-comments';
import {
  countBridges,
  type PlanPick,
  type PlanSection,
  type PlanSlide,
} from '../../../agent/plan-structure';
import { START_BUILDING_PROMPT } from '../../../agent/prompt';

type Kind = 'bridge' | 'new' | 'plain';
type Marked = Exclude<Kind, 'plain'>;

const samePick = (a: PlanPick | null, b: PlanPick) =>
  a !== null && a.section === b.section && a.slide === b.slide;

const KIND_CARD: Record<Kind, string> = {
  bridge: 'border-amber-500/50 bg-amber-500/[0.07]',
  new: 'border-sky-500/50 bg-sky-500/[0.07]',
  plain: 'border-border bg-card',
};

const KIND_ROW: Record<Kind, string> = {
  bridge: 'bg-amber-500/10',
  new: 'bg-sky-500/10',
  plain: '',
};

const KIND_BADGE: Record<Marked, string> = {
  bridge: 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300',
  new: 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300',
};

const KIND_LABEL: Record<Marked, string> = { bridge: 'Bridge', new: 'New' };

const PICKABLE =
  'block min-w-0 flex-1 cursor-pointer text-left outline-none transition-colors hover:bg-foreground/[0.05] focus-visible:ring-2 focus-visible:ring-ring/40';

export function SectionFlow({
  slideId,
  plan,
  pick,
  onPick,
}: {
  slideId: string;
  plan: PlanView | undefined;
  pick: PlanPick | null;
  onPick: (pick: PlanPick | null) => void;
}) {
  const { sessions } = useAgentSessions();
  const busy = sessions.some((s) => s.slideId === slideId && s.status === 'running');
  const { commentMode, setMode, exitCommentMode } = useInspector();
  const [noteFor, setNoteFor] = useState<PlanPick | null>(null);
  const review = plan?.review ?? null;
  // Colors belong to a review: outside one every module looks the same, and
  // only a patch under review tells its own parts from the rest.
  const kindOf = (item: PlanSection | PlanSlide): Kind => {
    if (!review) return 'plain';
    if (item.bridge !== null) return 'bridge';
    return review.patch !== null && item.patch === review.patch ? 'new' : 'plain';
  };
  const toggleNote = (target: PlanPick) => setNoteFor(samePick(noteFor, target) ? null : target);
  const onModuleClick = (target: PlanPick) => {
    if (commentMode) toggleNote(target);
    else onPick(samePick(pick, target) ? null : target);
  };
  const renderModule = (target: PlanPick, item: PlanSection | PlanSlide, label: ReactNode) => (
    <>
      <div className="flex items-start">
        <button
          type="button"
          aria-pressed={samePick(pick, target)}
          onClick={(e) => {
            e.stopPropagation();
            onModuleClick(target);
          }}
          className={cn(PICKABLE, target.slide === undefined ? 'px-3 pt-2.5 pb-2' : 'px-3 py-1')}
        >
          {label}
          {review && item.bridge && (
            <span className="mt-0.5 block text-[10.5px] leading-snug text-muted-foreground">
              The listener lacked: {item.bridge}
            </span>
          )}
        </button>
        {item.comments.length > 0 && (
          <button
            type="button"
            aria-label={`${item.comments.length} ${item.comments.length === 1 ? 'comment' : 'comments'} on ${target.slide ?? target.section}`}
            onClick={(e) => {
              e.stopPropagation();
              toggleNote(target);
            }}
            className="mt-1.5 mr-2 inline-flex h-5 shrink-0 cursor-pointer items-center gap-1 rounded-[5px] border border-brand/40 bg-brand/10 px-1 text-[10.5px] font-medium text-brand outline-none hover:bg-brand/20 focus-visible:ring-2 focus-visible:ring-ring/40 [&_svg]:size-3"
          >
            <MessageSquare />
            {item.comments.length}
          </button>
        )}
      </div>
      {samePick(noteFor, target) && (
        <NoteBox
          slideId={slideId}
          target={target}
          comments={item.comments}
          busy={busy}
          onClose={() => setNoteFor(null)}
        />
      )}
    </>
  );
  const slideCount = plan?.sections.reduce((n, s) => n + s.slides.length, 0) ?? 0;
  const bridges = plan && review ? countBridges(plan) : 0;

  let body: ReactNode;
  if (!plan) {
    body = (
      <div className="flex h-full items-center justify-center px-6 text-center text-[12.5px] text-muted-foreground">
        Loading the plan…
      </div>
    );
  } else {
    body = (
      <ol className="flex flex-wrap items-start gap-y-5 p-5">
        {plan.sections.map((section, i) => {
          const kind = kindOf(section);
          const sectionPick: PlanPick = { section: section.name };
          return (
            // The plan keeps names unique; the index keeps a broken plan from colliding keys.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            <li key={`${i}:${section.name}`} className="flex items-start">
              <div
                className={cn(
                  'w-[232px] overflow-hidden rounded-[8px] border shadow-edge',
                  KIND_CARD[kind],
                  samePick(pick, sectionPick) && 'ring-2 ring-brand',
                )}
              >
                {renderModule(
                  sectionPick,
                  section,
                  <span className="flex items-center gap-1.5">
                    <span className="folio shrink-0">{pad2(i + 1)}</span>
                    <span className="min-w-0 flex-1 truncate text-[13px] font-semibold tracking-tight">
                      {section.name}
                    </span>
                    {kind !== 'plain' && <Badge kind={kind} />}
                  </span>,
                )}
                <ul className="border-t border-hairline py-1">
                  {section.slides.length === 0 && (
                    <li className="px-3 py-1 text-[11.5px] text-muted-foreground">No slides</li>
                  )}
                  {section.slides.map((slide, j) => {
                    const slideKind = kindOf(slide);
                    const slidePick: PlanPick = { section: section.name, slide: slide.title };
                    return (
                      <li
                        // biome-ignore lint/suspicious/noArrayIndexKey: as for sections
                        key={`${j}:${slide.title}`}
                        className={cn(
                          KIND_ROW[slideKind],
                          samePick(pick, slidePick) &&
                            'bg-brand/10 shadow-[inset_2px_0_0_var(--brand)]',
                        )}
                      >
                        {renderModule(
                          slidePick,
                          slide,
                          <span className="flex items-center gap-1.5">
                            <span className="min-w-0 flex-1 truncate text-[12px]">
                              {slide.title}
                            </span>
                            {slideKind !== 'plain' && <Badge kind={slideKind} />}
                          </span>,
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
              {i < plan.sections.length - 1 && (
                <ArrowRight
                  aria-hidden
                  className="mx-1.5 mt-3 size-4 shrink-0 text-muted-foreground/60"
                />
              )}
            </li>
          );
        })}
      </ol>
    );
  }

  return (
    <section
      aria-label="Section flow"
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background md:mx-2 md:mb-2 md:rounded-[10px] md:shadow-edge md:ring-1 md:ring-foreground/[0.06]"
    >
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-hairline bg-sidebar px-3 py-2.5">
        <Workflow aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-medium">{plan?.title || 'Plan'}</p>
          {plan && (
            <p className="folio">
              {plan.sections.length} sections · {slideCount} slides
              {bridges > 0 ? ` · ${bridges} ${bridges === 1 ? 'bridge' : 'bridges'}` : ''}
            </p>
          )}
        </div>
        {review && (
          <p className="text-right text-[11.5px] leading-snug">
            <span className="font-medium text-brand">
              {review.patch === null
                ? 'Waiting for your review'
                : `Patch ${review.patch} waits for your review`}
            </span>
            <span className="block text-muted-foreground">
              Pick or comment on a section or slide to ask for a change.
            </span>
          </p>
        )}
        {plan && (
          <Button
            size="sm"
            variant={commentMode ? 'secondary' : 'outline'}
            aria-pressed={commentMode}
            title="Leave a comment on a section or slide for the agent (C)"
            onClick={() => {
              if (commentMode) exitCommentMode();
              else setMode('comment');
              setNoteFor(null);
            }}
          >
            <MessageSquare />
            Comment
          </Button>
        )}
        {review && (
          <Button
            size="sm"
            variant="brand"
            disabled={busy}
            title={
              busy
                ? 'Wait until the agent finishes its turn'
                : 'End the review: produce the assets and build the pages'
            }
            onClick={() => requestAgent({ text: START_BUILDING_PROMPT })}
          >
            <Hammer />
            Start building
          </Button>
        )}
      </div>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a click on the empty background only drops the pick, which every picked item also does from the keyboard */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: see above */}
      <div
        className={cn('min-h-0 flex-1 overflow-auto', commentMode && 'cursor-crosshair')}
        onClick={() => {
          onPick(null);
          setNoteFor(null);
        }}
      >
        {body}
      </div>
    </section>
  );
}

function Badge({ kind }: { kind: Marked }) {
  return (
    <span
      className={cn(
        'shrink-0 rounded-[4px] border px-1 py-px text-[9.5px] font-medium uppercase leading-none tracking-[0.06em]',
        KIND_BADGE[kind],
      )}
    >
      {KIND_LABEL[kind]}
    </span>
  );
}

const NOTE_ACTION =
  'flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-[4px] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-3';

function NoteInput({
  initial = '',
  label,
  placeholder,
  submitLabel,
  cancelLabel,
  busy,
  saving,
  inputRef,
  onSubmit,
  onCancel,
}: {
  initial?: string;
  label: string;
  placeholder?: string;
  submitLabel: string;
  cancelLabel: string;
  busy: boolean;
  saving: boolean;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
  onSubmit: (note: string) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  const note = text.trim();
  const ready = !busy && !saving && note !== '' && note !== initial.trim();
  const submit = async () => {
    if (ready && (await onSubmit(note))) setText(initial);
  };
  return (
    <>
      <textarea
        ref={inputRef}
        // biome-ignore lint/a11y/noAutofocus: shown by the user's own click, to type at once
        autoFocus
        rows={2}
        value={text}
        maxLength={PLAN_COMMENT_MAX}
        disabled={saving}
        onFocus={(e) => e.currentTarget.setSelectionRange(text.length, text.length)}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onCancel();
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void submit();
        }}
        aria-label={label}
        placeholder={placeholder}
        className="block w-full resize-none rounded-[6px] border border-border bg-background px-2 py-1.5 text-[11.5px] leading-snug outline-none placeholder:text-muted-foreground/70 focus-visible:border-foreground/40 focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-60"
      />
      <div className="mt-1.5 flex items-center justify-end gap-1.5">
        {busy && (
          <span className="mr-auto text-[10.5px] text-muted-foreground">
            Wait until the agent finishes.
          </span>
        )}
        <Button size="xs" variant="ghost" disabled={saving} onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button size="xs" disabled={!ready} onClick={() => void submit()}>
          {submitLabel}
        </Button>
      </div>
    </>
  );
}

function NoteBox({
  slideId,
  target,
  comments,
  busy,
  onClose,
}: {
  slideId: string;
  target: PlanPick;
  comments: PlanComment[];
  busy: boolean;
  onClose: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const run = async (work: () => Promise<void>, failed: string) => {
    setSaving(true);
    try {
      await work();
      return true;
    } catch (err) {
      toast.error(failed, { description: err instanceof Error ? err.message : undefined });
      return false;
    } finally {
      setSaving(false);
    }
  };
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = comments.find((comment) => comment.id === editingId) ?? null;
  const newNote = useRef<HTMLTextAreaElement>(null);
  // The new-note input is disabled while a save runs, so focus returns to it
  // only once the save has settled.
  const refocus = useRef(false);
  const stopEditing = () => {
    setEditingId(null);
    refocus.current = true;
  };
  useEffect(() => {
    if (!refocus.current || saving || editing) return;
    refocus.current = false;
    newNote.current?.focus();
  });
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only keeps a click inside the box from dropping the pick behind it
    // biome-ignore lint/a11y/useKeyWithClickEvents: see above
    <div
      className="cursor-default border-t border-hairline bg-background px-2.5 py-2"
      onClick={(e) => e.stopPropagation()}
    >
      {comments.map((comment) =>
        comment === editing ? (
          <div key={comment.id} className="mb-2">
            <NoteInput
              initial={comment.note}
              label="Edit comment"
              submitLabel="Save"
              cancelLabel="Cancel"
              busy={busy}
              saving={saving}
              onSubmit={async (note) => {
                const saved = await run(
                  () => updatePlanComment(slideId, comment.id, note),
                  "Couldn't update the comment",
                );
                if (saved) stopEditing();
                return saved;
              }}
              onCancel={stopEditing}
            />
          </div>
        ) : (
          <div key={comment.id} className="mb-1.5 flex items-start gap-0.5">
            <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-[11.5px] leading-snug">
              {comment.note}
            </p>
            <button
              type="button"
              aria-label="Edit comment"
              disabled={saving || busy || editing !== null}
              onClick={() => setEditingId(comment.id)}
              className={NOTE_ACTION}
            >
              <Pencil />
            </button>
            <button
              type="button"
              aria-label="Delete comment"
              disabled={saving || busy}
              onClick={() =>
                run(() => removePlanComment(slideId, comment.id), "Couldn't delete the comment")
              }
              className={NOTE_ACTION}
            >
              <Trash2 />
            </button>
          </div>
        ),
      )}
      <NoteInput
        inputRef={newNote}
        label="Comment for the agent"
        placeholder="Describe a change for the agent…"
        submitLabel="Post"
        cancelLabel="Close"
        busy={busy}
        saving={saving}
        onSubmit={(note) =>
          run(() => addPlanComment(slideId, target, note), "Couldn't add the comment")
        }
        onCancel={onClose}
      />
    </div>
  );
}
