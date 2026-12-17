export const meta = {
  name: "plain-english-eval",
  description:
    "Blind test of whether the Plain English rules make technical passages clearer, why, and which rule change to try next",
  whenToUse:
    "Before or after a change to the Plain English rules in AGENTS.md, or to measure whether the rules help on a new kind of document",
  phases: [
    {
      title: "Prepare",
      detail: "pick passages, write a comprehension quiz, extract the rules",
    },
    {
      title: "Rewrite",
      detail: "one rewriter per condition, blind to AGENTS.md",
    },
    {
      title: "Read",
      detail:
        "three blind readers in a Latin square, and one comparative judge",
    },
    { title: "Check", detail: "meaning changes and quiz grading" },
    {
      title: "Analyse",
      detail:
        "why each condition reads as it does, and the next rule change to test",
    },
  ],
};

// Without arguments, this compares the original passages, a rewrite with no
// rules and a rewrite with the current "Plain English" rules. Pass the full
// text of a candidate rules section as `args.variant` to compare the current
// rules with the candidate instead. Pass `args.base` as well to compare the
// candidate with a rule set that is not on the ref yet, such as the rules of
// a pull request that is still open.
//
// To compare two candidates on the same passages, resume from the run that
// picked them (`resumeFromRunId`): the Prepare call comes from the cache, and
// so does the rewrite with the current rules. A fresh run picks new passages,
// and its numbers cannot be compared with an earlier run.
//
// The rewriters, the readers and the judge are Explore agents, so they never
// load AGENTS.md: the only rules that they apply are the ones in the prompt.
// They also cannot open GLOSSARY.md, so a reader counts a term that the
// glossary defines as undefined. The total number of rereads is not a
// measure, and a rule tuned on one set of passages must be run on another.
// The results of the runs, and how much two runs of the same text differ,
// are in
// docs/notes/2026-12-17-a-blind-test-of-the-plain-english-rules.md.

// ---------- arguments ----------
const A = args || {};
const FILES = A.files || [
  "docs/specs/spec-shared-identification.md",
  "docs/specs/spec-cutover.md",
  "docs/migration/observatorio.md",
];
const REF = A.ref || "origin/main";
const COUNT = A.count || 6;
const RULES_FILE = A.rulesFile || "AGENTS.md";
const VARIANT = A.variant || null; // full text of a candidate rule set
const BASE = A.base || null; // full text of the rules for R, instead of the rules file
const ROT = (A.seed || 0) % 3;

const CAUSES = [
  "figurative-word",
  "undefined-term",
  "relative-clause-chain",
  "long-sentence",
  "passive-or-missing-actor",
  "fragment-missing-verb",
  "several-names-for-one-thing",
  "dense-numbers-or-detail",
  "jargon",
  "ambiguous-reference",
  "order-of-information",
  "other",
];

const PERSONA = `You are a Spanish software developer. Your first language is Spanish, and your English is B2: you read technical English every day, but idioms, figurative verbs, long chained sentences and undefined project terms slow you down. You know Keycloak, OpenID Connect, Docker and Django in general, but you are new to this project. Judge only as this reader. Do not judge style rules, only your own reading effort.`;

