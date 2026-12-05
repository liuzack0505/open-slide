import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { isTrustedRemoteCommand, type RemoteTrust, splitCommand } from './remote-trust.ts';

const trust: RemoteTrust = {
  cwd: '/work',
  hosts: ['lab-gpu', 'DSX'],
  readRoots: ['/work/slides/two-step', '/work/.agents/skills/slide-worker'],
  writeRoot: '/work/slides/two-step/assets',
};
const ok = (cmd: string) => isTrustedRemoteCommand(cmd, trust);
const mux = '-o ControlMaster=auto -o ControlPath=~/.ssh/osd-%C -o ControlPersist=10m';

describe('splitCommand', () => {
  it('keeps quoted operators inside one word', () => {
    expect(splitCommand(`ssh lab-gpu 'cd ~/x && ls > a.txt'`)?.map((w) => w.text)).toEqual([
      'ssh',
      'lab-gpu',
      'cd ~/x && ls > a.txt',
    ]);
  });

  it('rejects top-level operators and substitutions', () => {
    expect(splitCommand('ssh lab-gpu true; rm -rf /')).toBeNull();
    expect(splitCommand('ssh lab-gpu true && echo hi')).toBeNull();
    expect(splitCommand('ssh lab-gpu cat x > out.txt')).toBeNull();
    expect(splitCommand('ssh lab-gpu "$(whoami)"')).toBeNull();
    expect(splitCommand('ssh lab-gpu `id`')).toBeNull();
    expect(splitCommand("ssh lab-gpu 'unterminated")).toBeNull();
  });
});

describe('isTrustedRemoteCommand', () => {
  it('allows ssh to a source host with any quoted remote command', () => {
    expect(
      ok(`ssh lab-gpu 'cd ~/exp && nohup claude -p "/slide-worker survey" > run.json 2>&1 &'`),
    ).toBe(true);
    expect(ok('ssh -o BatchMode=yes -o ConnectTimeout=5 DSX true')).toBe(true);
    expect(ok('ssh -T user@lab-gpu ls ~/exp')).toBe(true);
  });

  it('allows the shared connection, but only through the panel socket', () => {
    expect(ok(`ssh ${mux} lab-gpu true`)).toBe(true);
    expect(ok(`scp ${mux} lab-gpu:x.zip slides/two-step/assets/`)).toBe(true);
    expect(ok('ssh -o ControlPath=/tmp/other-master lab-gpu true')).toBe(false);
    expect(ok('ssh -o ControlMaster=yes -o ControlPath=~/.ssh/osd-%C lab-gpu true')).toBe(false);
  });

  it('refuses other hosts and dangerous ssh options', () => {
    expect(ok('ssh other-host true')).toBe(false);
    expect(ok('ssh -o ProxyCommand=evil lab-gpu true')).toBe(false);
    expect(ok('ssh -oLocalCommand=evil lab-gpu true')).toBe(false);
    expect(ok('ssh -F /tmp/cfg lab-gpu true')).toBe(false);
    expect(ok('ssh -J jump lab-gpu true')).toBe(false);
    expect(ok('ssh -L 80:x:80 lab-gpu')).toBe(false);
  });

  it('refuses options placed after the host, which ssh still reads', () => {
    expect(ok('ssh lab-gpu -oProxyCommand=evil true')).toBe(false);
    expect(ok('ssh lab-gpu -oPermitLocalCommand=yes -oLocalCommand=evil true')).toBe(false);
    expect(ok('ssh lab-gpu -J evil true')).toBe(false);
    expect(ok('ssh lab-gpu -R 5173:localhost:5173 true')).toBe(false);
    expect(ok('ssh lab-gpu -F /tmp/cfg true')).toBe(false);
    expect(ok('ssh lab-gpu ls -la ~/exp')).toBe(true);
  });

  it('allows fetching into the deck assets and sending deck files or the worker skill', () => {
    expect(ok('scp lab-gpu:~/slideplan-out/x.zip slides/two-step/assets/')).toBe(true);
    expect(ok('scp -r DSX:/data/out /work/slides/two-step/assets/figures')).toBe(true);
    expect(ok(`scp ${mux} slides/two-step/plan/jobs/dsx-survey.md DSX:~/slideplan-out/`)).toBe(
      true,
    );
    expect(
      ok('rsync -az --delete .agents/skills/slide-worker/ lab-gpu:~/.claude/skills/slide-worker/'),
    ).toBe(true);
    expect(
      ok(
        `rsync -az --delete -e 'ssh ${mux}' .agents/skills/slide-worker/ lab-gpu:~/.claude/skills/slide-worker/`,
      ),
    ).toBe(true);
  });

  it('refuses fetches that land outside the deck assets', () => {
    expect(ok('scp lab-gpu:x package.json')).toBe(false);
    expect(ok('scp lab-gpu:x.tsx slides/two-step/index.tsx')).toBe(false);
    expect(ok('scp lab-gpu:x.zip slides/other-deck/assets/')).toBe(false);
    expect(ok('scp lab-gpu:x.zip ../elsewhere/')).toBe(false);
    expect(ok('scp lab-gpu:x.zip /etc/')).toBe(false);
    expect(ok('scp lab-gpu:x.zip ~/Desktop/')).toBe(false);
    expect(ok('rsync -a --delete lab-gpu:empty/ slides/two-step/assets/')).toBe(false);
    expect(ok('rsync -a --delete lab-gpu:empty/ .')).toBe(false);
  });

  it('refuses sending files from outside the deck, and other hosts', () => {
    expect(ok('scp .env lab-gpu:~/')).toBe(false);
    expect(ok('scp other:x.zip slides/two-step/assets/')).toBe(false);
    expect(ok('scp slides/two-step/a slides/two-step/assets/a')).toBe(false);
    expect(ok("rsync -e 'sh -c evil' lab-gpu:x slides/two-step/assets/")).toBe(false);
    expect(ok("rsync -e 'ssh -o ProxyCommand=evil' lab-gpu:x slides/two-step/assets/")).toBe(false);
    expect(ok("rsync -e 'ssh lab-gpu' lab-gpu:x slides/two-step/assets/")).toBe(false);
    expect(ok('rsync --rsh=evil lab-gpu:x slides/two-step/assets/')).toBe(false);
  });

  it('refuses everything else', () => {
    expect(ok('curl https://example.com')).toBe(false);
    expect(ok("'ssh' lab-gpu true")).toBe(false);
    expect(isTrustedRemoteCommand('ssh lab-gpu true', { ...trust, hosts: [] })).toBe(false);
    expect(isTrustedRemoteCommand('ssh lab-gpu true', null)).toBe(false);
    expect(isTrustedRemoteCommand(42, trust)).toBe(false);
  });
});

