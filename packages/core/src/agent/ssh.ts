import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import fg from 'fast-glob';
import { SHARED_CONTROL_PATH } from './remote-trust.ts';
import type { FolderEntry, FolderListing, HostCheck, HostFailure } from './types.ts';

const CONNECT_TIMEOUT_S = 15;
// Above the connect timeout, so a slow first login fails with ssh's own message.
const SSH_TIMEOUT_MS = (CONNECT_TIMEOUT_S + 10) * 1000;
const MAX_ENTRIES = 500;
const CHILD_MARK = '@@osd ';
const PREFETCH_DIRS = 40;

function expandHome(value: string): string {
  if (value === '~' || value === '') return os.homedir();
  return value.startsWith('~/') ? path.join(os.homedir(), value.slice(2)) : value;
}

export function parseSshHosts(config: string): { hosts: string[]; includes: string[] } {
  const hosts: string[] = [];
  const includes: string[] = [];
  for (const raw of config.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const m = /^(\w+)\s*=?\s*(.+)$/.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const values = m[2].split(/\s+/).filter(Boolean);
    if (key === 'host') {
      for (const v of values) {
        if (!/[*?!]/.test(v) && !hosts.includes(v)) hosts.push(v);
      }
    } else if (key === 'include') {
      includes.push(...values);
    }
  }
  return { hosts, includes };
}

export async function listSshHosts(sshDir = path.join(os.homedir(), '.ssh')): Promise<string[]> {
  const seen = new Set<string>();
  const hosts: string[] = [];
  const visit = async (file: string, depth: number) => {
    if (depth > 4 || seen.has(file)) return;
    seen.add(file);
    let text: string;
    try {
      text = await fs.readFile(file, 'utf8');
    } catch {
      return;
    }
    const parsed = parseSshHosts(text);
    for (const h of parsed.hosts) if (!hosts.includes(h)) hosts.push(h);
    for (const inc of parsed.includes) {
      const expanded = expandHome(inc);
      const pattern = path.isAbsolute(expanded) ? expanded : path.join(sshDir, expanded);
      const files = await fg(pattern.split(path.sep).join('/'), { onlyFiles: true, dot: true });
      for (const f of files.sort()) await visit(f, depth + 1);
    }
  };
  await visit(path.join(sshDir, 'config'), 0);
  return hosts;
}

export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

// `~` and `~/x` must reach the remote shell unquoted to expand there.
export function remotePath(value: string): string {
  const v = value.trim() || '~';
  if (v === '~') return '"$HOME"';
  if (v.startsWith('~/')) return `"$HOME"/${shellQuote(v.slice(2))}`;
  return shellQuote(v);
}

// A login can take seconds; one shared master connection per host makes every
// later call a round trip over the open socket.
const SSH_SHARED_OPTIONS = [
  '-o',
  'BatchMode=yes',
  '-o',
  `ConnectTimeout=${CONNECT_TIMEOUT_S}`,
  '-o',
  'ControlMaster=auto',
  '-o',
  `ControlPath=${SHARED_CONTROL_PATH}`,
  '-o',
  'ControlPersist=10m',
];

// BatchMode makes a refused key and an unknown host key fail at once, and only
// the user can fix those; any other failure may pass on the next try. sshd's
// refusal reads "Permission denied (publickey…)"; a local socket error has no "(".
export function sshFailure(message: string): HostFailure {
  if (/Host key verification failed/i.test(message)) return 'host-key';
  if (/Permission denied \(/i.test(message)) return 'login';
  return 'unreachable';
}

// Planning sends a host POSIX shell commands. A Windows host logs in and
// echoes, but leaves `$0` as it is.
const READY_MARK = 'osd-ok';
export const READY_PROBE = `echo ${READY_MARK} $0`;

export function readReadyProbe(stdout: string): HostCheck {
  if (!stdout.includes(READY_MARK)) {
    return {
      ready: false,
      reason: 'unsupported',
      error: 'logged in, but the host did not run the test command',
    };
  }
  if (!stdout.includes('$0')) return { ready: true };
  return {
    ready: false,
    reason: 'unsupported',
    error: 'logged in, but the host shell is not POSIX (Windows?)',
  };
}

function sshControl(host: string, op: 'exit' | 'check'): Promise<boolean> {
  return new Promise((resolve) => {
    execFile('ssh', [...SSH_SHARED_OPTIONS, '-O', op, '--', host], { timeout: 5000 }, (err) =>
      resolve(!err),
    );
  });
}

// A master connection left half-dead keeps failing every call that reuses it.
// `-O exit` answers before the master is gone, and a call made in between
// would reuse the dying socket, so wait until `-O check` finds nothing.
export async function closeSharedSsh(host: string): Promise<void> {
  if (!(await sshControl(host, 'exit'))) return;
  for (let i = 0; i < 20 && (await sshControl(host, 'check')); i++) {
    await new Promise((r) => setTimeout(r, 100));
  }
}

export function runSsh(
  host: string,
  command: string,
  input?: string,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      'ssh',
      [...SSH_SHARED_OPTIONS, '--', host, command],
      { timeout: SSH_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          const message = String(stderr || err.message)
            .trim()
            .split('\n')
            .slice(-2)
            .join(' ');
          reject(new Error(message || 'ssh failed'));
          return;
        }
        resolve({ stdout: String(stdout), stderr: String(stderr) });
      },
    );
    if (input !== undefined) child.stdin?.end(input);
  });
}

function sortEntries(entries: FolderEntry[]) {
  return entries.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1));
}

function toEntries(lines: string[]): FolderEntry[] {
  return sortEntries(
    lines
      .filter((l) => l && l !== './' && l !== '../')
      .slice(0, MAX_ENTRIES)
      .map((l) =>
        l.endsWith('/') ? { name: l.slice(0, -1), dir: true } : { name: l, dir: false },
      ),
  );
}

export function parseListing(output: string): FolderListing {
  const [cwd = '', ...rest] = output.split('\n');
  const own: string[] = [];
  const children: Record<string, string[]> = {};
  let current: string[] = own;
  for (const line of rest) {
    if (line.startsWith(CHILD_MARK)) {
      const name = line.slice(CHILD_MARK.length).replace(/\/$/, '');
      current = children[name] = [];
      continue;
    }
    current.push(line);
  }
  return {
    path: cwd.trim(),
    entries: toEntries(own),
    children: Object.fromEntries(Object.entries(children).map(([k, v]) => [k, toEntries(v)])),
  };
}

export async function listLocal(raw: string): Promise<FolderListing> {
  const dir = path.resolve(expandHome(raw));
  const dirents = await fs.readdir(dir, { withFileTypes: true });
  const entries = dirents
    .filter((d) => !d.name.startsWith('.'))
    .slice(0, MAX_ENTRIES)
    .map((d) => ({ name: d.name, dir: d.isDirectory() }));
  return { path: dir, entries: sortEntries(entries), children: {} };
}

export async function listRemote(host: string, raw: string): Promise<FolderListing> {
  const prefetch = `ls -1p | grep '/$' | head -n ${PREFETCH_DIRS} | while IFS= read -r d; do printf '${CHILD_MARK}%s\\n' "$d"; ls -1p -- "$d" 2>/dev/null | head -n ${MAX_ENTRIES}; done`;
  const { stdout } = await runSsh(host, `cd -- ${remotePath(raw)} && pwd && ls -1p && ${prefetch}`);
  return parseListing(stdout);
}
