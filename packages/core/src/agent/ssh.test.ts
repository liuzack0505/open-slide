import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  listSshHosts,
  parseListing,
  parseSshHosts,
  readReadyProbe,
  remotePath,
  shellQuote,
  sshFailure,
} from './ssh.ts';

describe('ssh config', () => {
  it('lists concrete aliases and skips patterns', () => {
    const cfg = `Host *\n  ServerAliveInterval 30\nHost lab-gpu DSX # gpu\n  HostName 10.0.0.1\nHost dev-*\nHost=pro6000\nInclude config.d/*\n`;
    expect(parseSshHosts(cfg)).toEqual({
      hosts: ['lab-gpu', 'DSX', 'pro6000'],
      includes: ['config.d/*'],
    });
  });

  let dir = '';
  afterEach(async () => {
    if (dir) await fs.rm(dir, { recursive: true, force: true });
  });

  it('follows Include files relative to the ssh directory', async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'osd-ssh-'));
    await fs.mkdir(path.join(dir, 'config.d'));
    await fs.writeFile(path.join(dir, 'config'), 'Host a\nInclude config.d/*\n');
    await fs.writeFile(path.join(dir, 'config.d', 'lab'), 'Host b c\n');
    expect(await listSshHosts(dir)).toEqual(['a', 'b', 'c']);
  });
});

describe('remote listing', () => {
  it('quotes paths so only ~ expands remotely', () => {
    expect(shellQuote("it's")).toBe(`'it'\\''s'`);
    expect(remotePath('~')).toBe('"$HOME"');
    expect(remotePath('~/exp dir')).toBe(`"$HOME"/'exp dir'`);
    expect(remotePath('/data/$x')).toBe(`'/data/$x'`);
  });

  it('parses pwd + ls -1p output, folders first, with prefetched subfolders', () => {
    const out =
      '/home/me/exp\nz.csv\nruns/\na.png\nempty/\n@@osd runs/\nb/\nlog.txt\n@@osd empty/\n';
    expect(parseListing(out)).toEqual({
      path: '/home/me/exp',
      entries: [
        { name: 'empty', dir: true },
        { name: 'runs', dir: true },
        { name: 'a.png', dir: false },
        { name: 'z.csv', dir: false },
      ],
      children: {
        runs: [
          { name: 'b', dir: true },
          { name: 'log.txt', dir: false },
        ],
        empty: [],
      },
    });
  });
});

describe('ssh failure', () => {
  it('tells a login the user must fix from a connection that may pass on retry', () => {
    expect(sshFailure('user@gpu: Permission denied (publickey,password).')).toBe('login');
    expect(sshFailure('Control socket connect(/Users/me/.ssh/osd-ab12): Permission denied')).toBe(
      'unreachable',
    );
    expect(sshFailure('Host key verification failed.')).toBe('host-key');
    expect(sshFailure('ssh: connect to host 10.0.0.2 port 22: Operation timed out')).toBe(
      'unreachable',
    );
    expect(sshFailure('mux_client_request_session: read from master failed: Broken pipe')).toBe(
      'unreachable',
    );
    expect(sshFailure('ssh: Could not resolve hostname gpu: nodename nor servname provided')).toBe(
      'unreachable',
    );
  });
});

describe('readReadyProbe', () => {
  it('is ready when the host logs in with a POSIX shell, with nothing else installed', () => {
    expect(readReadyProbe('osd-ok bash\n')).toEqual({ ready: true });
    expect(readReadyProbe('osd-ok -zsh\n')).toEqual({ ready: true });
  });

  it('refuses a host that logs in but prints nothing, or something else', () => {
    expect(readReadyProbe('').reason).toBe('unsupported');
    expect(readReadyProbe('This account is currently not available.\n').ready).toBe(false);
  });

  it('refuses a shell that does not expand $0', () => {
    expect(readReadyProbe('osd-ok $0\r\n').reason).toBe('unsupported');
  });
});
