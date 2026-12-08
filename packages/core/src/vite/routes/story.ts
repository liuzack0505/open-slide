import fs from 'node:fs/promises';
import path from 'node:path';
import type { ViteDevServer } from 'vite';
import {
  emptyBrief,
  isLocalHost,
  LOCAL_HOST,
  mergeBrief,
  normalizeBrief,
  withReadyBy,
} from '../../agent/brief.ts';
import { planFile, readPlanBrief, writePlanBrief } from '../../agent/plan-file.ts';
import { listClaudeSessions } from '../../agent/sessions.ts';
import {
  closeSharedSsh,
  listLocal,
  listRemote,
  listSshHosts,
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
// GET  /__story/brief?slideId=            → { brief, exists }
// POST /__story/brief { slideId, brief }  → { ok, file }

async function checkHost(host: string, fresh: boolean): Promise<HostCheck> {
  if (isLocalHost(host)) return { ready: true };
  if (fresh) await closeSharedSsh(host);
  // `echo` exists in every remote shell, so this tests the login alone;
  // a Windows server logs in but cannot run the worker's POSIX commands.
  try {
    const { stdout } = await runSsh(host, 'echo osd-ok $0');
    if (!stdout.includes('$0')) return { ready: true };
    return {
      ready: false,
      reason: 'unsupported',
      error: 'logged in, but the server shell is not POSIX (Windows?)',
    };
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

      if (url.pathname === '/brief') {
        if (method === 'GET') {
          const slideId = url.searchParams.get('slideId') ?? '';
          if (!SLIDE_ID_RE.test(slideId)) return json(res, 400, { error: 'invalid slide id' });
          const brief = await readPlanBrief(path.join(ctx.slidesRoot, slideId));
          return json(res, 200, { brief: brief ?? emptyBrief(), exists: brief !== null });
        }
        if (method === 'POST') {
          const guard = validateMutationRequest(req, { requireJsonBody: true });
          if (!guard.ok) return json(res, guard.status, { error: guard.error });
          const body = (await readBody(req, 256 * 1024)) as { slideId?: unknown; brief?: unknown };
          const slideId = typeof body.slideId === 'string' ? body.slideId : '';
          if (!SLIDE_ID_RE.test(slideId)) return json(res, 400, { error: 'invalid slide id' });
          const deckDir = path.join(ctx.slidesRoot, slideId);
          if (!(await fs.stat(deckDir).catch(() => null))) {
            return json(res, 404, { error: 'slide not found' });
          }
          const brief = withReadyBy(mergeBrief(emptyBrief(), normalizeBrief(body.brief)));
          const file = planFile(deckDir);
          recordWrite(file);
          await writePlanBrief(deckDir, brief);
          return json(res, 200, { ok: true, file: path.relative(ctx.userCwd, file) });
        }
      }

      next();
    } catch (err) {
      if (err instanceof BodyTooLargeError) return json(res, 413, { error: err.message });
      json(res, 500, { error: String((err as Error).message ?? err) });
    }
  });
}
