import { describe, expect, it } from 'vitest';
import { createPlanLock, startsPlanCommand } from './plan-lock.ts';
import type { AgentSessionSummary } from './types.ts';

const session = (
  id: string,
  slideId: string | null,
  status: AgentSessionSummary['status'],
): AgentSessionSummary => ({
  id,
  provider: 'claude',
  title: 'chat',
  createdAt: '',
  updatedAt: '',
  status,
  slideId,
});

describe('createPlanLock', () => {
  it('locks a deck for every chat but the ones running on it', () => {
    const lock = createPlanLock();
    lock.track({ type: 'session', session: session('a', 'deck', 'running') });
    expect(lock.heldByOther('deck', 'b')).toBe(true);
    expect(lock.heldByOther('deck', null)).toBe(true);
    expect(lock.heldByOther('deck', 'a')).toBe(false);
    expect(lock.heldByOther('other', 'b')).toBe(false);

    lock.track({ type: 'session', session: session('b', 'deck', 'running') });
    lock.track({ type: 'session', session: session('a', 'deck', 'idle') });
    expect(lock.heldByOther('deck', 'a')).toBe(true);
    lock.track({ type: 'session-removed', sessionId: 'b' });
    expect(lock.heldByOther('deck', 'a')).toBe(false);
  });

  it('follows a running chat when its deck is renamed', () => {
    const lock = createPlanLock();
    lock.track({ type: 'session', session: session('a', 'untitled-1', 'running') });
    lock.track({ type: 'session', session: session('a', 'my-talk', 'running') });
    expect(lock.heldByOther('untitled-1', null)).toBe(false);
    expect(lock.heldByOther('my-talk', null)).toBe(true);
  });
});

describe('startsPlanCommand', () => {
  it('matches the plan skills only as the leading command', () => {
    expect(startsPlanCommand('/slide-patch add a section')).toBe(true);
    expect(startsPlanCommand('  /slide-plan')).toBe(true);
    expect(startsPlanCommand('/slide-plan-build')).toBe(true);
    expect(startsPlanCommand('/slide-planner')).toBe(false);
    expect(startsPlanCommand('run /slide-patch later')).toBe(false);
  });

  it('counts the message that ends a review', () => {
    expect(startsPlanCommand('Start building')).toBe(true);
    expect(startsPlanCommand('Start building the intro first')).toBe(false);
  });
});
