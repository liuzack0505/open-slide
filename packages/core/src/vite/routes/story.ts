import fs from 'node:fs/promises';
import path from 'node:path';
import type { ViteDevServer } from 'vite';
import {
  type BriefSource,
  emptyBrief,
  isFilledSource,
  isLocalHost,
  LOCAL_HOST,
  mergeBrief,
  normalizeBrief,
  remoteHosts,
  withReadyBy,
} from '../../agent/brief.ts';
import { addPickedHosts, replacePickedHosts } from '../../agent/picked-hosts.ts';
import {
  addPlanComment,
  PLAN_COMMENT_ID_RE,
  PLAN_COMMENT_MAX,
  removePlanComment,
  updatePlanComment,
} from '../../agent/plan-comments.ts';
import {
  addPlanSources,
  editPlan,
  planFile,
  readPlan,
  readPlanView,
  writePlanBrief,
} from '../../agent/plan-file.ts';
import { PLAN_BUSY, PLAN_LOCKED } from '../../agent/plan-lock.ts';
import { PLAN_NAME_MAX } from '../../agent/plan-structure.ts';
import { listClaudeSessions } from '../../agent/sessions.ts';
import {
  closeSharedSsh,
  listLocal,
  listRemote,
  listSshHosts,
  READY_PROBE,
  readReadyProbe,
  runSsh,
  sshFailure,
} from '../../agent/ssh.ts';
import type { HostCheck } from '../../agent/types.ts';
import { SLIDE_ID_RE } from '../../editing/slide-ops.ts';
import { isLoopbackRequest, validateMutationRequest } from '../../http/request-guard.ts';
import { recordWrite } from '../recent-writes.ts';
import { type ApiContext, BodyTooLargeError, json, readBody } from './context.ts';

// GET  /__story/hosts                     → { hosts: string[] }   aliases from ~/.ssh/config
// GET  /__story/check?host=&fresh=1       → { ready, reason?, error? }  ssh BatchMode login test;
//                                          fresh drops the shared connection first
// GET  /__story/ls?host=&path=            → { path, entries, children, error? }
// GET  /__story/sessions?host=            → { sessions: ClaudeSession[], error? }
// GET  /__story/brief?slideId=            → { brief, sections, exists }
// GET  /__story/plan?slideId=             → { plan: PlanView | null }
// POST   /__story/comments { slideId, section, slide?, text }  → { ok, id }
// PUT    /__story/comments/:id { slideId, text }  → { ok }
// DELETE /__story/comments/:id?slideId=    → { ok }
// POST /__story/sources { slideId, sources, sessionId? } → { ok }   appends to the plan's Sources
// POST /__story/brief { slideId, brief, sessionId? }  → { ok, file }
// Both POSTs answer 409 while a chat other than sessionId runs a turn on the deck.

async function unknownHost(sources: BriefSource[]): Promise<string | null> {
  const hosts = remoteHosts({ sources });
  if (!hosts.length) return null;
  const known = new Set(await listSshHosts());
  return hosts.find((host) => !known.has(host)) ?? null;
}

const askingSession = (value: unknown) => (typeof value === 'string' ? value : null);

async function checkHost(host: string, fresh: boolean): Promise<HostCheck> {
  if (isLocalHost(host)) return { ready: true };
  if (fresh) await closeSharedSsh(host);
  try {
    return readReadyProbe((await runSsh(host, READY_PROBE)).stdout);
  } catch (err) {
    const error = (err as Error).message;
    return { ready: false, reason: sshFailure(error), error };
  }
}

