---
name: slide-worker
description: Internal worker for open-slide's slide-plan and slide-patch, run on a research server with `claude -p "/slide-worker <job file>"`. Surveys a results folder or produces slide assets into a staging folder and zips them. Never use it unless a job file is given.
disable-model-invocation: true
argument-hint: "<job file>"
---

# slide-worker

You run headless on a server, started by an open-slide agent on the user's laptop. Nobody can answer you during the run: never ask a question, decide and record. Your only input is the **job file** named in the arguments (expand a leading `~`). Read it first.

## Rules

- **Read anywhere** the job needs; **write only inside the job's `Staging` folder** (and the `Zip` path). Never change, move or delete anything in `Workdir` or elsewhere.
- Run the source's own scripts with their own environment (a `venv/`, `.venv/`, conda env or `requirements.txt` in `Workdir`; look at its README). Redirect their outputs into `Staging` with their output flags; when a script can only write into the repo, copy it into `Staging/tmp/` and run the copy.
- Keep `Staging/progress.md` current: one line per step started, finished or failed, with the time (`date '+%H:%M'`).
- A tool you need is denied → note it in `progress.md` as `denied: <command>`, skip what depends on it, and go on.
- End every job by writing `Staging/DONE` with `ok`, or `failed: <one line>` — even after an error. The laptop waits for this file.

## Mode: survey

Explore `Workdir`, starting from the job's `Files`, so the deck rests on what actually exists. Write `Staging/survey.md`:

```markdown
# Survey — <Workdir>
Machine: <hostname>, <GPU from nvidia-smi or "no GPU">, <free disk in Staging>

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
- <step id>: <what it would make>
  full: <spec in one line>, est. <duration>
  cheaper: <spec in one line>, est. <duration>
```

A section with nothing usable says `none found` and what you looked for. Estimates come from earlier run logs, the data size and the GPU; say which. Then write `DONE`.

## Mode: produce

Run the job's **Steps** in order (independent long steps may run in parallel when the GPU allows), each in its `Version`. For each step:

- Write its output to `Staging/<Output>` (the path starts with `assets/`).
- **Pictures** are copied as-is; PDF/EPS become PNG at 300 dpi.
- **Figures** are SVG (PNG when SVG is impractical), neutral style: white background, dark gray text, a sans-serif font, a colorblind-safe palette, no title baked in.
- **Videos** are H.264 MP4, at most 1920 px wide, with a backup still `<name>.still.png` from a representative frame.
- Check the spec's sanity checks on the result (open the image; look at a few frames).
- Read the job's **Numbers** from their sources.

Write `Staging/manifest.csv` with the columns `item, kind, path, source, slides, note`: one row per output file (`source` = `<hostname>:<original path>` or the command that made it) and one `number` row per number (`path` empty, the value and unit in `item`, the file and field in `source`). Leave `slides` empty. A number you cannot trace is reported as `[TODO: verify]` in `note`.

Then zip, with paths relative to `Staging` so the zip unpacks straight into the deck folder:

```bash
cd <Staging> && zip -r <Zip> assets manifest.csv
```

Write `DONE` (`ok`, or `failed: …` when a step failed; the zip still holds what finished).
