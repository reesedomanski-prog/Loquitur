// Bar readiness: transcript parsing, subject matching, coverage scoring.
// Scoring mirrors the LOQUITUR web app: a subject is "covered" when its best matching
// grade is B- or better (or pass/in progress), "partial" below that, "missing" if absent.
// Score = (covered + 0.5 * partial) / subjects.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

export const GRADE_POINTS = { 'A+': 4.0, A: 4.0, 'A-': 3.67, 'B+': 3.33, B: 3.0, 'B-': 2.67, 'C+': 2.33, C: 2.0, 'C-': 1.67, 'D+': 1.33, D: 1.0, 'D-': 0.67, F: 0 };

// k = keywords matched on word boundaries against course titles
const UBE = [
  { id: 'contracts', name: 'Contracts & Sales', importance: 'critical', tested: 'MBE + essay', k: ['contracts?', 'sales', 'ucc'] },
  { id: 'torts', name: 'Torts', importance: 'critical', tested: 'MBE + essay', k: ['torts?'] },
  { id: 'civpro', name: 'Civil Procedure', importance: 'critical', tested: 'MBE + essay', k: ['civil procedure', 'civ pro', 'federal courts', 'federal practice'] },
  { id: 'conlaw', name: 'Constitutional Law', importance: 'critical', tested: 'MBE + essay', k: ['constitutional law', 'con law'] },
  { id: 'crim', name: 'Criminal Law & Procedure', importance: 'critical', tested: 'MBE + essay', k: ['criminal law', 'criminal procedure', 'crim pro'] },
  { id: 'evidence', name: 'Evidence', importance: 'critical', tested: 'MBE + essay', k: ['evidence'] },
  { id: 'property', name: 'Real Property', importance: 'critical', tested: 'MBE + essay', k: ['property', 'real estate', 'land use'] },
  { id: 'bizorg', name: 'Business Associations', importance: 'high', tested: 'Essay', k: ['corporations?', 'business associations?', 'business organizations?', 'agency', 'partnership'] },
  { id: 'family', name: 'Family Law', importance: 'high', tested: 'Essay', k: ['family law', 'domestic relations'] },
  { id: 'trusts', name: 'Trusts, Wills & Estates', importance: 'high', tested: 'Essay', k: ['trusts?', 'wills', 'estates?', 'decedents'] },
  { id: 'conflicts', name: 'Conflict of Laws', importance: 'high', tested: 'Essay', k: ['conflicts? of laws?', 'choice of law'] },
  { id: 'secured', name: 'Secured Transactions (UCC Art. 9)', importance: 'high', tested: 'Essay', k: ['secured transactions'] },
  { id: 'pr', name: 'Professional Responsibility', importance: 'critical', tested: 'MPRE', k: ['professional responsibility', 'legal profession', 'ethics'] },
];

// Georgia: MBE (50%) + 2 MPTs and 4 Board-written essays (50%). MPRE 75. NextGen begins July 2028.
// Essay subjects per the Georgia Office of Bar Admissions.
const GA = [
  { id: 'civpro', name: 'Federal Practice & Procedure (Civil Procedure)', importance: 'critical', tested: 'MBE + essay', k: ['civil procedure', 'civ pro', 'federal courts', 'federal practice'] },
  { id: 'conlaw', name: 'Constitutional Law', importance: 'critical', tested: 'MBE + essay', k: ['constitutional law', 'con law'] },
  { id: 'contracts', name: 'Contracts (incl. UCC Art. 2 Sales)', importance: 'critical', tested: 'MBE + essay', k: ['contracts?', 'sales'] },
  { id: 'crim', name: 'Criminal Law & Procedure', importance: 'critical', tested: 'MBE + essay', k: ['criminal law', 'criminal procedure', 'crim pro'] },
  { id: 'evidence', name: 'Evidence', importance: 'critical', tested: 'MBE + essay', k: ['evidence'] },
  { id: 'property', name: 'Real Property', importance: 'critical', tested: 'MBE + essay', k: ['property', 'real estate', 'land use'] },
  { id: 'torts', name: 'Torts', importance: 'critical', tested: 'MBE + essay', k: ['torts?'] },
  { id: 'gapp', name: 'Georgia Practice & Procedure', importance: 'high', tested: 'Essay (Georgia-specific)', k: ['georgia practice', 'georgia civil', 'georgia procedure', 'pretrial', 'civil practice'] },
  { id: 'bizorg', name: 'Business Organizations', importance: 'high', tested: 'Essay', k: ['corporations?', 'business associations?', 'business organizations?', 'agency', 'partnership'] },
  { id: 'family', name: 'Family Law', importance: 'high', tested: 'Essay', k: ['family law', 'domestic relations'] },
  { id: 'trusts', name: 'Trusts, Wills & Estates', importance: 'high', tested: 'Essay', k: ['trusts?', 'wills', 'estates?', 'decedents'] },
  { id: 'remedies', name: 'Non-Monetary Remedies', importance: 'high', tested: 'Essay', k: ['remedies', 'equit\\w*'] },
  { id: 'ucc3', name: 'UCC Art. 3 (Negotiable Instruments)', importance: 'high', tested: 'Essay', k: ['negotiable instruments', 'payment systems', 'commercial paper'] },
  { id: 'ethics', name: 'Professional Ethics', importance: 'critical', tested: 'Essay + MPRE (75)', k: ['professional responsibility', 'legal profession', 'ethics'] },
];