export function registerStoryRoutes(server: ViteDevServer, ctx: ApiContext): void {
  server.middlewares.use('/__story', async (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://local');
    const method = req.method ?? 'GET';
    // These routes read the filesystem and open SSH sessions as the user.
    if (!ctx.agentEnabled || !isLoopbackRequest(req)) {
      return json(res, 404, { error: 'story routes disabled' });
    }
    // Another page can make the browser send a request here, so a read is
    // checked like a write. A page on another local port counts as the same
    // site and sends no Origin on a plain read; only its fetch-site gives it away.
    const origin = validateMutationRequest(req);
    if (!origin.ok) return json(res, origin.status, { error: origin.error });
    if (req.headers['sec-fetch-site'] === 'same-site') {
      return json(res, 403, { error: 'cross-origin request blocked' });
    }
    res.setHeader('cache-control', 'no-store');
    try {
      if (method === 'GET' && url.pathname === '/hosts') {
        return json(res, 200, { hosts: await listSshHosts() });
      }

      if (
        method === 'GET' &&
        (url.pathname === '/check' || url.pathname === '/ls' || url.pathname === '/sessions')
      ) {
        const host = url.searchParams.get('host') ?? LOCAL_HOST;
        if (!isLocalHost(host) && !(await listSshHosts()).includes(host)) {
          return json(res, 400, { error: `unknown SSH host: ${host}` });
        }
        if (url.pathname === '/check') {
          return json(res, 200, await checkHost(host, url.searchParams.get('fresh') === '1'));
        }
        if (url.pathname === '/sessions') {
          try {
            return json(res, 200, { sessions: await listClaudeSessions(host) });
          } catch (err) {
            return json(res, 200, { sessions: [], error: (err as Error).message });
          }
        }
        const raw = (url.searchParams.get('path') ?? '~').slice(0, 1000);
        if (raw.includes('\0')) return json(res, 400, { error: 'invalid path' });
        try {
          const listing = isLocalHost(host) ? await listLocal(raw) : await listRemote(host, raw);
          return json(res, 200, listing);
        } catch (err) {
          return json(res, 200, {
            path: raw,
            entries: [],
            children: {},
            error: (err as Error).message,
          });
        }
      }

      if (url.pathname === '/plan' && method === 'GET') {
        const slideId = url.searchParams.get('slideId') ?? '';
        if (!SLIDE_ID_RE.test(slideId)) return json(res, 400, { error: 'invalid slide id' });
        return json(res, 200, { plan: await readPlanView(path.join(ctx.slidesRoot, slideId)) });
      }

      if (url.pathname === '/brief') {
        if (method === 'GET') {
          const slideId = url.searchParams.get('slideId') ?? '';
          if (!SLIDE_ID_RE.test(slideId)) return json(res, 400, { error: 'invalid slide id' });
          const plan = await readPlan(path.join(ctx.slidesRoot, slideId));
          return json(res, 200, {
            brief: plan?.brief ?? emptyBrief(),
            sections: plan?.sections ?? [],
            exists: plan !== null,
          });
        }
        if (method === 'POST') {
          const guard = validateMutationRequest(req, { requireJsonBody: true });
          if (!guard.ok) return json(res, guard.status, { error: guard.error });
          const body = (await readBody(req, 256 * 1024)) as {
            slideId?: unknown;
            brief?: unknown;
            sessionId?: unknown;
          };
          const slideId = typeof body.slideId === 'string' ? body.slideId : '';
          if (!SLIDE_ID_RE.test(slideId)) return json(res, 400, { error: 'invalid slide id' });
          const deckDir = path.join(ctx.slidesRoot, slideId);
          if (!(await fs.stat(deckDir).catch(() => null))) {
            return json(res, 404, { error: 'slide not found' });
          }
          if (ctx.planLock.heldByOther(slideId, askingSession(body.sessionId))) {
            return json(res, 409, { error: PLAN_LOCKED });
          }
          const brief = withReadyBy(mergeBrief(emptyBrief(), normalizeBrief(body.brief)));
          const unknown = await unknownHost(brief.sources);
          if (unknown) return json(res, 400, { error: `unknown SSH host: ${unknown}` });
          const file = planFile(deckDir);
          recordWrite(file);
          await writePlanBrief(deckDir, brief);
          await replacePickedHosts({ projectRoot: ctx.userCwd, slideId }, remoteHosts(brief));
          return json(res, 200, { ok: true, file: path.relative(ctx.userCwd, file) });
        }
      }

      const commentId = /^\/comments\/([^/]+)$/.exec(url.pathname)?.[1];
      if (
        (url.pathname === '/comments' && method === 'POST') ||
        (commentId && (method === 'DELETE' || method === 'PUT'))
      ) {
        const guard = validateMutationRequest(req, { requireJsonBody: method !== 'DELETE' });
        if (!guard.ok) return json(res, guard.status, { error: guard.error });
        const body: Record<string, unknown> =
          method === 'DELETE'
            ? { slideId: url.searchParams.get('slideId') }
            : ((await readBody(req, 64 * 1024)) as Record<string, unknown>);
        const slideId = typeof body.slideId === 'string' ? body.slideId : '';
        if (!SLIDE_ID_RE.test(slideId)) return json(res, 400, { error: 'invalid slide id' });
        // A comment is a write into the plan, and the agent of any turn on
        // this deck, the asking chat's too, may be rewriting it.
        if (ctx.planLock.heldByOther(slideId, null)) {
          return json(res, 409, { error: PLAN_BUSY });
        }
        const deckDir = path.join(ctx.slidesRoot, slideId);
        if (commentId && !PLAN_COMMENT_ID_RE.test(commentId)) {
          return json(res, 400, { error: 'invalid id' });
        }
        if (commentId && method === 'DELETE') {
          recordWrite(planFile(deckDir));
          const removed = await editPlan(deckDir, (text) => removePlanComment(text, commentId));
          return removed ? json(res, 200, { ok: true }) : json(res, 404, { error: 'not found' });
        }
        const section = typeof body.section === 'string' ? body.section : '';
        const slide = typeof body.slide === 'string' ? body.slide : undefined;
        if (!commentId) {
          if (!section) return json(res, 400, { error: 'missing section' });
          if (section.length > PLAN_NAME_MAX || (slide?.length ?? 0) > PLAN_NAME_MAX) {
            return json(res, 400, { error: 'invalid section or slide' });
          }
        }
        const note = typeof body.text === 'string' ? body.text.trim() : '';
        if (!note) return json(res, 400, { error: 'missing text' });
        if (note.length > PLAN_COMMENT_MAX) return json(res, 413, { error: 'comment too long' });
        recordWrite(planFile(deckDir));
        if (commentId) {
          const updated = await editPlan(deckDir, (text) =>
            updatePlanComment(text, commentId, note),
          );
          return updated ? json(res, 200, { ok: true }) : json(res, 404, { error: 'not found' });
        }
        let id = '';
        const added = await editPlan(deckDir, (text) => {
          const result = addPlanComment(text, { section, slide }, note);
          id = result?.comment.id ?? '';
          return result?.markdown ?? null;
        });
        return added
          ? json(res, 200, { ok: true, id })
          : json(res, 404, { error: 'the plan no longer has this section or slide' });
      }

      if (url.pathname === '/sources' && method === 'POST') {
        const guard = validateMutationRequest(req, { requireJsonBody: true });
        if (!guard.ok) return json(res, guard.status, { error: guard.error });
        const body = (await readBody(req, 64 * 1024)) as {
          slideId?: unknown;
          sources?: unknown;
          sessionId?: unknown;
        };
        const slideId = typeof body.slideId === 'string' ? body.slideId : '';
        if (!SLIDE_ID_RE.test(slideId)) return json(res, 400, { error: 'invalid slide id' });
        if (ctx.planLock.heldByOther(slideId, askingSession(body.sessionId))) {
          return json(res, 409, { error: PLAN_LOCKED });
        }
        const sources = normalizeBrief({ sources: body.sources }).sources ?? [];
        const unknown = await unknownHost(sources);
        if (unknown) return json(res, 400, { error: `unknown SSH host: ${unknown}` });
        const deckDir = path.join(ctx.slidesRoot, slideId);
        recordWrite(planFile(deckDir));
        if (!(await addPlanSources(deckDir, sources))) {
          return json(res, 404, { error: 'this deck has no plan' });
        }
        await addPickedHosts(
          { projectRoot: ctx.userCwd, slideId },
          remoteHosts({ sources: sources.filter(isFilledSource) }),
        );
        return json(res, 200, { ok: true });
      }

      next();
    } catch (err) {
      if (err instanceof BodyTooLargeError) return json(res, 413, { error: err.message });
      json(res, 500, { error: String((err as Error).message ?? err) });
    }
  });
}
