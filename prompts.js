// Res prompt library, ported from the LOQUITUR web app.
// Each builder returns { system, prompt, task } so it can run either through
// a configured provider or be handed back to the host agent to execute itself.

const DIFF_LABELS = {
  early: 'early-semester comprehension level',
  mid: 'midterm reinforcement level',
  final: 'final exam complexity level',
};

// full and attack match the web app's Outline Builder instructions word for word
const OUTLINE_TYPES = {
  full: `Create a comprehensive law school outline: condense the entire semester's case law, statutes, binding precedent and class notes into one cohesive legal roadmap optimized for a timed final exam.
- Translate judicial opinions into actionable black-letter law statements, using the professor's own wording from the notes wherever it appears.
- Break every rule into its elements, then list the key exceptions, defenses and limits.
- For each doctrine, synthesize the major case illustrations (facts in one line, holding, why it matters) alongside any classroom hypotheticals and the underlying policy rationales.
- Organize by topic and subtopic in the order an exam answer would analyze them, so the outline doubles as an issue-spotting tool and an open-book exam index for building structured, high-scoring essay answers.
- Aim for active application, not passive archiving: after each major topic, add a short "How to use on the exam" note.`,
  attack: `Create an attack outline (checklist): a hyper-condensed, 1-to-5-page cheat sheet designed to be used live during a timed exam.
- Lead with a master issue checklist in the order issues should be spotted, then one compact section per issue.
- Each section: a step-by-step analysis checklist (numbered questions to ask), the rule or test in a single line, elements as short bullets, key exceptions, and the one or two cases or formulas worth citing.
- Show multi-step tests as text flowcharts using arrows (e.g. "Offer? → Acceptance? → Consideration? → Defenses?"), not diagrams or code blocks.
- No case narratives, no policy essays, no full sentences where a phrase will do. Keep the whole thing within about five pages.`,
  checklist: 'Create a one-page exam checklist with every issue to spot, organized by topic, with brief rule triggers.',
};

export function outline({ courseName, type = 'full', notes, materials }) {
  const instr = OUTLINE_TYPES[type] || OUTLINE_TYPES.full;
  const hasMaterials = materials && !materials.startsWith('No materials');
  const prompt = notes
    ? `For the course "${courseName}", ${instr}\n\nPRIMARY SOURCE (student's own notes):\n${notes.slice(0, 40000)}${hasMaterials ? `\n\nSUPPLEMENTAL COURSE MATERIALS:\n${materials}` : ''}`
    : `For the course "${courseName}", ${instr}\n\nBase this on the following materials:\n${materials}`;
  return {
    system: 'You are Res, an expert law school outline builder. Create clear, well-organized, accurate legal outlines that would help a student prepare for exams.',
    prompt,
    task: 'outline_full',
  };
}

export function quiz({ courseName, qtype = 'mbe', difficulty = 'mid', topic, materials, weak }) {
  let topicClause = topic ? ` focused specifically on the topic: "${topic}"` : '';
  if (!topic && weak?.length) {
    topicClause = ` with emphasis on the student's weak areas: ${weak.map(w => `"${w.topic}" (${w.avg}% avg)`).join(', ')}`;
  }
  const system = 'You are Res, an expert law school quiz generator. Create challenging, pedagogically sound questions that test understanding of legal doctrines, rules, and analytical skills.';
  const level = DIFF_LABELS[difficulty] || DIFF_LABELS.mid;

  if (qtype === 'mbe') {
    return {
      system,
      task: 'normal',
      prompt: `Generate 5 MBE-style multiple choice questions at ${level} for the course "${courseName}"${topicClause}.

Format each question EXACTLY like this, with no deviations:
QUESTION: [full question text, may include a fact pattern]
A: [option text]
B: [option text]
C: [option text]
D: [option text]
===

Do NOT include the correct answer or any explanation. The student will answer first.

Base questions on these materials:
${materials}`,
    };
  }
  const labels = {
    short: 'short answer questions',
    'issue-spot': 'issue spotter questions with complex fact patterns',
    hypo: 'a full exam hypothetical with multiple embedded issues',
  };
  const count = qtype === 'hypo' ? 1 : 3;
  return {
    system,
    task: qtype === 'hypo' ? 'hypo' : 'normal',
    prompt: `Generate ${count} ${labels[qtype]} at ${level} for the course "${courseName}"${topicClause}.

Format each question EXACTLY like this, with no deviations:
QUESTION: [full question text, may include a detailed fact pattern]
===

Do NOT include answers, rubrics, or explanations. The student will answer first.

Base questions on these materials:
${materials}`,
  };
}