export const JURISDICTIONS = {
  GA: { name: 'Georgia', format: 'MBE (50%); 2 MPTs + 4 Georgia essays (50%). MPRE score of 75 required. NextGen exam begins July 2028.', subjects: GA },
  UBE: { name: 'UBE jurisdiction', format: 'MBE (50%), MEE (30%), MPT (20%).', subjects: UBE },
};

const GRADE_RE = '(A\\+|A-|A|B\\+|B-|B|C\\+|C-|C|D\\+|D-|D|F|S|U|P|CR|NC|W)';

/**
 * Parses law school transcript text into courses. Handles the common
 * "SUBJ NUM LEVEL Title Grade Credits QualityPoints" layout plus in-progress rows.
 */
export function parseTranscript(text) {
  const courses = [];
  let term = '', inProgress = false;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/ﬁ/g, 'fi').replace(/ﬃ/g, 'ffi').replace(/ﬀ/g, 'ff');
    const t = line.match(/Term:\s*(.+?)\s*$/);
    if (t) term = t[1];
    if (/COURSE\(S\) IN PROGRESS/i.test(line)) inProgress = true;
    // Graded row: SUBJ NUM LEVEL Title GRADE CREDITS [QP]
    let m = line.match(new RegExp(`^\\s*([A-Z]{2,5})\\s+(\\d{3,5}[A-Z]?)\\s+[A-Z]{1,3}\\s+(.+?)\\s+${GRADE_RE}\\s+(\\d+\\.\\d+)(?:\\s+\\d+\\.\\d+)?(?:\\s+\\S)?\\s*$`));
    if (m && !inProgress) {
      courses.push({ code: `${m[1]} ${m[2]}`, name: m[3].trim(), grade: m[4], credits: Number(m[5]), term, status: 'completed' });
      continue;
    }
    // In-progress row: SUBJ NUM LEVEL Title CREDITS
    m = line.match(/^\s*([A-Z]{2,5})\s+(\d{3,5}[A-Z]?)\s+[A-Z]{1,3}\s+(.+?)\s+(\d+\.\d+)\s*$/);
    if (m && inProgress) courses.push({ code: `${m[1]} ${m[2]}`, name: m[3].trim(), grade: 'IP', credits: Number(m[4]), term, status: 'in progress' });
  }
  return courses;
}

// Text from a PDF, keeping column gaps so transcript rows still parse. Uses pdftotext when it is
// installed; otherwise falls back to pdf.js (bundled), which macOS needs since it has no pdftotext.
export async function pdfToText(p) {
  try {
    return execFileSync('pdftotext', ['-layout', p, '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch { /* fall through to pdf.js */ }
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(p)), useSystemFonts: true, disableFontFace: true, verbosity: 0 }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const { items } = await page.getTextContent();
    const lines = [];
    for (const it of items) {
      if (!it.str) continue;
      const y = it.transform[5], x = it.transform[4];
      let line = lines.find(l => Math.abs(l.y - y) < 2.5);
      if (!line) lines.push(line = { y, parts: [] });
      line.parts.push({ x, w: it.width, s: it.str });
    }
    lines.sort((a, b) => b.y - a.y);
    pages.push(lines.map(l => {
      l.parts.sort((a, b) => a.x - b.x);
      let out = '', end = null;
      for (const pt of l.parts) {
        const cw = pt.s.length ? Math.max(pt.w / pt.s.length, 2) : 5;
        if (end !== null) {
          const gap = pt.x - end;
          if (gap > cw * 1.5) out += ' '.repeat(Math.max(2, Math.round(gap / cw)));
          else if (gap > cw * 0.15 && !out.endsWith(' ') && !pt.s.startsWith(' ')) out += ' ';
        }
        out += pt.s;
        end = pt.x + pt.w;
      }
      return out;
    }).join('\n'));
  }
  return pages.join('\n\f');
}

export async function readTranscriptFile(p) {
  if (p.toLowerCase().endsWith('.pdf')) {
    const text = await pdfToText(p);
    if (!text.trim()) throw new Error('No text found in the PDF (it may be a scanned image). Paste the transcript text instead.');
    return text;
  }
  return fs.readFileSync(p, 'utf8');
}

const matches = (subj, course) => subj.k.some(k => new RegExp(`\\b${k}\\b`, 'i').test(course.name));

