import fs from 'node:fs';
import path from 'node:path';

export type RemoteTrust = {
  cwd: string;
  hosts: string[];
  readRoots: string[];
  writeRoot: string | null;
};

type Word = { text: string; quoted: boolean };

export function splitCommand(command: string): Word[] | null {
  const words: Word[] = [];
  let current = '';
  let quoted = false;
  let inWord = false;
  let i = 0;
  const push = () => {
    if (inWord) words.push({ text: current, quoted });
    current = '';
    quoted = false;
    inWord = false;
  };
  while (i < command.length) {
    const c = command[i];
    if (c === "'") {
      const end = command.indexOf("'", i + 1);
      if (end < 0) return null;
      current += command.slice(i + 1, end);
      quoted = true;
      inWord = true;
      i = end + 1;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      let text = '';
      while (j < command.length && command[j] !== '"') {
        if (command[j] === '\\' && j + 1 < command.length) {
          text += command[j + 1];
          j += 2;
          continue;
        }
        if (command[j] === '$' || command[j] === '`') return null;
        text += command[j];
        j++;
      }
      if (j >= command.length) return null;
      current += text;
      quoted = true;
      inWord = true;
      i = j + 1;
      continue;
    }
    if (c === '\\') {
      if (i + 1 >= command.length || command[i + 1] === '\n') return null;
      current += command[i + 1];
      inWord = true;
      i += 2;
      continue;
    }
    if (c === ' ' || c === '\t') {
      push();
      i++;
      continue;
    }
    if (';&|<>`$()\n\r{}*?[]!#'.includes(c)) return null;
    current += c;
    inWord = true;
    i++;
  }
  push();
  return words.length ? words : null;
}

const SAFE_SSH_OPTIONS = new Set([
  'batchmode',
  'connecttimeout',
  'serveraliveinterval',
  'serveralivecountmax',
  'compression',
  'loglevel',
]);

// The panel's own shared-connection socket. Any other ControlPath could reach
// a master connection opened to a different host, so it is refused.
export const SHARED_CONTROL_PATH = '~/.ssh/osd-%C';

function safeOption(value: string): boolean {
  const eq = value.search(/[=\s]/);
  const key = (eq < 0 ? value : value.slice(0, eq)).toLowerCase();
  const val = eq < 0 ? '' : value.slice(eq + 1).trim();
  if (SAFE_SSH_OPTIONS.has(key)) return true;
  if (key === 'controlmaster') return /^(auto|no)$/i.test(val);
  if (key === 'controlpersist') return /^(\d+[smh]?|no)$/i.test(val);
  if (key === 'controlpath') return val === SHARED_CONTROL_PATH;
  return false;
}

function hostOf(destination: string): string {
  const at = destination.lastIndexOf('@');
  return at >= 0 ? destination.slice(at + 1) : destination;
}

function optionValueOk(flag: string, value: string | undefined, portFlag: string): boolean {
  if (value === undefined) return false;
  if (flag === '-o') return safeOption(value);
  return flag === portFlag && /^\d+$/.test(value);
}

function sshOptionsEnd(args: string[]): number {
  let i = 0;
  while (i < args.length) {
    const a = args[i];
    if (a === '--') return i + 1;
    if (!a.startsWith('-')) return i;
    if (/^-[TtnqvNC]+$/.test(a)) {
      i++;
      continue;
    }
    if (a === '-o' || a === '-p') {
      if (!optionValueOk(a, args[i + 1], '-p')) return -1;
      i += 2;
      continue;
    }
    if (a.startsWith('-o') && safeOption(a.slice(2))) {
      i++;
      continue;
    }
    return -1;
  }
  return i;
}

function trustedSsh(args: string[], hosts: Set<string>): boolean {
  const end = sshOptionsEnd(args);
  if (end < 0) return false;
  const destination = args[end];
  if (!destination || destination.startsWith('-')) return false;
  // ssh reads options again right after the host, so `ssh host -oProxyCommand=…`
  // would run a local command the loop above never saw.
  if (args[end + 1]?.startsWith('-')) return false;
  return hosts.has(hostOf(destination));
}

function trustedRsh(value: string): boolean {
  const words = splitCommand(value.trim());
  if (!words || words[0].quoted || words[0].text !== 'ssh') return false;
  const args = words.slice(1).map((w) => w.text);
  return sshOptionsEnd(args) === args.length;
}

const MAX_TREE_ENTRIES = 5000;

