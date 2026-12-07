import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findPackageRoot } from '../package-root.ts';
import { isLocalHost } from './brief.ts';
import { runSsh } from './ssh.ts';
import type { ClaudeSession } from './types.ts';

const DIGEST_PY = path.join(
  findPackageRoot(fileURLToPath(import.meta.url)),
  'skills',
  'slide-worker',
  'digest.py',
);

// The script goes in on stdin rather than from the server's skills folder: the
// form lists sessions before slide-plan has copied the worker skill there.
const LIST_COMMAND = 'python3 -I - --list';

function runLocalPython(script: string, env?: NodeJS.ProcessEnv): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      'python3',
      ['-I', '-', '--list'],
      { timeout: 20_000, maxBuffer: 8 * 1024 * 1024, env: env ?? process.env },
      (err, stdout, stderr) => {
        if (err) reject(new Error(String(stderr || err.message).trim() || 'python3 failed'));
        else resolve(String(stdout));
      },
    );
    child.stdin?.end(script);
  });
}

export async function listClaudeSessions(
  host: string,
  env?: NodeJS.ProcessEnv,
): Promise<ClaudeSession[]> {
  const script = await readFile(DIGEST_PY, 'utf8');
  const output = isLocalHost(host)
    ? await runLocalPython(script, env)
    : (await runSsh(host, LIST_COMMAND, script)).stdout;
  return JSON.parse(output) as ClaudeSession[];
}
