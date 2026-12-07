import type { StoryBrief } from '../../../agent/brief';
import type { ClaudeSession, FolderListing } from '../../../agent/types';
import { post, request } from './request';

export type HostStatus = { state: 'checking' | 'ready' | 'needs-login'; error?: string };

export async function fetchSshHosts(): Promise<string[]> {
  return (await request<{ hosts: string[] }>('/__story/hosts')).hosts;
}

export async function checkHost(host: string): Promise<HostStatus> {
  const r = await request<{ ready: boolean; error?: string }>(
    `/__story/check?host=${encodeURIComponent(host)}`,
  );
  return { state: r.ready ? 'ready' : 'needs-login', error: r.error };
}

export function fetchBrief(slideId: string): Promise<{ brief: StoryBrief; exists: boolean }> {
  return request(`/__story/brief?slideId=${encodeURIComponent(slideId)}`);
}

export async function saveBrief(slideId: string, brief: StoryBrief): Promise<void> {
  await request('/__story/brief', post({ slideId, brief }));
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
