import { ArrowRight, Hammer, Workflow } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import type { PlanView } from '@/lib/agent/story';
import { requestAgent, useAgentSessions } from '@/lib/agent/use-agent';
import { cn, pad2 } from '@/lib/utils';
import {
  countBridges,
  type PlanPick,
  type PlanSection,
  type PlanSlide,
} from '../../../agent/plan-structure';
import { START_BUILDING_PROMPT } from '../../../agent/prompt';

type Kind = 'bridge' | 'new' | 'plain';

const samePick = (a: PlanPick | null, b: PlanPick) =>
  a !== null && a.section === b.section && a.slide === b.slide;

const KIND_CARD: Record<Kind, string> = {
  bridge: 'border-amber-500/50 bg-amber-500/[0.07]',
  new: 'border-sky-500/50 bg-sky-500/[0.07]',
  plain: 'border-border bg-card',
};

const KIND_BADGE: Record<Exclude<Kind, 'plain'>, string> = {
  bridge: 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300',
  new: 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300',
};

const KIND_LABEL: Record<Exclude<Kind, 'plain'>, string> = { bridge: 'Bridge', new: 'New' };

function Badge({ kind }: { kind: Exclude<Kind, 'plain'> }) {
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

const PICKABLE =
  'cursor-pointer text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/40';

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
  const review = plan?.review ?? null;
  // Only a patch under review tells its own parts from the rest.
  const kindOf = (item: PlanSection | PlanSlide): Kind =>
    item.bridge !== null
      ? 'bridge'
      : review?.patch != null && item.patch === review.patch
        ? 'new'
        : 'plain';
  const toggle = (next: PlanPick) => onPick(samePick(pick, next) ? null : next);
  const slideCount = plan?.sections.reduce((n, s) => n + s.slides.length, 0) ?? 0;
  const bridges = plan ? countBridges(plan) : 0;

  let body: ReactNode;
  if (!plan) {
    body = <Empty>Loading the plan…</Empty>;
  } else if (plan.sections.length === 0) {
    body = (
      <Empty>The plan has no sections yet. They appear here once the agent has written it.</Empty>
    );
  } else {
    body = (
      <ol className="flex flex-wrap items-start gap-y-5 p-5">
        {plan.sections.map((section, i) => {
          const kind = kindOf(section);
          const sectionPick: PlanPick = { section: section.name };
          return (
            <li key={section.name} className="flex items-start">
              <div
                className={cn(
                  'w-[232px] overflow-hidden rounded-[8px] border shadow-edge',
                  KIND_CARD[kind],
                  samePick(pick, sectionPick) && 'ring-2 ring-brand',
                )}
              >
                <button
                  type="button"
                  aria-pressed={samePick(pick, sectionPick)}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(sectionPick);
                  }}
                  className={cn(
                    PICKABLE,
                    'block w-full px-3 pt-2.5 pb-2 hover:bg-foreground/[0.04]',
                  )}
                >
                  <span className="flex items-center gap-1.5">
                    <span className="folio shrink-0">{pad2(i + 1)}</span>
                    <span className="min-w-0 flex-1 truncate text-[13px] font-semibold tracking-tight">
                      {section.name}
                    </span>
                    {kind !== 'plain' && <Badge kind={kind} />}
                  </span>
                  {section.bridge && (
                    <span className="mt-1 block text-[11px] leading-snug text-muted-foreground">
                      The listener lacked: {section.bridge}
                    </span>
                  )}
                </button>
                <ul className="border-t border-hairline py-1">
                  {section.slides.length === 0 && (
                    <li className="px-3 py-1 text-[11.5px] text-muted-foreground">No slides</li>
                  )}
                  {section.slides.map((slide) => {
                    const slideKind = kindOf(slide);
                    const slidePick: PlanPick = { section: section.name, slide: slide.title };
                    const picked = samePick(pick, slidePick);
                    return (
                      <li key={slide.title}>
                        <button
                          type="button"
                          aria-pressed={picked}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggle(slidePick);
                          }}
                          className={cn(
                            PICKABLE,
                            'block w-full px-3 py-1 hover:bg-foreground/[0.05]',
                            slideKind === 'bridge' && 'bg-amber-500/10',
                            slideKind === 'new' && 'bg-sky-500/10',
                            picked && 'bg-brand/10 shadow-[inset_2px_0_0_var(--brand)]',
                          )}
                        >
                          <span className="flex items-center gap-1.5">
                            <span className="min-w-0 flex-1 truncate text-[12px]">
                              {slide.title}
                            </span>
                            {slideKind !== 'plain' && <Badge kind={slideKind} />}
                          </span>
                          {slide.bridge && (
                            <span className="mt-0.5 block text-[10.5px] leading-snug text-muted-foreground">
                              The listener lacked: {slide.bridge}
                            </span>
                          )}
                        </button>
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
          {plan && plan.sections.length > 0 && (
            <p className="folio">
              {plan.sections.length} sections · {slideCount} slides
              {bridges > 0 ? ` · ${bridges} ${bridges === 1 ? 'bridge' : 'bridges'}` : ''}
            </p>
          )}
        </div>
        {review && (
          <div className="flex items-center gap-2.5">
            <p className="text-right text-[11.5px] leading-snug">
              <span className="font-medium text-brand">
                {review.patch === null
                  ? 'Waiting for your review'
                  : `Patch ${review.patch} waits for your review`}
              </span>
              <span className="block text-muted-foreground">
                Pick a section or slide and ask for a change in the chat.
              </span>
            </p>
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
          </div>
        )}
      </div>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a click on the empty background only drops the pick, which every picked item also does from the keyboard */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: see above */}
      <div className="min-h-0 flex-1 overflow-auto" onClick={() => onPick(null)}>
        {body}
      </div>
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center px-6 text-center text-[12.5px] text-muted-foreground">
      {children}
    </div>
  );
}
