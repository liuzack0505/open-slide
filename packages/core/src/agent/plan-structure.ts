import { type PlanReview, parsePlanReview } from './brief-header.ts';
import { type PlanComment, parsePlanCommentLine } from './plan-comments.ts';

export type PlanSlide = {
  title: string;
  patch: number | null;
  bridge: string | null;
  comments: PlanComment[];
};

export type PlanSection = {
  name: string;
  patch: number | null;
  bridge: string | null;
  comments: PlanComment[];
  slides: PlanSlide[];
};

export type PlanStructure = {
  title: string;
  review: PlanReview | null;
  sections: PlanSection[];
};

// What the user picked in the section flow: a section, or one slide of it.
export type PlanPick = { section: string; slide?: string };

const SECTION_RE = /^## Section — (.+?)(?:\s+\(patch (\d+)\))?\s*$/;
const SLIDE_RE = /^### Slide — (.+?)(?:\s+\(patch (\d+)\))?\s*$/;
const BRIDGE_RE = /^Bridge:\s*(.*)$/;
// A slide's fields start here; a `Bridge:` further down is the slide's own text.
const FIELD_RE = /^(?:Title|Split|Assets|On-slide content|Notes):/;

export function parsePlanStructure(markdown: string): PlanStructure {
  const sections: PlanSection[] = [];
  let title = '';
  let section: PlanSection | null = null;
  let slide: PlanSlide | null = null;
  let bridgeAllowed = false;
  for (const line of markdown.split(/\r?\n/)) {
    const s = SECTION_RE.exec(line);
    if (s) {
      section = {
        name: s[1].trim(),
        patch: s[2] ? Number(s[2]) : null,
        bridge: null,
        comments: [],
        slides: [],
      };
      sections.push(section);
      slide = null;
      bridgeAllowed = true;
      continue;
    }
    if (!section) {
      title ||= /^#\s+(.*)$/.exec(line)?.[1].trim() ?? '';
      continue;
    }
    const p = SLIDE_RE.exec(line);
    if (p) {
      slide = {
        title: p[1].trim(),
        patch: p[2] ? Number(p[2]) : null,
        bridge: null,
        comments: [],
      };
      section.slides.push(slide);
      bridgeAllowed = true;
      continue;
    }
    const comment = parsePlanCommentLine(line);
    if (comment) {
      (slide ?? section).comments.push(comment);
      continue;
    }
    if (!bridgeAllowed) continue;
    const b = BRIDGE_RE.exec(line);
    if (b) {
      (slide ?? section).bridge = b[1].trim();
      bridgeAllowed = false;
    } else if (FIELD_RE.test(line)) {
      bridgeAllowed = false;
    }
  }
  return { title, review: parsePlanReview(markdown), sections };
}

export function planHasPick(plan: PlanStructure, pick: PlanPick): boolean {
  const section = plan.sections.find((s) => s.name === pick.section);
  if (!section) return false;
  return pick.slide === undefined || section.slides.some((s) => s.title === pick.slide);
}

export const pickLabel = (pick: PlanPick) =>
  pick.slide === undefined ? pick.section : `${pick.section} / ${pick.slide}`;

export function countPlanComments(plan: PlanStructure): number {
  let count = 0;
  for (const section of plan.sections) {
    count += section.comments.length;
    for (const slide of section.slides) count += slide.comments.length;
  }
  return count;
}

export function countBridges(plan: PlanStructure): number {
  let count = 0;
  for (const section of plan.sections) {
    if (section.bridge !== null) count += 1;
    for (const slide of section.slides) if (slide.bridge !== null) count += 1;
  }
  return count;
}
