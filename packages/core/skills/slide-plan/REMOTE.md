# Sources: local folders and SSH servers

How `slide-plan` and `slide-patch` survey a source and produce assets from it. A source is one line of the plan header's `Sources:` list: `<host>:<folder> — <what to take>; files: <ticked entries>`, or `<host>:session=<id> — …` for a **session source**: a Claude Code session the user ran the experiments in. Host `local` is this Mac; any other host is an alias from `~/.ssh/config`.

Every host gets a short **label** for file names: `local`, or the alias lowercased (`rtx5090-server-2`). All sources on one server go into **one job** per mode, so the label names that job's files. The deck id is `<id>`; the server staging folder is `~/slideplan-out/<id>/`. A session's digest folder is named `session-<first 8 characters of its id>`, so two sessions never share one.

## Session sources

The session tells you where the results are and how they were made, so the survey starts from it instead of from a folder. `slide-worker/digest.py` turns the session (and the sessions it continued in, and its helper agents) into `digest.md`: folders touched, files written (marked when missing now), the longest and the failed commands, the user's prompts, then the full timeline. It reads the session and never changes it.

- Survey the session's start folder and the folders the digest lists that bear on the outline. You decide which of them to explore.
- The session is a lead, not a source of truth: every file it names is checked on disk and every number is read again from its file. A number only the conversation states is written `[TODO: verify]`.
- Take from it, beyond the inventory: what was run (scripts, commands, configs), the results and conclusions stated in the chat, what failed and how it was fixed, and how long runs took (for the estimates).

## Local sources

You work on them yourself, with your own tools.

- **Survey**: read the folder; start from the ticked entries; follow the inventory list in `slide-plan` step 2.
- **Session source**: run `python3 .agents/skills/slide-worker/digest.py <session id> slides/<id>/plan/jobs/local-session-<first 8 characters of the id>` and read its `digest.md`: the summary sections first, then search the timeline for the outline's topics. Then survey as **Session sources** above says.
- **Produce**: run the scripts with the local Python; write results straight into `slides/<id>/assets/<kind>/`. Run a long step in the background and continue with the rest.
- Never write inside the source folder.

## Remote sources

A Claude Code agent on the server does the work there with the `slide-worker` skill; you send it a job file and fetch a zip. One job covers every source on that server: one survey job, then one produce job, never one per source. Only the deck's own hosts are trusted for `ssh`, `scp` and `rsync`: write those commands plainly so the panel can run them without asking: one command, no `;`, `&&` or pipes outside the quoted remote command; files sent from `slides/<id>/` or `.agents/skills/slide-worker/`; files fetched only into `slides/<id>/assets/`, never with `--delete`. Any other command waits for the user's approval.

