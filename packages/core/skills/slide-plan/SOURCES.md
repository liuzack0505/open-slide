# Sources: local folders and hosts

How `slide-plan` and `slide-patch` survey a source and produce assets from it. A source is one line of the plan header's `Sources:` list: `<host>:<folder> — <what to take>; files: <ticked entries>`, or `<host>:session=<id> — …` for a **Claude session source**: a Claude Code session the user ran the experiments in. Host `local` is this machine; any other host is an alias from `~/.ssh/config`.

You do all the work yourself, on every source. A host needs nothing but SSH login: you send it commands and scripts, and fetch what they make.

The deck folder is `slides/<id>/`. `<plan>` is the header's `Plan id` (a header from an older plan has none: give it one first, as `slide-plan` step 1 says): it names the **staging folder** `~/slideplan-out/<plan>/` on every host, and stays the same when the deck is renamed, so read it from the header at the start of every run and never build a host path from `<id>`. A session's digest folder is named `session-<first 8 characters of its id>`, so two sessions never share one.

## Rules for every source

- **Read anywhere** the plan needs. **Never change, move or delete anything in a source folder**, on a host or on this machine.
- On a host, **write only inside the staging folder**. On this machine, write only inside `slides/<id>/`.
- Run a source's own scripts from its folder with their own environment (a `venv/`, `.venv/`, conda env or `requirements.txt` there; look at its README). Send their outputs into the staging folder with their output flags; when a script can only write into its repo, copy it into `<staging>/tmp/` and run the copy.
- Keep every script you write as `slides/<id>/plan/jobs/<name>.<ext>`, so a later patch can read how a number or a picture was made.

## Claude session sources

The Claude session tells you where the results are and how they were made, so the survey starts from it instead of from a folder. `digest.py` (next to this file) turns the Claude session, the sessions it continued in and its helper agents into `digest.md`: folders touched, files written (marked when missing now), the longest and the failed commands, the user's prompts, then the full timeline. It reads the session and never changes it. It needs `python3` (any 3.x, standard library only).

- Read the summary sections of `digest.md` first, then search the timeline for each section of the outline.
- Survey the Claude session's start folder and the folders the digest lists that bear on the outline. You decide which of them to explore.
- The Claude session is a lead, not a source of truth: check every file it names on disk and read every number again from its file. A number only the conversation states is written `[TODO: verify]`.
- Take from it, beyond the inventory: what was run (scripts, commands, configs), the results and conclusions stated in the session, what failed and how it was fixed, and how long runs took (for the estimates).

## Local sources

Work on them with your own tools.

- **Survey**: read the folder; start from the ticked entries; follow the inventory list in `slide-plan` step 2.
- **Claude session source**: run `python3 .agents/skills/slide-plan/digest.py <session id> slides/<id>/plan/jobs/local-session-<first 8 characters of the id>` and read its `digest.md`.
- **Produce**: run the scripts with the local Python; write results straight into `slides/<id>/assets/<kind>/`. Run a long step in the background and continue with the rest.

## Host sources

**Commands open-slide allows.** Only the hosts the user picked for this deck, in the brief or patch form, are trusted for `ssh`, `scp` and `rsync`; a host that only you wrote into `Sources:` is not. Write each command plainly so it runs without asking the user: one command, with no `;`, `&&` or pipe outside the quoted host command (inside the quotes, anything); files sent only from `slides/<id>/` or `.agents/skills/slide-plan/`; files fetched only into `slides/<id>/assets/`, one file at a time. Any other command waits for the user to allow it.