export function gradeMBE(questions, answers) {
  const body = questions
    .map((q, i) => `Question ${i + 1}: ${q.question}\nStudent selected: (${answers[i]}) ${q.options?.[answers[i]] ?? ''}`)
    .join('\n\n');
  return {
    system: 'You are Res, an expert law professor. Grade MBE answers clearly and educationally. Use ## for each question heading.',
    task: 'normal',
    prompt: `A law student just completed a multiple choice quiz. Grade their answers.

For EACH question:
1. State whether they were CORRECT or INCORRECT
2. Reveal the correct answer and letter
3. Briefly explain the controlling rule and why the correct answer is right
4. If wrong, explain why their choice was incorrect

End with a line in exactly this form: "TOTAL: X out of ${questions.length}", then 1-2 sentences of overall feedback.

Student's answers:
${body}`,
  };
}

export function gradeText(questions, answers) {
  const body = questions
    .map((q, i) => `--- QUESTION ${i + 1} ---\n${q.question}\n\n--- STUDENT ANSWER ${i + 1} ---\n${answers[i]}`)
    .join('\n\n');
  return {
    system: 'You are Res, an expert law professor. Grade each answer rigorously but constructively. Always produce a rubric first, then score against it.',
    task: 'grade_text',
    prompt: `You are a law professor grading a student's written quiz. Grade EACH answer using a detailed rubric.

For EACH question, use "## Question N: [brief topic]" as the heading and provide:

### Rubric
4-5 specific grading criteria with point values totaling 10 (e.g. Issue Identification, Rule Statement, Application, Counter-arguments, Conclusion).

### Scoring
Points earned per criterion with a one-sentence note.

### Total Score
**X / 10**

### Feedback
2-3 sentences on strengths and the most important area to improve.

${body}`,
  };
}

export function studyTool({ kind, courseName, materials }) {
  const system = 'You are Res, an expert law school AI tutor. Be thorough, accurate, and pedagogically sound.';
  const map = {
    'practice-questions': {
      task: 'normal',
      prompt: `Based on the following course materials for "${courseName}", generate 3 practice questions: 1 MBE-style multiple choice, 1 short answer, and 1 issue spotter. Include answers and explanations.\n\nMaterials:\n${materials}`,
    },
    'cold-call': {
      task: 'cold_call',
      prompt: `You are a law professor teaching "${courseName}". Based on the following materials, generate a realistic cold-call simulation with 5 Socratic-method questions that build on each other. Include the "correct" direction of analysis for each.\n\nMaterials:\n${materials}`,
    },
    'exam-hypo': {
      task: 'exam_hypo',
      prompt: `Create a full-length, exam-quality hypothetical fact pattern for "${courseName}" that tests multiple doctrines from the materials below. After the fact pattern, provide a model answer outline identifying all issues, applicable rules, and analysis framework (IRAC).\n\nMaterials:\n${materials}`,
    },
  };
  return { system, ...map[kind] };
}

export function bluebook({ mode, sourceType, details, format = 'full', citation, topic, jurisdiction }) {
  if (mode === 'generate') {
    return {
      system: 'You are Res, an expert in Bluebook legal citation format. Produce accurate citations following The Bluebook: A Uniform System of Citation (21st ed.).',
      task: 'cite_gen',
      prompt: `Generate a proper Bluebook citation (${format} form) for this ${sourceType || 'source'}:\n${details}\n\nReturn ONLY the formatted citation, nothing else.`,
    };
  }
  if (mode === 'fix') {
    return {
      system: 'You are Res, an expert in Bluebook legal citation format (21st ed.).',
      task: 'cite_fix',
      prompt: `Fix this citation to proper Bluebook format:\n${citation}\n\nReturn the corrected citation, then on a new line explain what was changed.`,
    };
  }
  const jNote = jurisdiction ? ` Focus on ${jurisdiction} law.` : '';
  return {
    system: 'You are Res, an expert legal writer. Draft paragraphs with accurate Bluebook citations to real authorities. If you are not confident an authority exists, say so rather than inventing one.',
    task: 'draft_cite',
    prompt: `Draft a well-written legal paragraph about: ${topic}.${jNote}\n\nInclude proper Bluebook citations to real, verifiable cases and statutes. Use footnote-style citation placement.`,
  };
}

