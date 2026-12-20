import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  CommentCountLabel,
  CommentPin,
  Composer,
  IslandHint,
  pinRect,
  type ScreenRect,
} from '@/components/inspector/comment-layer';
import { useInspector } from '@/components/inspector/inspector-provider';
import {
  addPlanComment,
  type PlanView,
  removePlanComment,
  updatePlanComment,
} from '@/lib/agent/story';
import { requestAgent, useAgentStatus } from '@/lib/agent/use-agent';
import { COMMENT_CURSOR } from '@/lib/inspector/freeze-motion';
import { isTypingTarget } from '@/lib/keys';
import { format, useLocale } from '@/lib/use-locale';
import type { PlanComment } from '../../../agent/plan-comments';
import { countPlanComments, type PlanPick, pickLabel } from '../../../agent/plan-structure';
import { applyCommentsPrompt } from '../../../agent/prompt';

export const sectionTargetKey = (section: number) => `${section}`;
export const slideTargetKey = (section: number, slide: number) => `${section}:${slide}`;

type Target = { key: string; pick: PlanPick; comments: PlanComment[] };

type Layout = { width: number; height: number; frames: Record<string, ScreenRect> };

const failed = (prefix: string, err: unknown) =>
  toast.error(`${prefix} ${String((err as Error).message ?? err)}`);

const EMPTY_LAYOUT: Layout = { width: 0, height: 0, frames: {} };
const PIN_STEP = 18;

const CURSOR_CSS = `
[data-plan-flow], [data-plan-flow] *:not([data-inspector-ui], [data-inspector-ui] *) {
  cursor: ${COMMENT_CURSOR} !important;
}
`;

