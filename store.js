// Local JSON persistence. Replaces the web app's localStorage.
// Default location: ~/.loquitur/state.json (override with LOQUITUR_HOME).

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { selectCourseContext, courseContextItems, materialRole } from './context.js';

export { materialRole };

const HOME = process.env.LOQUITUR_HOME || path.join(os.homedir(), '.loquitur');
const FILE = path.join(HOME, 'state.json');

const EMPTY = { courses: [], quizResults: [], quizzes: {}, billableLog: [], citations: [], caseBriefs: [], weeklyCheckins: [] };

export function load() {
  try {
    return { ...EMPTY, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
  } catch {
    return structuredClone(EMPTY);
  }
}

/** Current revision of the saved file; the browser app uses it to tell whether it is up to date. */
export function rev() {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8')).syncRev || 0;
  } catch {
    return 0;
  }
}

export function save(state) {
  fs.mkdirSync(HOME, { recursive: true });
  state.syncRev = Math.max(rev(), state.syncRev || 0) + 1;
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, FILE);
}

export function newId() {
  return crypto.randomBytes(4).toString('hex');
}

export const statePath = FILE;

/** Find a course by id, name, prefix, or an obvious variation ("Con Law II" for "Constitutional Law II"). */
export function findCourse(state, ref) {
  if (!ref) return null;
  const r = String(ref).toLowerCase().trim();
  const hit = state.courses.find(c => c.id === ref) ||
    state.courses.find(c => c.name.toLowerCase() === r) ||
    state.courses.find(c => c.name.toLowerCase().startsWith(r));
  if (hit) return hit;
  const m = matchCourse(state, ref);
  return m && m.how !== 'similar' ? m.course : null;
}

// A syllabus lists topics the class may not have reached, so it must never drive question topics.
export function isSyllabusLike(m) {
  return materialRole(m) === 'syllabus';
}

/**
 * Context for outlines, quizzes, and study tools. Notes and lecture slides are what the class
 * covered and are the only allowed source of topics; readings support them; the syllabus is
 * reference only. Every material gets a share of the space (see context.js), so nothing is
 * silently cut off. `query` (a quiz topic, say) steers which parts of long readings are kept.
 */
export function courseContext(course, { budget = 90000, query = '' } = {}) {
  const { ctx, stats } = selectCourseContext(courseContextItems(course), { budget, query });
  if (!ctx) return { text: 'No materials uploaded yet. Generate based on common topics for this type of law course.', stats };
  let text = ctx;
  if (stats.hasCore || stats.hasReadings) {
    text += `\n\nGROUNDING RULES (strict):
- Use only rules, cases, and concepts that appear in the ${stats.hasCore ? 'CLASS MATERIALS AND NOTES' : 'COURSE READINGS'} above${stats.hasCore && stats.hasReadings ? ' (the assigned readings may deepen those topics)' : ''}.
- Do not test or outline topics that appear only in the syllabus, or that are typical of this course but absent from the materials.
- Lecture slides are often terse prompts. You may explain the doctrine behind a case or question the slides raise, but stay within the topics the slides cover.
- Some long items are excerpts (marked). Don't assume an excerpt is the whole document.`;
  }
  return { text, stats };
}

/** Backward-compatible string form. */
export function gatherCourseContext(course, opts) {
  return courseContext(course, opts).text;
}

/** One line telling the user how much of the course's material was used. */
export function contextNote(stats) {
  if (!stats || !stats.items) return '';
  if (!stats.excerpted.length) return `_Res read all ${stats.items} of this course's materials in full._`;
  return `_Res read ${stats.full} of ${stats.items} materials in full and excerpts of ${stats.excerpted.length} long ones (${stats.excerpted.slice(0, 4).join('; ')}${stats.excerpted.length > 4 ? '; …' : ''})._`;
}

// ── matching helpers ─────────────────────────────────────

/** Lowercase, drop punctuation, collapse spaces. */
export function normName(s) {
  return String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
}

