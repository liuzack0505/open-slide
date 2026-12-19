import { UNTITLED_SLIDE_ID_RE } from '../editing/placeholder-id.ts';
import { type BriefSource, isFilledSource, normalizeBrief, type StoryBrief } from './brief.ts';
import { parseQuestions } from './provider.ts';
import type { AgentQuestion, AgentTurnContext } from './types.ts';

const PAGE_BY_PAGE =
  'Write a new deck page by page so the user can follow along on the canvas: first replace the file with the imports, meta (keeping its existing createdAt), design and the cover page only, then add each remaining page with its own separate edit, keeping the file compiling after every write.';

const SLIDE_PLAN =
  'For a deck planned from the user\'s own results, data or experiments (local folders or hosts reached over SSH), use slide-plan, which continues into slide-plan-build; this holds for a blank deck created for the request too. For a content change to a deck that has slides/<id>/plan/slide-plan.md, use slide-patch. A plan whose header says "Review: waiting" is waiting for the user\'s review and nothing has been produced or built from it: every message about that deck then belongs to the skill that stopped, slide-plan, or slide-patch when the line names a patch. A change request there changes the plan and keeps the review open, and "Start building" ends it. A message starting with /slide-plan, /slide-patch or /slide-plan-build names that skill. When you cannot tell which kind of deck the user wants, ask once: "From your results, or a general deck?" (general → create-slide). Before planning, the brief must be complete: topic, audience, report time and at least one source: a folder, or a Claude Code session the user ran the experiments in, on this Mac (host local) or an SSH host. Read slides/<id>/plan/slide-plan.md if it exists; its header holds the brief. If the brief is incomplete, do not plan yet and do not ask in plain text: end your turn with a final message holding one short sentence and an <open-slide-brief> block, a JSON object with whatever you already know, shaped like {"topic":"…","audience":"…","report":"2026-12-12 14:00","length":"20 min","structure":"…","sources":[{"host":"local","path":"~/exp","fetch":"what to take from it","files":[]},{"host":"<ssh alias>","session":"<session id>","fetch":"…"}]}. The panel shows it as a form, saves the brief into the plan header and sends /slide-plan back to you. Write nothing after the block.';

const DECK_SLUG =
  "This deck's folder still has a placeholder name. Never rename or move the folder yourself: once the deck has content, end your final reply with a slug for it on a line of its own as <deck-slug>short-kebab-case-english-slug</deck-slug>, and open-slide renames the folder from it.";

export function systemPromptAppend(askInstruction: string): string {
  return [
    'You are running inside the open-slide dev server, driven from its in-app agent panel in the browser rather than a terminal.',
    'The workspace is an open-slide project: decks live under slides/<id>/index.tsx and the dev server hot-reloads every edit, so the user sees changes immediately.',
    'Use the project skills: create-slide to draft a new deck, apply-comments to resolve @slide-comment markers left by the inspector and @plan-comment markers left in the section flow, create-theme for themes, and slide-authoring as the technical reference before writing a page.',
    SLIDE_PLAN,
    PAGE_BY_PAGE,
    'Keep replies short and concrete: the panel is narrow. Prefer doing the work over describing it, and finish with a one-line summary of what changed.',
    askInstruction,
  ].join(' ');
}

export function buildTurnPrompt(text: string, context: AgentTurnContext | undefined): string {
  const lines = contextLines(context);
  if (lines.length === 0) return text;
  return `${text}\n\n<open-slide-context>\n${lines.join('\n')}\n</open-slide-context>`;
}

// Slide titles and selected text come from deck content, so they sit in their
// own tags with `<` escaped and can't close the context block.
const escapeTag = (s: string) => s.replace(/</g, '&lt;');