export function reorganizeNotes(text) {
  return {
    system: 'You are Res, an expert at organizing law school notes.',
    task: 'normal',
    prompt: `Reorganize and structure these law school class notes into a clear, well-organized format using markdown headings (##), sub-headings, and bullet points. Preserve every substantive point from the original notes; do not drop content, only restructure and clarify it.\n\n${text}`,
  };
}

// Matches the web app's "Include Helpful Diagrams": a few small diagrams, each anchored to the part
// of the notes it explains, rather than one diagram of everything.
export function diagram(text) {
  return {
    system: 'You are Res. You add a few small, focused Mermaid.js diagrams to law school notes, only where a visual clarifies a specific test, decision path, exception structure, comparison, or sequence. Every diagram must be syntactically valid Mermaid and must reflect only what the notes say.',
    task: 'diagram',
    prompt: `Below are a law student's class notes. Do NOT diagram the notes as a whole. Instead, find the specific concepts in them that a small visual would make easier to learn, and make one focused diagram for each.

Good candidates:
- a multi-element test or rule (e.g. the elements of a claim, a standard of review)
- a step-by-step analysis or decision path (e.g. "if X, then ask Y; if not, Z")
- a rule with exceptions or branching outcomes
- a comparison of related doctrines, tiers, or standards
- a sequence or timeline of procedural stages

Rules:
- Make between 0 and 5 diagrams. Only include a diagram if it adds something the text does not already make obvious.
- Each diagram covers ONE concept and uses only content that appears in the notes.
- Keep each diagram small and readable: 4 to 12 nodes. Node labels under 8 words, in double quotes, e.g. A["Strict scrutiny"]. Plain alphanumeric node IDs.
- Use "graph TD" for hierarchies and decision paths, and "graph LR" for sequences and comparisons.
- For each diagram, give an ANCHOR: the exact heading or a short exact phrase from the notes where this concept is discussed.
- If no part of the notes would benefit from a diagram, return only the word NONE.

Format each diagram exactly like this, with nothing else:
## <Short title naming the concept>
ANCHOR: <exact heading or phrase from the notes>
graph TD
  A["..."] --> B["..."]

Notes:
${text}`,
  };
}

export function studyPlan(courses) {
  return {
    system: 'You are Res, a law school study planning assistant. Create practical, time-blocked study plans that incorporate spaced repetition and prevent burnout.',
    task: 'normal',
    prompt: `Create a detailed weekly study plan based on these courses, class meeting times, and upcoming assignments:\n\n${JSON.stringify(courses, null, 2)}\n\nToday is ${new Date().toDateString()}. Work around scheduled class times, include spaced repetition and breaks, and prioritize upcoming deadlines.`,
  };
}

// ── Parsers ──

export function parseMBE(text) {
  return text
    .split('===')
    .map(block => {
      block = block.trim();
      const q = block.match(/QUESTION:\s*([\s\S]+?)(?=\nA:)/i);
      const opts = ['A', 'B', 'C', 'D'].map(l => block.match(new RegExp(`^${l}:\\s*(.+)`, 'm')));
      if (!q || opts.some(o => !o)) return null;
      return { question: q[1].trim(), options: Object.fromEntries(opts.map((o, i) => ['ABCD'[i], o[1].trim()])) };
    })
    .filter(Boolean);
}

export function parseText(text) {
  return text
    .split('===')
    .map(b => b.trim().match(/QUESTION:\s*([\s\S]+)/i))
    .filter(Boolean)
    .map(m => ({ question: m[1].trim() }));
}