const inside = (root: string, target: string) =>
  target === root || target.startsWith(root + path.sep);

function remoteOperand(operand: string): string | null {
  const colon = operand.indexOf(':');
  const slash = operand.indexOf('/');
  return colon > 0 && (slash < 0 || colon < slash) ? hostOf(operand.slice(0, colon)) : null;
}

// A path that does not exist yet resolves through its nearest existing parent.
function realTarget(target: string): string {
  const rest: string[] = [];
  let current = target;
  for (;;) {
    try {
      return path.join(fs.realpathSync(current), ...rest.reverse());
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return target;
      rest.push(path.basename(current));
      current = parent;
    }
  }
}

// scp follows symlinks when it copies a folder, so a link a host planted in
// a fetched zip could send ~/.ssh or write outside the deck on a later copy.
function treeStaysInside(start: string, roots: string[]): boolean {
  const seen = new Set<string>();
  const stack = [start];
  let count = 0;
  while (stack.length) {
    const dir = stack.pop() as string;
    if (seen.has(dir)) continue;
    seen.add(dir);
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (++count > MAX_TREE_ENTRIES) return false;
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        const real = realTarget(full);
        if (!roots.some((root) => inside(root, real))) return false;
        stack.push(real);
      } else if (entry.isDirectory()) {
        stack.push(full);
      }
    }
  }
  return true;
}

function localOk(operand: string, roots: string[], cwd: string): boolean {
  if (operand.startsWith('~')) return false;
  const target = realTarget(path.resolve(cwd, operand));
  const realRoots = roots.map((root) => realTarget(path.resolve(root)));
  return realRoots.some((root) => inside(root, target)) && treeStaysInside(target, realRoots);
}

const RSYNC_FLAGS =
  /^--(progress|partial|delete|archive|verbose|compress|recursive|times|checksum|update|human-readable|mkpath)$/;

function trustedCopy(tool: 'scp' | 'rsync', args: string[], trust: RemoteTrust): boolean {
  const operands: string[] = [];
  let deletes = false;
  let i = 0;
  let optionsDone = false;
  while (i < args.length) {
    const a = args[i];
    if (!optionsDone && a === '--') {
      optionsDone = true;
      i++;
      continue;
    }
    if (!optionsDone && a.startsWith('-')) {
      if (tool === 'scp') {
        if (/^-[rpqCTB346]+$/.test(a)) {
          i++;
          continue;
        }
        if (a === '-o' || a === '-P') {
          if (!optionValueOk(a, args[i + 1], '-P')) return false;
          i += 2;
          continue;
        }
        return false;
      }
      if (/^-[arvzqPhtcuW]+$/.test(a)) {
        i++;
        continue;
      }
      if (a === '-e') {
        if (!trustedRsh(args[i + 1] ?? '')) return false;
        i += 2;
        continue;
      }
      if (RSYNC_FLAGS.test(a) || /^--(exclude|include)=.+$/.test(a)) {
        if (a.startsWith('--delete')) deletes = true;
        i++;
        continue;
      }
      return false;
    }
    operands.push(a);
    i++;
  }
  if (operands.length < 2) return false;
  const hosts = new Set(trust.hosts);
  let remote = 0;
  for (const [index, operand] of operands.entries()) {
    const isDestination = index === operands.length - 1;
    const host = remoteOperand(operand);
    if (host !== null) {
      if (!hosts.has(host)) return false;
      remote++;
      continue;
    }
    // Fetched files land only in the deck's assets, so a fetch cannot overwrite
    // configs or code elsewhere in the workspace.
    const roots = isDestination ? (trust.writeRoot ? [trust.writeRoot] : []) : trust.readRoots;
    if (!localOk(operand, roots, trust.cwd)) return false;
    if (isDestination && deletes) return false;
  }
  return remote > 0;
}

export function isTrustedRemoteCommand(command: unknown, trust: RemoteTrust | null): boolean {
  if (typeof command !== 'string' || !trust || trust.hosts.length === 0) return false;
  const words = splitCommand(command.trim());
  if (!words) return false;
  const [head, ...rest] = words;
  if (head.quoted) return false;
  const args = rest.map((w) => w.text);
  switch (head.text) {
    case 'ssh':
      return trustedSsh(args, new Set(trust.hosts));
    case 'scp':
    case 'rsync':
      return trustedCopy(head.text, args, trust);
    default:
      return false;
  }
}
