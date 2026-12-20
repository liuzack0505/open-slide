import { SECTION_HEADING_RE, SLIDE_HEADING_RE } from './plan-headings.ts';
import type { PlanPick } from './plan-structure.ts';

export type PlanComment = { id: string; ts: string; note: string };

export const PLAN_COMMENT_ID_RE = /^c-[a-f0-9]+$/;
export const PLAN_COMMENT_MAX = 2000;

const MARKER_RE =
  /^<!--\s*@plan-comment\s+id="(c-[a-f0-9]+)"\s+ts="([^"]+)"\s+text="([A-Za-z0-9_-]+={0,2})"\s*-->\s*$/;

function encode(note: string): string {
  return Buffer.from(JSON.stringify({ note }), 'utf8').toString('base64url');
}

export function parsePlanCommentLine(line: string): PlanComment | null {
  const m = MARKER_RE.exec(line);
  if (!m) return null;
  try {
    const payload = JSON.parse(Buffer.from(m[3], 'base64url').toString('utf8')) as {
      note?: unknown;
    };
    return typeof payload.note === 'string' ? { id: m[1], ts: m[2], note: payload.note } : null;
  } catch {
    return null;
  }
}

const markerLine = (c: PlanComment) =>
  `<!-- @plan-comment id="${c.id}" ts="${c.ts}" text="${encode(c.note)}" -->`;

function headingIndex(lines: string[], section: string, slide?: string): number {
  let inSection = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\r$/, '');
    const name = SECTION_HEADING_RE.exec(line)?.[1].trim();
    if (name !== undefined) {
      inSection = name === section;
      if (inSection && slide === undefined) return i;
    } else if (inSection && slide !== undefined) {
      if (SLIDE_HEADING_RE.exec(line)?.[1].trim() === slide) return i;
    }
  }
  return -1;
}

// The marker goes on the first line under the heading, so it stays with its
// section or slide when the agent moves the block.
export function addPlanComment(
  markdown: string,
  target: PlanPick,
  note: string,
  now = new Date(),
): { markdown: string; comment: PlanComment } | null {
  const lines = markdown.split('\n');
  const at = headingIndex(lines, target.section, target.slide);
  if (at < 0) return null;
  const comment = {
    id: `c-${Buffer.from(crypto.getRandomValues(new Uint8Array(4))).toString('hex')}`,
    ts: now.toISOString(),
    note,
  };
  lines.splice(at + 1, 0, markerLine(comment) + lineEnd(lines[at]));
  return { markdown: lines.join('\n'), comment };
}

const lineEnd = (line: string) => (line.endsWith('\r') ? '\r' : '');

function changeCommentLine(
  markdown: string,
  id: string,
  change: (comment: PlanComment) => string[],
): string | null {
  const lines = markdown.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const comment = parsePlanCommentLine(lines[i].replace(/\r$/, ''));
    if (comment?.id !== id) continue;
    const end = lineEnd(lines[i]);
    lines.splice(i, 1, ...change(comment).map((line) => line + end));
    return lines.join('\n');
  }
  return null;
}

export function removePlanComment(markdown: string, id: string): string | null {
  return changeCommentLine(markdown, id, () => []);
}

export function updatePlanComment(markdown: string, id: string, note: string): string | null {
  return changeCommentLine(markdown, id, (comment) => [markerLine({ ...comment, note })]);
}