// ---------- schemas ----------
const PREP = {
  type: "object",
  properties: {
    rules: {
      type: "string",
      description: "the Plain English section of the rules file, verbatim",
    },
    passages: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          source: {
            type: "string",
            description: "file:startLine-endLine at the ref",
          },
          kind: {
            type: "string",
            description:
              "procedure, rule, definition, rationale, reference, or status",
          },
          text: { type: "string", description: "verbatim, markdown kept" },
          quiz: {
            type: "array",
            items: {
              type: "object",
              properties: { q: { type: "string" }, answer: { type: "string" } },
              required: ["q", "answer"],
            },
          },
        },
        required: ["id", "source", "kind", "text", "quiz"],
      },
    },
  },
  required: ["rules", "passages"],
};
const REWRITES = {
  type: "object",
  properties: {
    rewrites: {
      type: "array",
      items: {
        type: "object",
        properties: { id: { type: "string" }, text: { type: "string" } },
        required: ["id", "text"],
      },
    },
  },
  required: ["rewrites"],
};
const READING = {
  type: "object",
  properties: {
    readings: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          difficulty: { type: "number", description: "1 easy to 10 very hard" },
          rereads: {
            type: "array",
            items: {
              type: "object",
              properties: {
                start: {
                  type: "string",
                  description: "first words of the sentence",
                },
                cause: { type: "string", enum: CAUSES },
              },
              required: ["start", "cause"],
            },
          },
          answers: { type: "array", items: { type: "string" } },
        },
        required: ["id", "difficulty", "rereads", "answers"],
      },
    },
  },
  required: ["readings"],
};
const JUDGING = {
  type: "object",
  properties: {
    judgements: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          ranking: {
            type: "array",
            items: { type: "string" },
            description: 'labels from easiest to hardest, e.g. ["B","A","C"]',
          },
          why: {
            type: "string",
            description:
              "one or two sentences: what made the easiest one easy and the hardest one hard",
          },
        },
        required: ["id", "ranking", "why"],
      },
    },
  },
  required: ["judgements"],
};
const CHECKING = {
  type: "object",
  properties: {
    meaning: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          condition: { type: "string" },
          changes: {
            type: "array",
            items: {
              type: "object",
              properties: {
                kind: {
                  type: "string",
                  enum: [
                    "dropped",
                    "added",
                    "force-changed",
                    "scope-changed",
                    "subject-changed",
                    "other",
                  ],
                },
                original: { type: "string" },
                rewrite: { type: "string" },
              },
              required: ["kind", "original", "rewrite"],
            },
          },
        },
        required: ["id", "condition", "changes"],
      },
    },
    grades: {
      type: "array",
      items: {
        type: "object",
        properties: {
          reader: { type: "number" },
          id: { type: "string" },
          correct: { type: "array", items: { type: "boolean" } },
        },
        required: ["reader", "id", "correct"],
      },
    },
  },
  required: ["meaning", "grades"],
};
const ANALYSIS = {
  type: "object",
  properties: {
    verdict: {
      type: "string",
      description:
        "two or three sentences: does the rule set help, compared with the control, and how sure can we be with this sample",
    },
    byRule: {
      type: "array",
      items: {
        type: "object",
        properties: {
          rule: { type: "string" },
          effect: {
            type: "string",
            enum: ["helped", "no-visible-effect", "hurt", "not-exercised"],
          },
          evidence: { type: "string" },
        },
        required: ["rule", "effect", "evidence"],
      },
    },
    uncovered: {
      type: "array",
      items: { type: "string" },
      description:
        "causes of rereads that remain in the rules condition and that no rule names",
    },
    proposals: {
      type: "array",
      items: {
        type: "object",
        properties: {
          change: { type: "string" },
          evidence: { type: "string" },
          variantRules: {
            type: "string",
            description:
              "the full rules text with this one change applied, ready to pass as args.variant",
          },
        },
        required: ["change", "evidence", "variantRules"],
      },
    },
  },
  required: ["verdict", "byRule", "uncovered", "proposals"],
};

// ---------- prepare ----------
phase("Prepare");
const prep = await agent(
  `Prepare a blind readability test. Read only with \`git show ${REF}:<file>\`.

1. From these files at ${REF}: ${FILES.join(", ")}, pick ${COUNT} passages. Each passage is one to three consecutive paragraphs or one list, 70 to 200 words, that a reader can understand alone. Prefer passages that are dense or hard to read. Cover different kinds: procedure, rule, definition, rationale, reference, status. Skip code blocks and tables. Copy each passage verbatim, with its markdown. Give each an id p1, p2, ...
2. For each passage, write three comprehension questions whose answers are stated in the passage, and the answer from the passage. Ask about what matters: a condition, an exception, who does what, what happens first, a limit. A reader who understood the passage answers them; a reader who skimmed it does not.
3. Copy the section "Plain English" of \`${RULES_FILE}\` at ${REF}, verbatim, from its heading to the next heading.`,
  { label: "prepare", phase: "Prepare", schema: PREP },
);
const passages = prep.passages;
const ids = passages.map((p) => p.id);
log(`${passages.length} passages from ${FILES.length} files at ${REF}`);

const conditions = VARIANT ? ["O", "R", "V"] : ["O", "C", "R"];
const NAMES = {
  O: "original",
  C: "rewrite without rules",
  R: "rewrite with the current rules",
  V: "rewrite with the candidate rules",
};

// ---------- rewrite ----------
const BASE_REWRITE = `Rewrite each passage below so that this reader understands it at the first reading: a software developer whose first language is Spanish, with B2 English. Keep the meaning exactly: every fact, rule, condition, exception, reason and example stays, with the same force ("never" stays "never"). Add nothing and remove nothing. Keep commands, code, paths, names and numbers exactly as they are. Keep the markdown. Do not read any file: work only from the text here.`;
const block = (list) =>
  list.map((p) => `--- ${p.id} ---\n${p.text}`).join("\n\n");