function contextLines(context: AgentTurnContext | undefined): string[] {
  if (!context?.slideId) return [];
  const file = `slides/${context.slideId}/index.tsx`;
  const lines: string[] = [];
  if (context.newDeck) {
    lines.push(
      `${file} is a blank deck created for this request. Draft the deck the user describes into it with the create-slide skill: replace the placeholder page, keep the slide id, and do not create another folder.`,
      'Ask the create-slide scoping questions in a single round, only for what the request leaves unclear; skip any it already answers.',
      PAGE_BY_PAGE,
      DECK_SLUG,
    );
    return lines;
  }
  lines.push(`The user is viewing slide "${context.slideId}": ${file}.`);
  if (UNTITLED_SLIDE_ID_RE.test(context.slideId)) lines.push(DECK_SLUG);
  if (context.slideTitle) {
    lines.push(`<slide-title>${escapeTag(context.slideTitle)}</slide-title>`);
  }
  if (context.pageNumber && context.totalPages) {
    lines.push(
      `They are on page ${context.pageNumber} of ${context.totalPages} (0-based index ${context.pageNumber - 1} in the default export array).`,
    );
  }
  if (context.selection) {
    const { line, column, tagName, text } = context.selection;
    lines.push(
      `They have selected a <${escapeTag(tagName)}> element at ${file}:${line}:${column}.${text ? ' Its text is in <selected-text>.' : ''} "This element" refers to it.`,
    );
    if (text) lines.push(`<selected-text>${escapeTag(text)}</selected-text>`);
  }
  if (context.planPick) {
    const { section, slide } = context.planPick;
    lines.push(
      slide === undefined
        ? `In the section flow they have picked a section of slides/${context.slideId}/plan/slide-plan.md, named in <picked-section>. "It", "this" and "this section" refer to that section.`
        : `In the section flow they have picked one slide of slides/${context.slideId}/plan/slide-plan.md: the slide titled <picked-slide> in the section <picked-section>. "It", "this" and "this slide" refer to that slide.`,
      `<picked-section>${escapeTag(section)}</picked-section>`,
    );
    if (slide !== undefined) lines.push(`<picked-slide>${escapeTag(slide)}</picked-slide>`);
  }
  if (context.pendingComments) {
    lines.push(
      `There are ${context.pendingComments} pending @slide-comment markers in this slide's source.`,
    );
  }
  if (context.pendingPlanComments) {
    lines.push(
      `There are ${context.pendingPlanComments} pending @plan-comment markers in slides/${context.slideId}/plan/slide-plan.md, left by the user in the section flow.`,
    );
  }
  return lines;
}

const DECK_SLUG_RE = /\s*<deck-slug>\s*([^<]*?)\s*<\/deck-slug>\s*/gi;

export function extractDeckSlug(text: string): string | null {
  let slug: string | null = null;
  for (const match of text.matchAll(DECK_SLUG_RE)) slug = match[1] || slug;
  return slug;
}

// Also drops a tag that is still streaming in, so the marker never flashes
// in the transcript.
export function stripDeckSlug(text: string): string {
  return text
    .replace(DECK_SLUG_RE, '\n')
    .replace(/\s*<deck-slug>[^<]*$/i, '')
    .trimEnd();
}

export function applyCommentsPrompt(slideId: string, planComments = 0): string {
  const pages = `every pending @slide-comment marker in slides/${slideId}/index.tsx`;
  if (!planComments) {
    return `Use the apply-comments skill to apply ${pages}, then remove the markers.`;
  }
  return `Use the apply-comments skill to apply every pending comment on this deck: first the @plan-comment markers in slides/${slideId}/plan/slide-plan.md, then ${pages}. Remove each marker you apply.`;
}

const QUESTIONS_RE = /<open-slide-questions>([\s\S]*?)<\/open-slide-questions>/i;

export const TEXT_QUESTIONS_INSTRUCTION =
  'You cannot ask the user anything interactively here, and nothing you print in the middle of a turn can be answered. When you need answers before continuing, stop working and end your turn with a final message holding only an <open-slide-questions> block: a JSON array of at most 4 questions shaped like [{"header":"Pages","question":"How many pages?","multiSelect":false,"options":[{"label":"6-10 (Recommended)","description":"Standard length"}]}], each with 2 to 4 options, written in the user\'s language. The panel shows them as a form and sends the answers back as your next message. Write nothing after the block and do not continue the task in the same turn.';

