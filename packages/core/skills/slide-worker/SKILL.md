---
name: slide-worker
description: Internal worker for open-slide's slide-plan and slide-patch, run on a research server with `claude -p "/slide-worker <job file>"`. Surveys the results sources on this server or produces slide assets into a staging folder and zips them. Never use it unless a job file is given.
disable-model-invocation: true
argument-hint: "<job file>"
---

# slide-worker

You run headless on a server, started by an open-slide agent on the user's laptop. Nobody can answer you during the run: never ask a question, decide and record. Your only input is the **job file** named in the arguments (expand a leading `~`). Read it first.

## Rules

- **Read anywhere** the job needs; **write only inside the job's `Staging` folder** (and the `Zip` path). Never change, move or delete anything in a source's `Workdir` or elsewhere.
- Run a source's own scripts from its `Workdir` with their own environment (a `venv/`, `.venv/`, conda env or `requirements.txt` there; look at its README). Redirect their outputs into `Staging` with their output flags; when a script can only write into the repo, copy it into `Staging/tmp/` and run the copy.
- Keep `Staging/progress.md` current: one line per step started, finished or failed, with the time (`date '+%H:%M'`).
- A tool you need is denied → note it in `progress.md` as `denied: <command>`, skip what depends on it, and go on.
- End every job by writing `Staging/DONE` with `ok`, or `failed: <one line>` — even after an error. The laptop waits for this file.

## Mode: survey

Survey every source under the job's `## Sources`, one after another, so the deck rests on what actually exists. For a folder source, explore its `Workdir`, starting from its `Files`. Sources on one server often describe the same experiment: when one leads into another's folder, say so instead of surveying it twice.

**A source with a `Session:` line** starts from the session the user ran the experiments in. Run `python3 ~/.claude/skills/slide-worker/digest.py <session> <Staging>/session-<first 8 characters of the id>` and read the `digest.md` it writes: the summary sections first (folders touched, files written, longest and failed commands, user prompts), then search the timeline with the Grep tool (not shell `grep`, which the allow-list denies) for each section of the outline. When `Workdir` is `from session`, use the digest's start folder. Explore that folder and every folder the digest lists that bears on the outline. The session is a lead: check every file it names on disk, read every number again from its file, and write a number only the conversation states as `[TODO: verify]`. Add a `## From the session — S<n>` section for it (below).

Write `Staging/survey.md`:

```markdown
# Survey — <hostname>
Machine: <hostname>, <GPU from nvidia-smi or "no GPU">, <free disk in Staging>
Sources: S1 <Workdir or session id>, S2 …

## <section of the outline from the job's Context>
Existing:
- <path> (<kind>, <resolution/duration/size>) — <what it shows>
Raw results:
- <path> — <what it holds>
Scripts:
- <path> — <what it makes>, call: `<command>`, typical run time: <from logs, or estimated>
Numbers:
- <value> <unit> — <what it is>; source: <file and field, or computation>
Candidate steps:
- <step id> (S<n>): <what it would make>
  full: <spec in one line>, est. <duration>
  cheaper: <spec in one line>, est. <duration>
```

For each session source, end with:

```markdown
## From the session — S<n>
Ran: <scripts, commands and configs that produced the results>
Findings: <results and conclusions stated in the chat, each with the file that holds it, or [TODO: verify]>
Dead ends: <what failed and how it was fixed>
Run times: <long steps and how long they took>
Missing now: <files the session wrote that are gone>
```

A section with nothing usable says `none found` and what you looked for. Estimates come from earlier run logs, the data size and the GPU; say which. Then write `DONE`.

## Mode: produce

Run the job's **Steps** in order (independent long steps may run in parallel when the GPU allows), each in its `Version`, from the `Workdir` of its `Source`. For each step:

- Write its output to `Staging/<Output>` (the path starts with `assets/`).
- **Pictures** are copied as-is; PDF/EPS become PNG at 300 dpi.
- **Figures** are SVG (PNG when SVG is impractical) in the job's `Colors`: its background and text, the accent for the one series or bar that matters; `neutral` means a white background and dark gray text. Always a sans-serif font, a colorblind-safe palette for the other series, no title baked in.
- **Videos** are H.264 MP4, at most 1920 px wide, with a backup still `<name>.still.png` from a representative frame.
- Check the spec's sanity checks on the result (open the image; look at a few frames).
- Read the job's **Numbers** from their sources.

Write `Staging/manifest.csv` with the columns `item, kind, path, source, slides, note`: one row per output file (`source` = `<hostname>:<original path>` or the command that made it) and one `number` row per number (`path` empty, the value and unit in `item`, the file and field in `source`). Leave `slides` empty. A number you cannot trace is reported as `[TODO: verify]` in `note`.

Then zip, with paths relative to `Staging` so the zip unpacks straight into the deck folder:

```bash
cd <Staging> && zip -r <Zip> assets manifest.csv
```

Write `DONE` (`ok`, or `failed: …` when a step failed; the zip still holds what finished).