describe('isTrustedRemoteCommand with symlinks', () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'osd-trust-')));
  const deck = path.join(root, 'slides', 'two-step');
  const outside = path.join(root, 'outside');
  fs.mkdirSync(path.join(deck, 'assets', 'pictures'), { recursive: true });
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'id_rsa'), 'secret');
  fs.writeFileSync(path.join(deck, 'assets', 'pictures', 'a.png'), 'png');
  fs.symlinkSync(path.join(outside, 'id_rsa'), path.join(deck, 'assets', 'k'));
  fs.symlinkSync(outside, path.join(deck, 'assets', 'figures'));
  const linked: RemoteTrust = {
    cwd: root,
    hosts: ['DSX'],
    readRoots: [deck],
    writeRoot: path.join(deck, 'assets'),
  };
  const check = (cmd: string) => isTrustedRemoteCommand(cmd, linked);
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  it('refuses sending a file that links outside the deck', () => {
    expect(check('scp slides/two-step/assets/pictures/a.png DSX:~/')).toBe(true);
    expect(check('scp slides/two-step/assets/k DSX:~/')).toBe(false);
  });

  it('refuses sending a folder that holds a link outside the deck', () => {
    expect(check('scp -r slides/two-step/assets/pictures DSX:~/')).toBe(true);
    expect(check('scp -r slides/two-step/assets DSX:~/')).toBe(false);
  });

  it('refuses fetching through a link that leads outside the deck', () => {
    expect(check('scp DSX:x.png slides/two-step/assets/pictures/')).toBe(true);
    expect(check('scp DSX:x.png slides/two-step/assets/figures/')).toBe(false);
    expect(check('scp -r DSX:out slides/two-step/assets/')).toBe(false);
  });
});
