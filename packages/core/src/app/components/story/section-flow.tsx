import { ArrowRight, Hammer, MessageSquare, Workflow } from 'lucide-react';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { useInspector } from '@/components/inspector/inspector-provider';
import { Button } from '@/components/ui/button';
import type { PlanView } from '@/lib/agent/story';
import { requestAgent, useAgentSessions } from '@/lib/agent/use-agent';
import { cn, pad2 } from '@/lib/utils';
import {
  countBridges,
  countPlanComments,
  type PlanPick,
  type PlanSection,
  type PlanSlide,
} from '../../../agent/plan-structure';
import { START_BUILDING_PROMPT } from '../../../agent/prompt';
import {
  PlanCommentCount,
  PlanCommentHint,
  PlanCommentLayer,
  sectionTargetKey,
  slideTargetKey,
} from './plan-comment-layer';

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
  'block w-full min-w-0 cursor-pointer text-left outline-none transition-colors hover:bg-foreground/[0.05] focus-visible:ring-2 focus-visible:ring-ring/40';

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
  const review = plan?.review ?? null;
  // Colors belong to a review: outside one every module looks the same, and
  // only a patch under review tells its own parts from the rest.
  const kindOf = (item: PlanSection | PlanSlide): Kind => {
    if (!review) return 'plain';
    if (item.bridge !== null) return 'bridge';
    return review.patch !== null && item.patch === review.patch ? 'new' : 'plain';
  };
  const renderModule = (target: PlanPick, item: PlanSection | PlanSlide, label: ReactNode) => (
    <button
      type="button"
      aria-pressed={samePick(pick, target)}
      onClick={(e) => {
        e.stopPropagation();
        onPick(samePick(pick, target) ? null : target);
      }}
      className={cn(PICKABLE, target.slide === undefined ? 'px-3 pt-2.5 pb-2' : 'px-3 py-1')}
    >
      {label}
      {review && item.bridge && (
        <span className="mt-0.5 block w-0 min-w-full text-[10.5px] leading-snug text-muted-foreground">
          The listener lacked: {item.bridge}
        </span>
      )}
    </button>
  );
  // Every card takes the width of the widest one, so the cards line up when
  // the flow wraps onto more rows.
  const listRef = useRef<HTMLOListElement>(null);
  const [cardWidth, setCardWidth] = useState<number | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again when the plan's titles change
  useLayoutEffect(() => {
    const cards = listRef.current?.querySelectorAll<HTMLElement>('[data-section-card]');
    if (!cards?.length) return;
    let widest = 0;
    for (const card of cards) {
      const applied = card.style.width;
      card.style.width = '';
      widest = Math.max(widest, Math.ceil(card.getBoundingClientRect().width));
      card.style.width = applied;
    }
    setCardWidth(widest);
  }, [plan]);
  const slideCount = plan?.sections.reduce((n, s) => n + s.slides.length, 0) ?? 0;
  const bridges = plan && review ? countBridges(plan) : 0;
  const comments = plan ? countPlanComments(plan) : 0;

  let body: ReactNode;
  if (!plan) {
    body = (
      <div className="flex h-full items-center justify-center px-6 text-center text-[12.5px] text-muted-foreground">
        Loading the plan…
      </div>
    );
  } else {
    body = (
      <ol ref={listRef} className="flex flex-wrap items-start gap-y-5 p-5">
        {plan.sections.map((section, i) => {
          const kind = kindOf(section);
          const sectionPick: PlanPick = { section: section.name };
          return (
            // The plan keeps names unique; the index keeps a broken plan from colliding keys.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            <li key={`${i}:${section.name}`} className="flex items-start">
              <div
                data-plan-target={sectionTargetKey(i)}
                data-section-card
                style={{ width: cardWidth ?? undefined }}
                className={cn(
                  'w-max max-w-[440px] min-w-[232px] overflow-hidden rounded-[8px] border shadow-edge',
                  KIND_CARD[kind],
                  samePick(pick, sectionPick) && 'ring-2 ring-brand',
                )}
              >
                {renderModule(
                  sectionPick,
                  section,
                  <span className="flex items-baseline gap-1.5">
                    <span className="folio shrink-0">{pad2(i + 1)}</span>
                    <span className="min-w-0 flex-1 break-words text-[13px] font-semibold tracking-tight">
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
                        data-plan-target={slideTargetKey(i, j)}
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
                            <span className="min-w-0 flex-1 break-words text-[12px]">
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
            aria-label={comments > 0 ? `Comment · ${comments} pending` : 'Comment'}
            title="Leave a comment on a section or slide for the agent (C)"
            className="relative"
            onClick={(e) => {
              // Focus left on the button would swallow the C shortcut.
              if (e.detail > 0) e.currentTarget.blur();
              if (commentMode) exitCommentMode();
              else setMode('comment');
            }}
          >
            <MessageSquare />
            Comment
            <PlanCommentCount count={comments} />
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
      <div className="relative min-h-0 flex-1">
        {/* biome-ignore lint/a11y/noStaticElementInteractions: a click on the empty background only drops the pick, which every picked item also does from the keyboard */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: see above */}
        <div
          className="h-full overflow-auto"
          onClick={(e) => {
            if (!(e.target as Element).closest('[data-inspector-ui]')) onPick(null);
          }}
        >
          <div data-plan-flow className="relative min-h-full">
            {body}
            {plan && <PlanCommentLayer slideId={slideId} plan={plan} />}
          </div>
        </div>
        {plan && <PlanCommentHint slideId={slideId} plan={plan} />}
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