**Shared connection.** A login to a host can take several seconds. Give every `ssh` and `scp` to a host exactly these options, as the commands below do: `-o ControlMaster=auto -o ControlPath=~/.ssh/osd-%C -o ControlPersist=10m`. The first call logs in and leaves a connection open for 10 minutes; every later call (and the brief form's folder browser) reuses it in a fraction of a second. Write the options out in full; a different `ControlPath` is not trusted. Below, `<ssh>` and `<scp>` stand for `ssh` and `scp` with these three options.

### H1. Check the host (once per host and run)

```bash
ssh -o BatchMode=yes -o ConnectTimeout=15 -o ControlMaster=auto -o ControlPath=~/.ssh/osd-%C -o ControlPersist=10m <host> 'mkdir -p ~/slideplan-out/<plan> && hostname && df -h ~/slideplan-out | tail -1 && (nvidia-smi --query-gpu=name,memory.used,memory.total --format=csv,noheader 2>/dev/null || echo "no GPU") && (command -v python3 zip || true)'
```

A permission or password error means the host needs login without a password: stop and tell the user to run `ssh-copy-id <host>` in a terminal.

### H2. Survey

Read the sources with plain commands: `ls`, `find`, `du`, `head`, `cat`, `wc`, a script's `--help`. Put many reads into one command, since each command costs a round trip, and cap long output (`| head -200`) inside the quotes:

```bash
<ssh> <host> 'cd <folder> && ls -la && find . -maxdepth 3 -name "*.json" | head -100 && du -sh */ | sort -h | tail -20'
```

When the inventory needs logic (reading many metric files, walking a large tree), write a script, send it and run it; it prints compact JSON or Markdown and writes nothing outside the staging folder:

```bash
<scp> slides/<id>/plan/jobs/<name>.py <host>:~/slideplan-out/<plan>/
```

```bash
<ssh> <host> 'python3 ~/slideplan-out/<plan>/<name>.py'
```

**Claude session source on a host**: send `digest.py`, run it, then read the digest in parts.

```bash
<scp> .agents/skills/slide-plan/digest.py <host>:~/slideplan-out/<plan>/
```

```bash
<ssh> <host> 'python3 ~/slideplan-out/<plan>/digest.py <session id> ~/slideplan-out/<plan>/session-<8> && sed -n "1,/^## Timeline/p" ~/slideplan-out/<plan>/session-<8>/digest.md'
```

Search the timeline with `grep -n -i "<topic>" …/digest.md | head -50` inside the quotes. Without `python3` on the host, tell the user the Claude session cannot be read there and go on with the host's folder sources.

### H3. Produce

Write each production step as a script in `slides/<id>/plan/jobs/`, send it as in H2, and have it write its outputs under `~/slideplan-out/<plan>/assets/<kind>/<file name>`, the paths the plan will name. Follow the asset rules of `slide-plan` step 6.

A step that ends within a minute runs directly: `<ssh> <host> 'bash ~/slideplan-out/<plan>/<name>.sh'`.

Every longer step is a **job**: started detached, so a dropped connection or a closed lid does not stop it, and it may run for hours. `<name>.done` receives the script's exit code when it ends, and `<name>.pid` lets a check tell a running job from a dead one:

```bash
<ssh> <host> 'cd ~/slideplan-out/<plan> && rm -f <name>.done && { nohup sh -c "bash <name>.sh; echo \$? > <name>.done" > <name>.log 2>&1 < /dev/null & echo $! > <name>.pid; }'
```

Have a long script print one line per case it finishes: those lines are the progress you report. Jobs that do not compete for the GPU may run at the same time.

### H4. Wait for a job

Wait with **checks**: one command that waits on the host until `<name>.done` appears, for at most 9 minutes, then prints the last log lines and the job's state. Run each check with the Bash tool's `timeout` set to `600000` (10 minutes); without it the panel cuts a command off after 2 minutes. If your shell tool cannot set a timeout, use `seq 1 9` (90 seconds) instead of `seq 1 54`.

```bash
<ssh> <host> 'cd ~/slideplan-out/<plan> && for i in $(seq 1 54); do test -f <name>.done && break; sleep 10; done; tail -5 <name>.log; cat <name>.done 2>/dev/null || (kill -0 $(cat <name>.pid) 2>/dev/null && echo running || echo stopped)'
```

The last line says what to do next:

- `0` → the job ended well; go on to H5.
- another number → the script failed with that exit code. Read the end of `<name>.log`, fix the script and start it again, or continue without its assets and list them under **Needs you**.
- `running` → the job is still working. Do other work if there is any (another host, a local source, writing the plan), then run the next check. Repeat for as long as the job runs; give the user one short progress line every few checks.
- `stopped` → the job died without an exit code (reboot, killed). Read the end of `<name>.log`, tell the user what failed, and decide as for a failed script.

At the start of a run, look for jobs an earlier turn left: `<ssh> <host> 'ls ~/slideplan-out/<plan>/*.pid 2>/dev/null'`. Check each one before you start it again.

### H5. Fetch the assets

Look at what was made before you fetch it: sizes, and for pictures their dimensions.

Pack the outputs into one zip on the host, with paths relative to the staging folder so the zip unpacks straight into the deck folder. `<n>` is one more than the last zip of this plan on this host, so an old zip is never overwritten:

```bash
<ssh> <host> 'cd ~/slideplan-out/<plan> && (zip -qr <plan>-<n>.zip assets || python3 -m zipfile -c <plan>-<n>.zip assets) && ls -la <plan>-<n>.zip'
```

```bash
<scp> <host>:~/slideplan-out/<plan>/<plan>-<n>.zip slides/<id>/assets/
```

Then unpack it as an **asset zip** (see `slide-plan-build` step 1). After a later job, pack only the new files (`zip -qr <plan>-<n>.zip assets/figures/new.svg …`). The zip and the scripts stay on the host, so a later patch can run a step again.

Write the `manifest.csv` rows yourself, as for local sources: `source` is `<host>:<original path>` or the command that made the file.

## Estimates and Ready by

For each candidate production step, the survey gives a full and a cheaper version with a time estimate: from the data size, the GPU, and the run times in earlier logs or in a session's digest. Take the current time with `date '+%Y-%m-%d %H:%M'`. A step is **late** when now + its estimate (+ the time of the jobs that must run before it on the same GPU) ends after the header's `Ready by` (or 2 hours before `Report` when there is no `Ready by`).