// The comment mode of a page, over the section flow: the same cursor, hover
// frame, composer, pins and hint, with a section or slide as the target.
export function PlanCommentLayer({ slideId, plan }: { slideId: string; plan: PlanView }) {
  const { commentMode, exitCommentMode } = useInspector();
  const t = useLocale();
  const overlayRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [draftKey, setDraftKey] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [layout, setLayout] = useState<Layout>(EMPTY_LAYOUT);

  const targets = useMemo<Target[]>(
    () =>
      plan.sections.flatMap((section, i) => [
        { key: sectionTargetKey(i), pick: { section: section.name }, comments: section.comments },
        ...section.slides.map((slide, j) => ({
          key: slideTargetKey(i, j),
          pick: { section: section.name, slide: slide.title },
          comments: slide.comments,
        })),
      ]),
    [plan],
  );
  const draft = targets.find((target) => target.key === draftKey) ?? null;

  useEffect(() => {
    if (commentMode) return;
    setHover(null);
    setDraftKey(null);
    setOpenId(null);
    setHoverId(null);
  }, [commentMode]);

  useLayoutEffect(() => {
    if (!commentMode) return;
    const overlay = overlayRef.current;
    const host = overlay?.parentElement;
    if (!overlay || !host) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const origin = overlay.getBoundingClientRect();
      const frames: Record<string, ScreenRect> = {};
      for (const { key } of targets) {
        const box = host
          .querySelector<HTMLElement>(`[data-plan-target="${key}"]`)
          ?.getBoundingClientRect();
        if (!box) continue;
        frames[key] = {
          left: box.left - origin.left,
          top: box.top - origin.top,
          width: box.width,
          height: box.height,
        };
      }
      const next = { width: origin.width, height: origin.height, frames };
      setLayout((previous) =>
        JSON.stringify(previous) === JSON.stringify(next) ? previous : next,
      );
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    const resize = new ResizeObserver(schedule);
    resize.observe(host);
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(raf);
      resize.disconnect();
      window.removeEventListener('resize', schedule);
    };
  }, [commentMode, targets]);

  useEffect(() => {
    if (!commentMode) return;
    const host = overlayRef.current?.parentElement;
    if (!host) return;
    const keyAt = (event: Event): string | null | undefined => {
      if (!(event.target instanceof Element)) return undefined;
      if (event.target.closest('[data-inspector-ui]')) return undefined;
      return event.target.closest<HTMLElement>('[data-plan-target]')?.dataset.planTarget ?? null;
    };
    const onMove = (event: PointerEvent) => setHover(keyAt(event) ?? null);
    const onLeave = () => setHover(null);
    const onClick = (event: MouseEvent) => {
      const key = keyAt(event);
      if (key === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      setOpenId(null);
      setDraftKey(key);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return;
      if (isTypingTarget(event.target) && !overlayRef.current?.contains(event.target as Node))
        return;
      if (
        event.target instanceof Element &&
        event.target.closest('[role="dialog"], [role="menu"], [role="listbox"]')
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (draftKey) setDraftKey(null);
      else if (openId) setOpenId(null);
      else exitCommentMode();
    };
    host.addEventListener('pointermove', onMove);
    host.addEventListener('pointerleave', onLeave);
    host.addEventListener('click', onClick, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
      host.removeEventListener('click', onClick, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [commentMode, draftKey, openId, exitCommentMode]);

  const submit = useCallback(
    async (text: string) => {
      if (!draft) return;
      try {
        await addPlanComment(slideId, draft.pick, text);
        setDraftKey(null);
      } catch (err) {
        failed(t.inspector.commentAddFailed, err);
      }
    },
    [draft, slideId, t],
  );

  if (!commentMode) return null;

  const bounds = { width: layout.width, height: layout.height };
  const hoverFrame = hover ? layout.frames[hover] : null;
  const draftFrame = draft ? layout.frames[draft.key] : null;

  return (
    <div
      ref={overlayRef}
      data-inspector-ui
      data-comment-layer
      className="pointer-events-none absolute inset-0 z-30 select-none"
    >
      <style>{CURSOR_CSS}</style>
      {hoverFrame && !draft && (
        <div className="absolute border border-dashed border-brand/70" style={hoverFrame} />
      )}
      {targets.map((target) => {
        const frame = layout.frames[target.key];
        if (!frame) return null;
        const corner = pinRect(frame);
        return target.comments.map((comment, n) => {
          const open = openId === comment.id;
          return (
            <CommentPin
              key={comment.id}
              id={comment.id}
              note={comment.note}
              meta={pickLabel(target.pick)}
              frame={frame}
              region={false}
              // Comments on one section or slide share its corner, so each
              // later pin steps left to stay reachable.
              anchor={{ ...corner, left: corner.left - n * PIN_STEP }}
              bounds={bounds}
              open={open}
              hovered={hoverId === comment.id}
              onToggle={() => {
                setDraftKey(null);
                setOpenId(open ? null : comment.id);
              }}
              onHover={(hovering) => setHoverId(hovering ? comment.id : null)}
              onSave={async (text) => {
                try {
                  await updatePlanComment(slideId, comment.id, text);
                  setOpenId(null);
                } catch (err) {
                  failed(t.inspector.commentUpdateFailed, err);
                }
              }}
              onRemove={() => {
                removePlanComment(slideId, comment.id).then(
                  () => setOpenId((current) => (current === comment.id ? null : current)),
                  (err) => toast.error(String((err as Error).message ?? err)),
                );
              }}
            />
          );
        });
      })}
      {draft && draftFrame && (
        <Composer
          key={draft.key}
          frame={draftFrame}
          region={false}
          anchor={pinRect(draftFrame)}
          bounds={bounds}
          onSubmit={submit}
        />
      )}
    </div>
  );
}

export function PlanCommentHint({ slideId, plan }: { slideId: string; plan: PlanView }) {
  const { commentMode } = useInspector();
  const t = useLocale();
  const agent = useAgentStatus();
  if (!commentMode) return null;
  const count = countPlanComments(plan);
  return (
    <div
      data-inspector-ui
      className="pointer-events-none absolute inset-x-0 bottom-3 z-30 flex justify-center"
    >
      <IslandHint
        contentKey={count === 0 ? 'empty' : agent.connected ? 'count-agent' : 'count'}
        tone="default"
      >
        {count === 0 ? (
          'Click a section or slide to leave a comment.'
        ) : agent.connected ? (
          <>
            <CommentCountLabel count={count} />
            <span aria-hidden className="mx-1.5">
              ·
            </span>
            <button
              type="button"
              className="pointer-events-auto rounded-[4px] px-1 py-0.5 font-medium text-brand outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/30"
              onClick={() => requestAgent({ text: applyCommentsPrompt(slideId, count) })}
            >
              {format(t.agent.applyCommentsWith, { provider: agent.providerName ?? '' })}
            </button>
          </>
        ) : (
          <>
            <CommentCountLabel count={count} />
            <span aria-hidden className="mx-1.5">
              ·
            </span>
            {t.inspector.commentsApplyHintPrefix}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-foreground">
              /apply-comments
            </code>
            {t.inspector.commentsApplyHintSuffix}
          </>
        )}
      </IslandHint>
    </div>
  );
}

export function PlanCommentCount({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute -top-1.5 -right-1.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-brand px-1 font-mono text-[9px] font-semibold leading-none text-brand-foreground nums"
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}