const ROMAN = { i: '1', ii: '2', iii: '3', iv: '4', v: '5' };
const ABBREV = [
  [/\bcon law\b/g, 'constitutional law'], [/\bconlaw\b/g, 'constitutional law'], [/\bciv pro\b/g, 'civil procedure'],
  [/\bcivpro\b/g, 'civil procedure'], [/\bcrim pro\b/g, 'criminal procedure'], [/\bcrim law\b/g, 'criminal law'],
  [/\bprof resp\b/g, 'professional responsibility'], [/\bpr\b/g, 'professional responsibility'], [/\bbiz orgs?\b/g, 'business organizations'],
  [/\bbus orgs?\b/g, 'business organizations'], [/\bfed courts\b/g, 'federal courts'], [/\badmin law\b/g, 'administrative law'],
  [/\bip\b/g, 'intellectual property'], [/\bintro\b/g, 'introduction'], [/\badv\b/g, 'advanced'], [/\bjuris\b/g, 'jurisprudence'],
];
/** Canonical course key: expands common abbreviations and Roman numerals, drops course codes. */
export function courseKey(name) {
  let n = normName(name).replace(/\b[a-z]{2,5} ?\d{3,5}[a-z]?\b/g, ' ');
  for (const [re, rep] of ABBREV) n = n.replace(re, rep);
  n = n.split(' ').map(w => ROMAN[w] || w).filter(w => w && !['the', 'of', 'in', 'and', 'law'].includes(w) || w === 'law').join(' ');
  return n.replace(/\s+/g, ' ').trim();
}

/**
 * Finds the existing course a name most likely refers to.
 * Returns { course, how } with how = 'exact' | 'alias' | 'similar', or null.
 */
export function matchCourse(state, name) {
  const n = normName(name);
  let c = state.courses.find(x => normName(x.name) === n);
  if (c) return { course: c, how: 'exact' };
  const k = courseKey(name);
  c = state.courses.find(x => courseKey(x.name) === k);
  if (c) return { course: c, how: 'alias' };
  // Token overlap, numbers must agree (so "Con Law I" never matches "Con Law II")
  const toks = s => new Set(courseKey(s).split(' ').filter(Boolean));
  const nums = s => [...toks(s)].filter(t => /^\d+$/.test(t)).join(',');
  const a = toks(name);
  let best = null, bestScore = 0;
  for (const x of state.courses) {
    if (nums(x.name) !== nums(name)) continue;
    const b = toks(x.name);
    const inter = [...a].filter(t => b.has(t)).length;
    const score = inter / Math.max(a.size, b.size);
    if (score > bestScore) { bestScore = score; best = x; }
  }
  return best && bestScore >= 0.75 ? { course: best, how: 'similar' } : null;
}

/** Fingerprint of a material's text, ignoring whitespace and case. */
export function contentHash(text) {
  return crypto.createHash('sha1').update(String(text || '').toLowerCase().replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 16);
}

/** Finds a duplicate of `content`/`name` among a course's materials. */
export function findDuplicateMaterial(course, { name, content }) {
  const h = contentHash(content);
  const mats = course.materials || [];
  const same = mats.find(m => m.content && (m.hash || contentHash(m.content)) === h);
  if (same) return { material: same, reason: 'identical text' };
  // Same text with tiny differences (a re-export of the same file)
  const len = String(content || '').length;
  const near = mats.find(m => m.content && Math.abs(m.content.length - len) <= Math.max(40, len * 0.01) && normName(m.content.slice(0, 1500)) === normName(String(content).slice(0, 1500)));
  if (near) return { material: near, reason: 'nearly identical text' };
  return null;
}

/** Finds an item in a list by id, exact name, or the closest name. */
export function findByName(list, ref, getName = x => x.name) {
  if (!ref) return null;
  const r = normName(ref);
  return list.find(x => x.id === ref) || list.find(x => normName(getName(x)) === r) ||
    list.find(x => normName(getName(x)).startsWith(r)) || list.find(x => normName(getName(x)).includes(r)) || null;
}

/** Topics averaging under 65%, worst first. Mirrors getWeakAreas() in the web app. */
export function weakAreas(state, limit = 8) {
  const buckets = {};
  for (const r of state.quizResults) {
    // Agent entries store course/score; the web app's own quizzes store courseName/pct.
    const key = `${r.course || r.courseName || 'General'}|||${r.topic || 'General'}`;
    (buckets[key] ||= []).push(Number(r.score ?? r.pct) || 0);
  }
  const out = [];
  for (const [key, scores] of Object.entries(buckets)) {
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    if (avg < 65) {
      const [course, topic] = key.split('|||');
      out.push({ course, topic, avg: Math.round(avg), attempts: scores.length });
    }
  }
  return out.sort((a, b) => a.avg - b.avg).slice(0, limit);
}