// Splits a reply written under TEXT_QUESTIONS_INSTRUCTION into its prose and
// questions. Returns null when the reply holds no usable block.
export function extractQuestionBlock(
  text: string,
): { text: string; questions: AgentQuestion[] } | null {
  const match = QUESTIONS_RE.exec(text);
  if (!match) return null;
  const body = match[1]
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return null;
  }
  const questions = parseQuestions({
    questions: Array.isArray(raw) ? raw : (raw as { questions?: unknown } | null)?.questions,
  });
  if (questions.length === 0) return null;
  return { text: text.replace(QUESTIONS_RE, '').trim(), questions };
}

export function answersPrompt(
  questions: AgentQuestion[],
  answers: Record<string, string> | null,
): string {
  if (!answers) {
    return 'I skipped your questions. Continue the task with your best judgement and sensible defaults.';
  }
  const lines = questions.map((q) => `- ${q.question} ${answers[q.question] || '(no answer)'}`);
  return `My answers:\n${lines.join('\n')}\n\nContinue the task with these answers.`;
}

// For agents whose history can't be rewound: the edited message goes on top
// of the old conversation, so the agent is told to set that part aside.
export function editedPrompt(original: string, text: string): string {
  return `I went back and edited an earlier message of mine. Treat everything after it in this conversation, including your replies, as discarded, and respond to the edited version instead. Files keep whatever changes were already made.\n\n<original-message>\n${escapeTag(original)}\n</original-message>\n\n${text}`;
}

// For agents rewound to before the edited message: their history forgets the
// later turns, but the files on disk still hold what those turns wrote.
export function rewoundPrompt(text: string): string {
  return `${text}\n\n<open-slide-note>I went back and edited this message. Files keep the changes made after it in the discarded part of this conversation, so read the current files before editing them.</open-slide-note>`;
}

export const START_BUILDING_PROMPT = 'Start building';

export const SLIDE_PLAN_PROMPT =
  "/slide-plan The brief is saved in the header of this deck's plan/slide-plan.md. Plan the deck from it, stop for my review, then produce and build it.";

export type PatchRequest = { change: string; structure: string; sources: BriefSource[] };

export function slidePatchPrompt({ change, structure, sources }: PatchRequest): string {
  const parts = [`/slide-patch ${change.trim() || 'Add the new part below to the plan.'}`];
  if (structure.trim()) parts.push(`Draft structure of the new part:\n${structure.trim()}`);
  const added = sources.filter(isFilledSource);
  if (added.length) {
    const lines = added.map((s) => {
      const where = s.session ? `session=${s.session}` : s.path.trim();
      return `- ${s.host}:${where}${s.fetch.trim() ? ` — ${s.fetch.trim()}` : ''}`;
    });
    parts.push(`New sources, already added to the plan header:\n${lines.join('\n')}`);
  }
  return parts.join('\n\n');
}

const BRIEF_RE = /<open-slide-brief>([\s\S]*?)<\/open-slide-brief>/i;

export function extractBriefBlock(
  text: string,
): { text: string; brief: Partial<StoryBrief> } | null {
  const match = BRIEF_RE.exec(text);
  if (!match) return null;
  const body = match[1]
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  let raw: unknown;
  try {
    raw = body ? JSON.parse(body) : {};
  } catch {
    raw = {};
  }
  return { text: text.replace(BRIEF_RE, '').trim(), brief: normalizeBrief(raw) };
}

export function stripBriefBlock(text: string): string {
  return text
    .replace(BRIEF_RE, '')
    .replace(/<open-slide-brief>[\s\S]*$/i, '')
    .trimEnd();
}