export function assess(courses, jurisdiction = 'GA') {
  const j = JURISDICTIONS[jurisdiction] || JURISDICTIONS.UBE;
  let covered = 0, partial = 0;
  const rows = j.subjects.map(subj => {
    const hits = courses.filter(c => matches(subj, c) && !['W', 'U', 'NC', 'F'].includes(c.grade));
    let status = 'missing', best = null;
    if (hits.length) {
      // Prefer a letter grade, then a pass, then an in-progress course
      const rank = c => (GRADE_POINTS[c.grade] !== undefined ? 10 + GRADE_POINTS[c.grade] : c.grade === 'IP' ? 0 : 5);
      best = hits.reduce((a, b) => (rank(b) > rank(a) ? b : a));
      const pts = GRADE_POINTS[best.grade];
      status = best.grade === 'IP' ? 'in progress' : pts === undefined || pts >= 2.67 ? 'covered' : 'partial';
    }
    if (status === 'covered' || status === 'in progress') covered++;
    else if (status === 'partial') partial++;
    return { ...subj, status, courses: hits.map(h => `${h.name} (${h.grade})`) };
  });
  const score = Math.round(((covered + partial * 0.5) / j.subjects.length) * 100);

  const graded = courses.filter(c => GRADE_POINTS[c.grade] !== undefined);
  const gpaHours = graded.reduce((a, c) => a + c.credits, 0);
  const gpa = gpaHours ? graded.reduce((a, c) => a + GRADE_POINTS[c.grade] * c.credits, 0) / gpaHours : null;
  const earned = courses.filter(c => c.status === 'completed').reduce((a, c) => a + c.credits, 0);
  const ipCredits = courses.filter(c => c.status === 'in progress').reduce((a, c) => a + c.credits, 0);

  // Tests subjects (MBE + essay) are ranked by grade to find relative strengths/weaknesses
  const barGraded = rows
    .filter(r => r.status === 'covered' || r.status === 'partial')
    .map(r => {
      const g = r.courses.map(s => s.match(/\((.+)\)$/)[1]).filter(x => GRADE_POINTS[x] !== undefined);
      return { name: r.name, importance: r.importance, best: g.sort((a, b) => GRADE_POINTS[b] - GRADE_POINTS[a])[0] };
    })
    .filter(r => r.best);

  return { jurisdiction: j.name, format: j.format, score, covered, partial, missing: j.subjects.length - covered - partial, rows, gpa, earned, ipCredits, barGraded };
}

export function renderReport(a, courses) {
  const icon = { covered: '✓', 'in progress': '◐', partial: '~', missing: '✗' };
  const lines = [];
  lines.push(`# Bar readiness: ${a.jurisdiction}`);
  lines.push(`Exam format: ${a.format}`);
  lines.push(`\nCoverage score: **${a.score}%** (${a.covered} covered or in progress, ${a.partial} partial, ${a.missing} missing of ${a.rows.length} tested subjects)`);
  lines.push(`Law GPA from parsed grades: ${a.gpa ? a.gpa.toFixed(2) : 'n/a'} · Credits earned: ${a.earned} · In progress: ${a.ipCredits}`);
  lines.push('\n| | Subject | Tested | Importance | Your courses |');
  lines.push('|---|---|---|---|---|');
  for (const r of a.rows) lines.push(`| ${icon[r.status]} | ${r.name} | ${r.tested} | ${r.importance} | ${r.courses.join('; ') || 'none found'} |`);
  const gaps = a.rows.filter(r => r.status === 'missing');
  if (gaps.length) {
    lines.push('\n## Gaps');
    for (const g of gaps) lines.push(`- **${g.name}** (${g.tested}, ${g.importance}): not on transcript. ${g.importance === 'critical' ? 'Take the course if you can, or plan to learn it from scratch in bar prep.' : 'Consider the course, or budget extra bar prep time.'}`);
  }
  const weak = a.rows.filter(r => r.status === 'partial');
  if (weak.length) {
    lines.push('\n## Low grades in tested subjects');
    for (const w of weak) lines.push(`- **${w.name}**: ${w.courses.join('; ')}. Reinforce with practice questions and a condensed outline.`);
  }
  lines.push(`\n_Parsed ${courses.length} courses. Matching is by course title; check any subject marked wrong._`);
  return lines.join('\n');
}

export function analysisPrompt(a, courses, examLabel) {
  const transcript = courses.map(c => `${c.name}: ${c.grade} (${c.credits} cr, ${c.term}${c.status === 'in progress' ? ', in progress' : ''})`).join('\n');
  const checklist = a.rows.map(r => `${r.name} [${r.tested}, ${r.importance}]: ${r.status}${r.courses.length ? ' via ' + r.courses.join('; ') : ''}`).join('\n');
  return {
    system: 'You are Res, an expert bar exam preparation advisor for law students. Be specific, accurate, and practical. Do not invent requirements; rely on the exam format provided.',
    task: 'bar',
    prompt: `Analyze this law student's readiness for the ${a.jurisdiction} bar exam${examLabel ? ` (${examLabel})` : ''}.

EXAM FORMAT: ${a.format}

TRANSCRIPT:
${transcript}

SUBJECT COVERAGE (computed):
${checklist}

Provide these sections:
## Overall Readiness
A score out of 100 and 2-3 sentences explaining it.
## Strongest Areas
3 tested subjects where the student looks well prepared, citing grades.
## Priority Gaps
Up to 5, ranked by urgency, each with one concrete action.
## Remaining Semesters
Which courses to prioritize before graduation.
## Bar Prep Plan
A realistic timeline from now to the exam.`,
  };
}