function rewriter(cond) {
  const rules = cond === "R" ? BASE || prep.rules : VARIANT;
  const prompt = rules
    ? `${BASE_REWRITE}\n\nApply these writing rules:\n\n${rules}\n\nPassages:\n\n${block(passages)}`
    : `${BASE_REWRITE}\n\nUse your own judgement about how to make the text clearer.\n\nPassages:\n\n${block(passages)}`;
  return agent(prompt, {
    label: `rewrite:${cond}`,
    phase: "Rewrite",
    schema: REWRITES,
    agentType: "Explore",
  });
}
const rewriteConds = conditions.filter((c) => c !== "O");
const rw = await parallel(rewriteConds.map((c) => () => rewriter(c)));
const text = { O: {} };
passages.forEach((p) => {
  text.O[p.id] = p.text;
});
rewriteConds.forEach((c, i) => {
  text[c] = {};
  const got = (rw[i] && rw[i].rewrites) || [];
  got.forEach((r) => {
    text[c][r.id] = r.text;
  });
  ids.forEach((id) => {
    if (!text[c][id]) {
      log(`rewrite ${c} missing ${id}: the original is used`);
      text[c][id] = text.O[id];
    }
  });
});

// ---------- read ----------
// Reader k sees passage i in condition (i + k + ROT) mod 3, so each passage is read once in each condition.
const assign = [0, 1, 2].map((k) =>
  passages.map((p, i) => ({ id: p.id, cond: conditions[(i + k + ROT) % 3] })),
);
function reader(k) {
  const items = assign[k]
    .map((a) => {
      const p = passages.find((x) => x.id === a.id);
      return `--- ${a.id} ---\n${text[a.cond][a.id]}\n\nQuestions:\n${p.quiz.map((q, j) => `${j + 1}. ${q.q}`).join("\n")}`;
    })
    .join("\n\n");
  return agent(
    `${PERSONA}\n\nRead each passage once, as this reader would. For each passage:\n- list every sentence you had to read twice (its first words) and the main cause, from this list: ${CAUSES.join(", ")};\n- give a difficulty from 1 (easy) to 10 (very hard);\n- answer the questions from the passage alone, briefly. If the passage does not let you answer, say "unclear".\nDo not read any file.\n\n${items}`,
    {
      label: `reader:${k + 1}`,
      phase: "Read",
      schema: READING,
      agentType: "Explore",
    },
  );
}
const LABELS = ["A", "B", "C"];
const judgeOrder = passages.map((p, i) =>
  [0, 1, 2].map((j) => conditions[(i * 2 + j + ROT) % 3]),
);
function judge() {
  const items = passages
    .map((p, i) => {
      const vs = judgeOrder[i]
        .map((c, j) => `### Version ${LABELS[j]}\n${text[c][p.id]}`)
        .join("\n\n");
      return `--- ${p.id} ---\n${vs}`;
    })
    .join("\n\n");
  return agent(
    `${PERSONA}\n\nEach passage below comes in three versions, A, B and C, in no particular order. Rank the versions of each passage from the easiest to read to the hardest, and say why in one or two sentences. Do not try to find out which version is the original. Do not read any file.\n\n${items}`,
    { label: "judge", phase: "Read", schema: JUDGING, agentType: "Explore" },
  );
}
const [r1, r2, r3, jd] = await parallel([
  () => reader(0),
  () => reader(1),
  () => reader(2),
  () => judge(),
]);
const readers = [r1, r2, r3];

// ---------- check ----------
const meaningItems = passages
  .map((p) => {
    const vs = rewriteConds
      .map((c) => `### Rewrite ${c}\n${text[c][p.id]}`)
      .join("\n\n");
    return `--- ${p.id} ---\n### Original\n${p.text}\n\n${vs}`;
  })
  .join("\n\n");
const gradeItems = [];
readers.forEach((r, k) => {
  if (!r) return;
  r.readings.forEach((x) => {
    const p = passages.find((q) => q.id === x.id);
    if (!p) return;
    gradeItems.push(
      `reader ${k + 1}, ${x.id}:\n${p.quiz.map((q, j) => `Q${j + 1}: ${q.q}\n  key: ${q.answer}\n  given: ${x.answers[j] || "(none)"}`).join("\n")}`,
    );
  });
});
const chk = await agent(
  `Two tasks. Do not read any file.

1. Meaning. For each passage, compare each rewrite with the original. Assume that the meaning changed somewhere, and find where: a fact dropped or added, "must" or "never" changing force, a scope that widened or narrowed, a changed subject. Report every change with the original and rewritten words. Report an empty list when a rewrite keeps the meaning. Wording, order and splitting sentences are not changes of meaning.

${meaningItems}

2. Grading. For each reader and passage, mark each given answer correct when it states what the key states. An answer that is "unclear", or that states something the key does not, is not correct.

${gradeItems.join("\n\n")}`,
  { label: "check", phase: "Check", schema: CHECKING },
);

