import { START_BUILDING_PROMPT } from './prompt.ts';
import type { AgentStreamEvent } from './types.ts';

export const PLAN_BUSY =
  'The agent is working on this deck. Wait until it finishes, then try again.';

export const PLAN_LOCKED =
  'Another chat is working on this deck. Wait until it finishes, then try again.';

const PLAN_COMMAND_RE = /^\/slide-(?:plan|plan-build|patch)(?:\s|$)/;

// "Start building" ends a review, and the turn it starts rewrites the plan.
export const startsPlanCommand = (text: string) =>
  PLAN_COMMAND_RE.test(text.trim()) || text.trim() === START_BUILDING_PROMPT;

// A chat running a turn on a deck holds its plan. Its agent edits
// plan/slide-plan.md with its own tools, which a lock on the file would not
// stop (Full Access and Codex never ask), so plan writes and plan commands from
// other chats are refused before they start instead.
export function createPlanLock() {
  const running = new Map<string, string>();
  return {
    track(event: AgentStreamEvent) {
      if (event.type === 'session-removed') running.delete(event.sessionId);
      if (event.type !== 'session') return;
      const { id, status, slideId } = event.session;
      if (status === 'running' && slideId) running.set(id, slideId);
      else running.delete(id);
    },
    // The asking chat's own turn never locks it out.
    heldByOther: (slideId: string, sessionId: string | null) =>
      [...running].some(([id, deck]) => deck === slideId && id !== sessionId),
  };
}

export type PlanLock = ReturnType<typeof createPlanLock>;
