// Chooses what course material fits in an AI prompt. The same code runs in the browser app
// (copied into index.html) and in the agent server, so both pick material the same way.
//
// Nothing is silently dropped: every item gets a fair share of the space. Short items (most
// slide decks and notes) go in whole; long ones are cut down to their opening plus the sections
// that best match the request (the quiz topic, when there is one) or an even spread across the
// document when there isn't. The prompt says which items were excerpted.

const CTX_STOPWORDS = new Set('a an and are as at be but by for from has have in into is it its of on or that the their this to was were will with not no what which who whom how why when where than then there these those such can may might must shall should would could also any all each other more most some very just only about over under after before between through during without within upon v vs'.split(' '));

function ctxTerms(text) {
  return (String(text || '').toLowerCase().match(/[a-z][a-z0-9'-]{2,}/g) || []).filter(w => !CTX_STOPWORDS.has(w));
}

// Splits text into ~size-character pieces at paragraph (then line) boundaries.
function ctxChunks(text, size = 1400) {
  const paras = String(text || '').split(/\n\s*\n/);
  const out = [];
  let cur = '';
  const push = () => { if (cur.trim()) out.push(cur.trim()); cur = ''; };
  for (const p of paras) {
    if (p.length > size * 1.5) {
      push();
      const lines = p.split('\n');
      for (const l of lines) {
        if ((cur + '\n' + l).length > size && cur) push();
        cur += (cur ? '\n' : '') + l;
        while (cur.length > size * 1.5) { out.push(cur.slice(0, size)); cur = cur.slice(size); }
      }
      push();
    } else {
      if ((cur + '\n\n' + p).length > size && cur) push();
      cur += (cur ? '\n\n' : '') + p;
    }
  }
  push();
  return out;
}

// Picks chunks from one item to fill `limit` characters. Keeps the opening chunk, then the
// best-scoring chunks (by query terms) or an even spread, and returns them in original order.
function ctxExcerpt(text, limit, queryTerms, idf) {
  const chunks = ctxChunks(text);
  if (!chunks.length) return { text: '', excerpted: false };
  if (String(text).length <= limit) return { text: String(text), excerpted: false };
  const picked = new Set([0]);
  let used = chunks[0].length;
  let order;
  if (queryTerms.length) {
    const scores = chunks.map((c, i) => {
      const terms = ctxTerms(c);
      const tf = {};
      terms.forEach(t => { tf[t] = (tf[t] || 0) + 1; });
      let s = 0;
      for (const q of queryTerms) if (tf[q]) s += (1 + Math.log(tf[q])) * (idf[q] || 1);
      return { i, s: s / Math.sqrt(1 + terms.length / 80) };
    });
    order = scores.filter(x => x.i !== 0).sort((a, b) => b.s - a.s || a.i - b.i).map(x => x.i);
  } else {
    // Even spread: visit chunks in an order that keeps splitting the largest unvisited gap
    order = [];
    const step = chunks.length - 1;
    const seen = new Set([0]);
    for (let parts = 1; order.length < step && parts <= 64; parts *= 2) {
      for (let k = 1; k < parts * 2; k += 2) {
        const idx = Math.round((k / (parts * 2)) * step);
        if (!seen.has(idx)) { seen.add(idx); order.push(idx); }
      }
    }
    for (let i = 1; i < chunks.length; i++) if (!seen.has(i)) order.push(i);
  }
  for (const i of order) {
    if (used + chunks[i].length > limit) continue;
    picked.add(i);
    used += chunks[i].length;
  }
  const idxs = [...picked].sort((a, b) => a - b);
  let out = '';
  idxs.forEach((i, n) => {
    if (n > 0 && i !== idxs[n - 1] + 1) out += '\n\n[…]\n\n';
    else if (n > 0) out += '\n\n';
    out += chunks[i];
  });
  if (idxs[idxs.length - 1] !== chunks.length - 1) out += '\n\n[…]';
  return { text: out, excerpted: true, share: Math.round((used / String(text).length) * 100) };
}

// Fits a group of items into `budget` characters. Equal shares, with space a short item doesn't
// need passed on to the longer ones (water-filling). With a query, more relevant items get more.
function ctxFitGroup(items, budget, queryTerms, idf) {
  if (!items.length || budget <= 0) return items.map(it => ({ ...it, text: '', excerpted: true, share: 0 }));
  const total = items.reduce((a, it) => a + it.text.length, 0);
  if (total <= budget) return items.map(it => ({ ...it, excerpted: false }));
  const weight = items.map(it => {
    if (!queryTerms.length) return 1;
    const terms = ctxTerms(it.label + ' ' + it.text.slice(0, 20000));
    const set = new Set(terms);
    const hit = queryTerms.reduce((a, q) => a + (set.has(q) ? (idf[q] || 1) : 0), 0);
    return 1 + Math.min(3, hit / Math.max(1, queryTerms.length));
  });
  const alloc = new Array(items.length).fill(0);
  let open = items.map((_, i) => i);
  let left = budget;
  while (open.length && left > 1) {
    const wsum = open.reduce((a, i) => a + weight[i], 0);
    const next = [];
    let spent = 0;
    for (const i of open) {
      const share = (left * weight[i]) / wsum;
      const need = items[i].text.length - alloc[i];
      if (need <= share) { alloc[i] += need; spent += need; }
      else next.push(i);
    }
    if (next.length === open.length) {
      for (const i of open) alloc[i] += (left * weight[i]) / wsum;
      left = 0;
      break;
    }
    left -= spent;
    open = next;
  }
  return items.map((it, i) => {
    if (alloc[i] >= it.text.length) return { ...it, excerpted: false };
    const ex = ctxExcerpt(it.text, Math.max(600, Math.floor(alloc[i])), queryTerms, idf);
    return { ...it, text: ex.text, excerpted: ex.excerpted, share: ex.share };
  });
}

/**
 * items: [{ label, text, role }] where role is 'notes' (the student's own notes), 'slides'
 * (lecture slides/handouts: what class covered), 'reading' (assigned readings), or 'syllabus'.
 * Returns { ctx, stats } where ctx is the prompt text and stats lists what was excerpted.
 */
function selectCourseContext(items, { budget = 90000, query = '' } = {}) {
  const clean = items.filter(it => it.text && String(it.text).trim()).map(it => ({ ...it, text: String(it.text) }));
  const syllabi = clean.filter(it => it.role === 'syllabus');
  const core = clean.filter(it => it.role === 'notes' || it.role === 'slides');
  const readings = clean.filter(it => it.role === 'reading');

  const queryTerms = [...new Set(ctxTerms(query))];
  const idf = {};
  if (queryTerms.length) {
    const docs = clean.flatMap(it => ctxChunks(it.text)).map(c => new Set(ctxTerms(c)));
    for (const q of queryTerms) idf[q] = Math.log(1 + docs.length / (1 + docs.filter(d => d.has(q)).length));
  }

  // The syllabus is reference only; keep its schedule section, which follows the policies
  const sylText = syllabi.map(s => {
    const at = s.text.search(/course (outline|plan|schedule)|reading assignments|class schedule|topics and readings|week 1\b/i);
    return `--- ${s.label} ---\n${(at > 0 ? s.text.slice(at) : s.text)}`;
  }).join('\n\n').slice(0, 5000);
  let room = budget - sylText.length - 1500;

  const coreLen = core.reduce((a, it) => a + it.text.length, 0);
  const readLen = readings.reduce((a, it) => a + it.text.length, 0);
  // Class material gets first claim on the space; readings get at least a third when both compete
  let coreBudget = Math.min(coreLen, readings.length ? Math.max(room * 0.67, room - readLen) : room);
  const coreFit = ctxFitGroup(core, coreBudget, queryTerms, idf);
  const coreUsed = coreFit.reduce((a, it) => a + it.text.length, 0);
  const readFit = ctxFitGroup(readings, room - coreUsed, queryTerms, idf);

  const fmt = it => `--- ${it.label}${it.excerpted ? ` (excerpt: about ${it.share || 0}% of it, ${queryTerms.length ? 'the sections most relevant to this request' : 'its opening and sections spread across it'})` : ''} ---\n${it.text}`;
  const hasCore = coreFit.length > 0;
  let ctx = '';
  if (hasCore) ctx += `CLASS MATERIALS AND NOTES (what the class has actually covered):\n${coreFit.map(fmt).join('\n\n')}\n\n`;
  if (readFit.length) ctx += `${hasCore ? 'ASSIGNED READINGS (use to support and deepen topics the class covered)' : 'COURSE READINGS'}:\n${readFit.map(fmt).join('\n\n')}\n\n`;
  if (sylText) ctx += `SYLLABUS (reference only; it lists topics the class may NOT have reached; never choose a topic from it):\n${sylText}\n\n`;

  const all = [...coreFit, ...readFit];
  const stats = {
    items: all.length,
    full: all.filter(it => !it.excerpted).length,
    excerpted: all.filter(it => it.excerpted).map(it => it.label),
    hasNotes: core.some(it => it.role === 'notes'),
    hasCore,
    hasReadings: readFit.length > 0,
  };
  return { ctx: ctx.trim(), stats };
}

// Decides what role a stored material plays. Uses its saved kind when there is one, else guesses.
function materialRole(m) {
  if (m.kind === 'syllabus' || m.type === 'syllabus') return 'syllabus';
  if (m.kind === 'slides' || m.kind === 'notes') return m.kind === 'notes' ? 'notes' : 'slides';
  if (m.kind === 'reading') return 'reading';
  const name = String(m.name || '').toLowerCase();
  if (/syllabus|course\s*info|reading\s*list/.test(name)) return 'syllabus';
  const head = String(m.content || '').slice(0, 4000).toLowerCase();
  if (/\bsyllabus\b|office hours|grading policy|attendance policy/.test(head)) return 'syllabus';
  if (/slide|deck|lecture|\bpp[_ ]*\d|\bpp\b|powerpoint|\.pptx?\b|class \d+|handout|\bvideo\b/.test(name)) return 'slides';
  if (/notes?\b|outline/.test(name)) return 'notes';
  return 'reading';
}

// Turns a course into selectCourseContext items.
function courseContextItems(course) {
  const items = [];
  for (const n of course.notes || []) if (n.text) items.push({ label: `Student note (${String(n.createdAt || '').slice(0, 10)})`, text: n.text, role: 'notes' });
  if (course.outlineNotes) items.push({ label: course.googleDocUrl ? `Student's linked Google Doc notes${course.googleDocSyncedAt ? ` (synced ${String(course.googleDocSyncedAt).slice(0, 10)})` : ''}` : 'Notes loaded on the Outlines page', text: course.outlineNotes, role: 'notes' });
  for (const m of course.materials || []) if (m.content) items.push({ label: m.name || 'Material', text: m.content, role: materialRole(m) });
  return items;
}

export { selectCourseContext, courseContextItems, materialRole, ctxTerms, ctxChunks };