// ---------- metrics (plain code) ----------
const m = {};
conditions.forEach((c) => {
  m[c] = {
    difficulty: [],
    rereads: 0,
    causes: {},
    quizRight: 0,
    quizTotal: 0,
    rankSum: 0,
    rankN: 0,
    meaningChanges: 0,
  };
});
readers.forEach((r, k) => {
  if (!r) return;
  r.readings.forEach((x) => {
    const a = assign[k].find((y) => y.id === x.id);
    if (!a) return;
    const s = m[a.cond];
    s.difficulty.push(x.difficulty);
    s.rereads += x.rereads.length;
    x.rereads.forEach((rr) => {
      s.causes[rr.cause] = (s.causes[rr.cause] || 0) + 1;
    });
  });
});
((chk && chk.grades) || []).forEach((g) => {
  const a =
    assign[g.reader - 1] && assign[g.reader - 1].find((y) => y.id === g.id);
  if (!a) return;
  m[a.cond].quizRight += g.correct.filter(Boolean).length;
  m[a.cond].quizTotal += g.correct.length;
});
((jd && jd.judgements) || []).forEach((j) => {
  const i = ids.indexOf(j.id);
  if (i < 0) return;
  j.ranking.forEach((lab, pos) => {
    const c = judgeOrder[i][LABELS.indexOf(lab)];
    if (c) {
      m[c].rankSum += pos + 1;
      m[c].rankN += 1;
    }
  });
});
((chk && chk.meaning) || []).forEach((x) => {
  if (m[x.condition]) m[x.condition].meaningChanges += x.changes.length;
});
const mean = (a) =>
  a.length
    ? Math.round((10 * a.reduce((s, v) => s + v, 0)) / a.length) / 10
    : null;
const table = conditions.map((c) => ({
  condition: c,
  name: NAMES[c],
  meanDifficulty: mean(m[c].difficulty),
  rereads: m[c].rereads,
  quiz: `${m[c].quizRight}/${m[c].quizTotal}`,
  meanRank: m[c].rankN
    ? Math.round((10 * m[c].rankSum) / m[c].rankN) / 10
    : null,
  meaningChanges: c === "O" ? 0 : m[c].meaningChanges,
  causes: m[c].causes,
}));

// ---------- analyse ----------
phase("Analyse");
const analysis = await agent(
  `You analyse a blind readability test of the "Plain English" rules of this repository. The rules that were tested:

${conditions.includes("V") ? `Condition R used the current rules:\n\n${BASE || prep.rules}\n\nCondition V used this candidate:\n\n${VARIANT}` : prep.rules}

Conditions: ${conditions.map((c) => `${c} = ${NAMES[c]}`).join("; ")}. ${passages.length} passages; three readers with one persona each read every passage once, in a Latin square, so each condition was read ${passages.length} times. A judge ranked the three versions of every passage (rank 1 = easiest).

Results per condition:
${JSON.stringify(table, null, 2)}

The judge's reasons:
${((jd && jd.judgements) || []).map((j) => `${j.id}: ${j.ranking.map((l) => `${l}=${judgeOrder[ids.indexOf(j.id)][LABELS.indexOf(l)]}`).join(" > ")}. ${j.why}`).join("\n")}

Meaning changes found:
${JSON.stringify(
  ((chk && chk.meaning) || []).filter((x) => x.changes.length),
  null,
  2,
)}

The rewrites, for reference:
${rewriteConds.map((c) => `== ${c} ==\n${block(passages.map((p) => ({ id: p.id, text: text[c][p.id] })))}`).join("\n\n")}

Answer:
1. Verdict: ${conditions.includes("V") ? "does the candidate (V) make the text clearer than the current rules (R)" : "does the rule set make the text clearer than the rewrite without rules"}, and than the original? Weigh reading effort against meaning changes and quiz results: a rewrite that reads easily but changes the meaning has failed. Say how sure the sample lets us be. With six passages, two runs on the same text differed by up to six rereads, half a rank and one meaning change, so a smaller difference is noise.
2. For each rule, the effect you can see, with evidence from the causes, the judge's reasons or the rewrites.
3. The causes of rereads that remain in the rules condition and that no rule names.
4. Up to three proposals. Each changes one rule, adds one, or removes one, and cites the evidence. For each, give the full rules text with that one change applied, so that it can be tested as the next candidate. Write each rule positively: say what to write. Prefer the change with the most evidence. Propose nothing when the evidence does not support a change.`,
  { label: "analyse", phase: "Analyse", schema: ANALYSIS },
);

return {
  ref: REF,
  files: FILES,
  conditions: table,
  passages: passages.map((p) => ({ id: p.id, source: p.source, kind: p.kind })),
  judge: jd && jd.judgements,
  meaning: chk && chk.meaning,
  analysis,
  rewrites: text,
};