export function parseDiagrams(raw) {
  const cleaned = raw.replace(/```mermaid\n?/g, '').replace(/```\n?/g, '').trim();
  if (/^NONE\b/i.test(cleaned)) return [];
  const parts = cleaned.split(/^##\s+(.+)$/m);
  const out = [];
  for (let i = 1; i < parts.length; i += 2) {
    let code = (parts[i + 1] || '').trim();
    let anchor = '';
    const m = code.match(/^ANCHOR:\s*(.+)$/im);
    if (m) { anchor = m[1].trim(); code = code.replace(m[0], '').trim(); }
    if (code) out.push({ title: parts[i].trim(), anchor, code });
  }
  if (!out.length && cleaned) out.push({ title: 'Diagram', anchor: '', code: cleaned });
  return out;
}

/** Returns a 0-100 score, or null if no score could be found. */
export function extractScore(text, qtype, count) {
  if (qtype === 'mbe') {
    const m = text.match(/TOTAL:\s*(\d+)\s*(?:out of|\/)\s*(\d+)/i) || text.match(/(\d+)\s*(?:out of|\/)\s*(\d+)/i);
    if (m) return Math.round((Number(m[1]) / Number(m[2] || count)) * 100);
    return null;
  }
  const scores = [...text.matchAll(/(\d+(?:\.\d+)?)\s*\/\s*10\b/g)].map(m => Number(m[1]));
  if (!scores.length) return null;
  const relevant = scores.slice(-count); // the per-question totals come after rubric lines
  return Math.round((relevant.reduce((a, b) => a + b, 0) / (relevant.length * 10)) * 100);
}

// ── Case briefs (same formats as the web app's Case Briefs page) ──

export const BRIEF_FORMATS = {
  comprehensive: `Use exactly this structure (markdown):
# <Full case name>
**Citation:** <reporter citation> · **Court:** <court> · **Year:** <year>
## Procedural Posture
## Facts
(the legally relevant facts, in a short narrative)
## Issue(s)
(each as a yes/no question)
## Holding
(the answer to each issue, one or two sentences each)
## Rule of Law
## Reasoning
(the court's analysis step by step, with the key policy points; quote short key language from the opinion when you have it)
## Concurrence / Dissent
(the main points of each, or "None noted.")
## Disposition
## Significance & Exam Tips
(why this case is taught, how it's likely to come up on an exam, and related doctrines)
## Key Terms`,
  concise: `Use exactly this structure (markdown), short and to the point:
# <Full case name>
**Citation:** <reporter citation> · **Court:** <court> · **Year:** <year>
**Facts:** 2-4 sentences.
**Issue:** one question.
**Holding:** one sentence.
**Rule:** one sentence.
**Reasoning:**
- 2-3 bullets
**Takeaway:** one line on why this case matters.`,
};

export function caseBrief({ caseName, courseName, length = 'comprehensive', sourceText = '' }) {
  const fromSource = !!sourceText;
  return {
    system: 'You are Res, an expert law school tutor who writes accurate, exam-ready case briefs. Follow the requested structure exactly. Accuracy matters more than completeness.',
    task: length === 'comprehensive' ? 'hard' : 'normal',
    prompt: `Brief this case for a law student${courseName ? ` taking ${courseName}` : ''}.
Case requested: ${caseName || '(not given; identify it from the opinion provided)'}
${BRIEF_FORMATS[length] || BRIEF_FORMATS.comprehensive}

Accuracy rules (critical):
- ${fromSource ? 'The opinion text is provided. Base the brief ONLY on it, and quote short key language where it helps.' : 'No opinion text was provided, so brief it from your knowledge of this specific case.'}
- If you are not confident you know this specific case, reply with exactly "UNKNOWN_CASE:" followed by one or two sentences saying so and suggesting what the student may have meant. Never invent facts, holdings, judges, quotes, or citations.
- Don't make up pin cites or page numbers. If you're unsure of a detail (e.g. the exact year or reporter), leave it out rather than guess.
${courseName ? `- Emphasize the doctrine as it's taught in ${courseName}.` : ''}
${sourceText ? `\nOPINION TEXT:\n${sourceText.slice(0, 24000)}` : ''}`,
  };
}

// ── Syllabus import (same output shape as the web app's importer) ──

function twoWeekCalendar() {
  const out = [];
  const d = new Date();
  for (let i = 0; i < 14; i++) {
    const x = new Date(d); x.setDate(d.getDate() + i);
    out.push(`${x.toLocaleDateString('en-US', { weekday: 'short' })} ${x.toISOString().slice(0, 10)}`);
  }
  return `Today is ${d.toDateString()}. Next two weeks: ${out.join(', ')}.`;
}

export function syllabusExtract({ text, existingCourses = [] }) {
  return {
    system: 'You are Res, a meticulous assistant that turns law school syllabi into structured planner data. Return strict JSON only.',
    task: 'normal',
    prompt: `${twoWeekCalendar()}
The student's existing courses: ${existingCourses.join('; ') || 'none'}.
Below is a law school course syllabus. Extract everything needed to set the course up in the student's planner.

Return ONLY a JSON object, with no prose and no code fences, in exactly this shape:
{"name":"Civil Procedure","prof":"Prof. Jane Smith","credits":4,"room":"Room 214","time":"9:00 AM - 10:15 AM","days":["Mon","Wed"],"semester":"Fall 2026","aiPolicy":{"level":"study_only","summary":"one sentence"},"items":[{"name":"Read pp. 1-45: Pennoyer v. Neff","date":"2026-09-02","time":"","type":"reading"}],"recurring":[{"name":"Weekly reflection paragraph","weekday":"Fri","time":"12:00","start":"2026-09-04","end":"2026-11-20"}],"cancellations":[{"date":"2026-11-11","note":"Class canceled"}]}

Rules:
- name: the course title as students say it (leave out course numbers unless that's all there is).
- time: when the class meets, formatted exactly like "9:00 AM - 10:15 AM". days: only Mon, Tue, Wed, Thu, Fri, Sat, Sun. Use "" or [] when not stated.
- credits: a number, or null if not stated.
- aiPolicy.level: "prohibited" (AI may not be used on assignments), "study_only" (studying is fine, graded work must be the student's own), "cite" (allowed if disclosed, quoted, or cited), or "open" (no restriction). Use null if the syllabus says nothing about AI. summary: one plain sentence of what the syllabus actually requires.
- items: every dated reading, written assignment, paper, quiz, midterm, final exam, and other deadline. type is one of reading, assignment, paper, quiz, exam, other. date is YYYY-MM-DD. time is 24-hour HH:MM, or "".
- recurring: deadlines that repeat weekly on a set day (e.g. "due every Friday at noon"). Give the first and last date. Don't also list each occurrence in items.
- cancellations: class meetings the syllabus says are canceled or replaced (no class, holidays falling on a class day).
- If readings are listed by class session or week instead of by date, convert them to real dates using the meeting days and the semester's start date. Leave out anything you truly can't place on a date.
- Don't invent anything that isn't in the syllabus.

SYLLABUS TEXT:
${String(text).slice(0, 30000)}`,
  };
}

// ── Weekly plan (same JSON shape as the web app's weekly check-in) ──

export function weeklyPlan({ context, weekStart, days, lastWeek, goal }) {
  return {
    system: 'You are Res, a law school study coach who builds realistic, specific weekly plans. Return strict JSON only.',
    task: 'normal',
    prompt: `STUDENT CONTEXT:
${context}

PLAN THE WEEK of ${weekStart} (Mon) to ${days[6]} (Sun).
Days: ${days.join(', ')}.
Last week: ${lastWeek.hours}h studied (goal ${goal}h), ${lastWeek.completed}/${lastWeek.due} items due were completed.
Today is ${new Date().toISOString().slice(0, 10)}; only plan from today onward.

Return ONLY a JSON object, no prose and no code fences:
{"summary":"2-3 warm, direct sentences about the week ahead","recap":"one sentence on how last week went","focus":["3 short priorities"],"tasks":[{"date":"YYYY-MM-DD","title":"Read pp. 120-160: Hadley v. Baxendale","course":"exact course name, or \\"\\"","minutes":60,"kind":"reading|assignment|study|review|quiz|outline|rest","topic":"the topic, for quiz tasks"}]}
Rules:
- Every item due this week gets prep time on the days before it's due. Readings go before the class they're for.
- Add 2-3 short quizzes (kind "quiz", 20-30 min) on the weak areas, or on recent material if there are none.
- Keep days to about 3-5 hours and the week near the goal. Don't schedule over class times (skip canceled classes). Lighten the day after a big deadline.
- 2-6 tasks per day, dates only within this week, titles under 80 characters and specific.`,
  };
}

export function parseJSON(text, fallback = null) {
  const t = String(text || '').replace(/```(?:json)?/g, '').trim();
  const start = t.search(/[[{]/);
  if (start < 0) return fallback;
  for (let end = t.length; end > start; end--) {
    const ch = t[end - 1];
    if (ch !== '}' && ch !== ']') continue;
    try { return JSON.parse(t.slice(start, end)); } catch {}
  }
  return fallback;
}