**Shared connection.** A login to a server can take several seconds. Give every `ssh`, `scp` and `rsync -e 'ssh …'` to a source host exactly these options, as the commands below do: `-o ControlMaster=auto -o ControlPath=~/.ssh/osd-%C -o ControlPersist=10m`. The first call logs in and leaves a connection open for 10 minutes; every later call (and the brief form's folder browser) reuses it in a fraction of a second. Write the options out in full; a different `ControlPath` is not trusted.

### R1. Check the server (once per host and run)

```bash
ssh -o BatchMode=yes -o ConnectTimeout=15 -o ControlMaster=auto -o ControlPath=~/.ssh/osd-%C -o ControlPersist=10m <host> 'command -v claude && claude --version && mkdir -p ~/slideplan-out/<id>'
```

- Fails with a permission or password error → the host needs password-free login. Stop and tell the user to run `ssh-copy-id <host>` (see `../slide-worker/SETUP.md`).
- `claude` not found → stop and point the user to `../slide-worker/SETUP.md`.

### R2. Send the worker skill

```bash
rsync -az --delete -e 'ssh -o ControlMaster=auto -o ControlPath=~/.ssh/osd-%C -o ControlPersist=10m' .agents/skills/slide-worker/ <host>:~/.claude/skills/slide-worker/
```

Without `rsync` on the server, use `scp -r -o ControlMaster=auto -o ControlPath=~/.ssh/osd-%C -o ControlPersist=10m .agents/skills/slide-worker <host>:~/.claude/skills/`. Do this before every run, so the server always has this workspace's version.

### R3. Write and send a job file

Write `slides/<id>/plan/jobs/<label>-<mode>.md` (mode `survey` or `produce`), then copy it to the server:

```bash
scp -o ControlMaster=auto -o ControlPath=~/.ssh/osd-%C -o ControlPersist=10m slides/<id>/plan/jobs/<label>-<mode>.md <host>:~/slideplan-out/<id>/
```

Job file format (the worker's contract):

```markdown
# Job — <mode>
Deck: <id>
Staging: ~/slideplan-out/<id>/<label>
Zip: ~/slideplan-out/<id>/<id>-<label>-<mode>-<n>.zip   (produce only)
Ready by: <YYYY-MM-DD HH:mm>
Colors: bg <hex> / text <hex> / accent <hex>   (produce only; the theme's palette, or "neutral" without a theme)

## Sources
### S1
Workdir: <the source folder; for a session source: the folder its survey found, or `from session` for the survey itself>
Session: <session id>   (session sources only)
Files: <ticked entries, or "all">
Take: <what to take from it, from the source line>
### S2
…   (one block per source on this server, in the header's order)

## Context
<topic, audience, and the outline: what the deck needs from these sources>

## Steps            (produce only)
### <step id>: <what it makes>
Source: <S1, S2, …: whose Workdir and scripts the step uses>
Output: assets/<kind>/<file name>
Version: <full | cheaper>
Spec: <sources, viewpoint, resolution, duration, layout, sanity checks>
Numbers: <numbers to read and trace, with where they come from>
```

`<n>` is one more than the last zip of that label and mode for this deck, so an old zip is never overwritten.

### R4. Run the worker

Start every job detached, survey and produce alike, from the home folder (the worker moves into each source's `Workdir` itself): a survey can outlast the panel's two-minute command limit, and a produce job may run for hours. A dropped connection or a closed lid does not kill it. The command first removes the `DONE` left by an earlier job on this server, and saves the worker's process id so a check can tell a running job from a crashed one:

```bash
ssh -o ControlMaster=auto -o ControlPath=~/.ssh/osd-%C -o ControlPersist=10m <host> 'cd ~ && rm -f ~/slideplan-out/<id>/<label>/DONE && { nohup claude -p "/slide-worker ~/slideplan-out/<id>/<label>-<mode>.md" --add-dir ~/slideplan-out --output-format json > ~/slideplan-out/<id>/<label>-<mode>.log.json 2>&1 < /dev/null & echo $! > ~/slideplan-out/<id>/<label>-<mode>.pid; }'
```

### R5. Wait for it

A job may run for minutes or hours. Wait for it with **checks**: one remote command that waits until `DONE` appears, for at most 9 minutes, then prints the worker's last progress lines and its state. Run each check with the Bash tool's `timeout` set to `600000` (10 minutes); without it the panel cuts a command off after 2 minutes. If your shell tool cannot set a timeout, use `seq 1 9` (90 seconds) instead of `seq 1 54`.

```bash
ssh -o ControlMaster=auto -o ControlPath=~/.ssh/osd-%C -o ControlPersist=10m <host> 'for i in $(seq 1 54); do test -f ~/slideplan-out/<id>/<label>/DONE && break; sleep 10; done; tail -5 ~/slideplan-out/<id>/<label>/progress.md 2>/dev/null; cat ~/slideplan-out/<id>/<label>/DONE 2>/dev/null || (kill -0 $(cat ~/slideplan-out/<id>/<label>-<mode>.pid) 2>/dev/null && echo running || echo stopped)'
```

The last line says what to do next:

- `ok` or `failed: <reason>` → the job is over; go on to R6.
- `running` → the job is still working. Do other work if there is any (another server, a local source, writing the plan), then run the next check. Repeat for as long as the job runs; give the user one short progress line every few checks.
- `stopped` → the worker died without writing `DONE` (crash, reboot, killed). Read the end of `~/slideplan-out/<id>/<label>-<mode>.log.json` and `progress.md`, tell the user what failed, and continue without that server's assets (list them under **Needs you**).

`DONE` holds `ok` or `failed: <reason>`. On `failed`, the zip still holds what was finished.

After a **survey**, read its report:

```bash
ssh -o ControlMaster=auto -o ControlPath=~/.ssh/osd-%C -o ControlPersist=10m <host> 'cat ~/slideplan-out/<id>/<label>/survey.md'
```

### R6. Fetch the zip

```bash
scp -o ControlMaster=auto -o ControlPath=~/.ssh/osd-%C -o ControlPersist=10m <host>:~/slideplan-out/<id>/<id>-<label>-produce-<n>.zip slides/<id>/assets/
```

Then unpack it as an **asset zip** (see `slide-plan-build` step 1). The zip stays on the server, so a later patch can be replayed.

## Estimates and Ready by

A survey reports, for each candidate production step, a full and a cheaper version with a time estimate (from the data size, the GPU, earlier run logs). Take the current time with `date '+%Y-%m-%d %H:%M'`. A step is **late** when now + its estimate (+ queue time for the steps of the same job that run before it) ends after the header's `Ready by` (or 2 hours before `Report` when there is no `Ready by`).
