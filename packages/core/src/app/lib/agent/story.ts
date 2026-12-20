import { useEffect, useState } from 'react';
import type { BriefSource, StoryBrief } from '../../../agent/brief';
import type { PlanView } from '../../../agent/plan-file';
import {
  type ClaudeSession,
  type FolderListing,
  type HostCheck,
  type HostFailure,
  PLAN_CHANGED_EVENT,
} from '../../../agent/types';
import { post, request } from './request';

export type HostStatus = {
  state: 'checking' | 'ready' | 'needs-login' | 'unreachable' | 'unsupported';
  error?: string;
  hint?: string;
};

const FAILURES: Record<
  HostFailure,
  { state: HostStatus['state']; hint: (host: string, error: string) => string }
> = {
  login: {
    state: 'needs-login',
    hint: (host) => `Needs login without a password: run ssh-copy-id ${host} in a terminal.`,
  },
  'host-key': {
    state: 'needs-login',
    hint: (host) => `Unknown host key: connect once with ssh ${host} in a terminal to accept it.`,
  },
  unreachable: { state: 'unreachable', hint: (_, error) => `Can't connect: ${error}` },
  unsupported: { state: 'unsupported', hint: (_, error) => error },
};

export async function fetchSshHosts(): Promise<string[]> {
  return (await request<{ hosts: string[] }>('/__story/hosts')).hosts;
}

export async function checkHost(host: string, fresh: boolean): Promise<HostStatus> {
  const r = await request<HostCheck>(
    `/__story/check?host=${encodeURIComponent(host)}${fresh ? '&fresh=1' : ''}`,
  );
  if (r.ready) return { state: 'ready' };
  const error = r.error ?? 'ssh failed';
  const failure = FAILURES[r.reason ?? 'unreachable'];
  return { state: failure.state, error, hint: failure.hint(host, error) };
}

export function fetchBrief(
  slideId: string,
): Promise<{ brief: StoryBrief; sections: string[]; exists: boolean }> {
  return request(`/__story/brief?slideId=${encodeURIComponent(slideId)}`);
}

export type { PlanView };

// `undefined` until the first answer; `null` for a deck with no plan file.
export function usePlan(slideId: string | null): PlanView | null | undefined {
  const [state, setState] = useState<{ slideId: string | null; plan: PlanView | null | undefined }>(
    { slideId, plan: undefined },
  );
  useEffect(() => {
    if (!slideId) return;
    // Outside the dev server there is no plan to ask for, and a failed request
    // must not leave the deck waiting on a plan that never arrives.
    if (!import.meta.env.DEV) {
      setState({ slideId, plan: null });
      return;
    }
    let live = true;
    const load = () =>
      request<{ plan: PlanView | null }>(`/__story/plan?slideId=${encodeURIComponent(slideId)}`)
        .then((r) => live && setState({ slideId, plan: r.plan }))
        .catch(
          () =>
            live && setState((prev) => (prev.plan === undefined ? { slideId, plan: null } : prev)),
        );
    void load();
    const onChange = (data: { slideId?: string } | undefined) => {
      if (data?.slideId === slideId) void load();
    };
    import.meta.hot?.on(PLAN_CHANGED_EVENT, onChange);
    return () => {
      live = false;
      import.meta.hot?.off(PLAN_CHANGED_EVENT, onChange);
    };
  }, [slideId]);
  return state.slideId === slideId ? state.plan : undefined;
}

export async function addPlanComment(
  slideId: string,
  target: { section: string; slide?: string },
  text: string,
): Promise<void> {
  await request('/__story/comments', post({ slideId, ...target, text }));
}

export async function updatePlanComment(slideId: string, id: string, text: string): Promise<void> {
  await request(`/__story/comments/${id}`, { ...post({ slideId, text }), method: 'PUT' });
}

export async function removePlanComment(slideId: string, id: string): Promise<void> {
  await request(`/__story/comments/${id}?slideId=${encodeURIComponent(slideId)}`, {
    method: 'DELETE',
  });
}

// `sessionId` is the asking chat: only another chat's running turn locks the plan.
export async function addPlanSources(
  slideId: string,
  sources: BriefSource[],
  sessionId: string | null,
): Promise<void> {
  await request('/__story/sources', post({ slideId, sources, sessionId }));
}

export async function saveBrief(
  slideId: string,
  brief: StoryBrief,
  sessionId: string | null,
): Promise<void> {
  await request('/__story/brief', post({ slideId, brief, sessionId }));
}

const sessionCache = new Map<string, ClaudeSession[]>();

export const cachedSessions = (host: string) => sessionCache.get(host);

export async function fetchSessions(
  host: string,
): Promise<{ sessions: ClaudeSession[]; error?: string }> {
  const result = await request<{ sessions: ClaudeSession[]; error?: string }>(
    `/__story/sessions?host=${encodeURIComponent(host)}`,
  );
  if (!result.error) sessionCache.set(host, result.sessions);
  return result;
}

// Lives for the page, so a folder seen once reopens at once in any browser panel.
const listingCache = new Map<string, FolderListing>();
const cacheKey = (host: string, dir: string) => `${host}\u0000${dir.replace(/\/+$/, '') || '/'}`;

export const joinPath = (dir: string, name: string) => `${dir.replace(/\/+$/, '')}/${name}`;

export function cachedListing(host: string, dir: string): FolderListing | undefined {
  return listingCache.get(cacheKey(host, dir));
}

function cacheListing(host: string, listing: FolderListing): void {
  if (listing.error || !listing.path) return;
  listingCache.set(cacheKey(host, listing.path), { path: listing.path, entries: listing.entries });
  for (const [name, entries] of Object.entries(listing.children ?? {})) {
    const dir = joinPath(listing.path, name);
    // A prefetched child must not replace a full listing fetched for it earlier.
    if (!listingCache.has(cacheKey(host, dir)))
      listingCache.set(cacheKey(host, dir), { path: dir, entries });
  }
}

export async function listFolder(host: string, dir: string): Promise<FolderListing> {
  const listing = await request<FolderListing>(
    `/__story/ls?host=${encodeURIComponent(host)}&path=${encodeURIComponent(dir)}`,
  );
  cacheListing(host, listing);
  return listing;
}
