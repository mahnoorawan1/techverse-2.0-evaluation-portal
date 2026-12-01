// Pure competition-results calculation. Input rows come from existing admin-only
// read models (list_admin_judge_progress, list_admin_evaluation_details) and
// the rubric tables; nothing here touches the database.
//
// Official rules:
// - Only projects marked "exhibited" are eligible for competitive rankings.
//   Registered projects remain visible as pending; "not_exhibited" and
//   "withdrawn" projects are excluded from rankings.
// - A project is complete only when exactly EXPECTED_JUDGES active, assigned
//   judges have each SUBMITTED their evaluation set AND a submitted evaluation
//   for this project with every rubric criterion scored. Drafts never count and
//   missing marks are never treated as zero.
// - combined = sum of the judges' totals (/150); average = combined / 3 (/50).
// - Ranking: combined score descending, within each category. The rubric data
//   has no criterion-priority tie-break configured, so equal combined scores
//   share a joint position (standard competition ranking: 1, 1, 3).

export const EXPECTED_JUDGES = 3;
export const CRITERIA_PER_RUBRIC = 5;
export const CRITERION_MAX = 10;
export const JUDGE_MAX = CRITERIA_PER_RUBRIC * CRITERION_MAX; // 50
export const COMBINED_MAX = JUDGE_MAX * EXPECTED_JUDGES; // 150
export const ELIGIBLE_STATUSES = new Set(['exhibited']);
export const CATEGORY_ORDER = [
  'hardware-innovation', 'software-development', 'poster-design-competition', 'final-year-design-project',
];

const round2 = (value) => Math.round(value * 100) / 100;
const byName = (a, b) => a.name.localeCompare(b.name);

function levelFor(levels, score) {
  if (score === null || score === undefined) return null;
  const level = levels.find((item) => score >= item.minScore && score <= item.maxScore);
  return level ? { key: level.key, name: level.name, description: level.description } : null;
}

function indexInputs({ judgeProgress, evaluationRows, criteria, levels }) {
  const judgesByCategory = new Map();
  for (const row of judgeProgress) {
    if (!row.category_id) continue; // active judge without an active assignment
    if (!judgesByCategory.has(row.category_id)) judgesByCategory.set(row.category_id, []);
    const list = judgesByCategory.get(row.category_id);
    if (!list.some((judge) => judge.id === row.judge_user_id)) {
      list.push({ id: row.judge_user_id, name: row.judge_display_name, setStatus: row.submission_status });
    }
  }
  for (const list of judgesByCategory.values()) list.sort(byName);

  const evaluations = new Map();
  for (const row of evaluationRows) {
    const key = `${row.judge_user_id}:${row.project_id}`;
    if (!evaluations.has(key)) {
      evaluations.set(key, { id: row.evaluation_id, status: row.evaluation_status, submittedAt: row.submitted_at, scores: new Map() });
    }
    evaluations.get(key).scores.set(Number(row.criterion_order), row.score === null ? null : Number(row.score));
  }

  const levelsByCriterion = new Map();
  for (const row of levels) {
    if (!levelsByCriterion.has(row.criterion_id)) levelsByCriterion.set(row.criterion_id, []);
    levelsByCriterion.get(row.criterion_id).push({
      key: row.level_key, name: row.level_name, order: Number(row.sort_order),
      minScore: Number(row.min_score), maxScore: Number(row.max_score), description: row.description,
    });
  }
  for (const list of levelsByCriterion.values()) list.sort((a, b) => a.order - b.order);

  // The category's current published rubric (highest version) defines the criteria rows.
  const rubricByCategory = new Map();
  for (const row of criteria) {
    if (row.rubric_status !== 'published') continue;
    const current = rubricByCategory.get(row.category_id);
    if (!current || Number(row.version_no) > current.version) {
      rubricByCategory.set(row.category_id, { id: row.rubric_id, version: Number(row.version_no), criteria: [] });
    }
  }
  for (const row of criteria) {
    const rubric = rubricByCategory.get(row.category_id);
    if (!rubric || rubric.id !== row.rubric_id) continue;
    rubric.criteria.push({
      id: row.criterion_id, order: Number(row.sort_order), name: row.criterion_name,
      maxScore: Number(row.max_score), levels: levelsByCriterion.get(row.criterion_id) || [],
    });
  }
  for (const rubric of rubricByCategory.values()) rubric.criteria.sort((a, b) => a.order - b.order);

  return { judgesByCategory, evaluations, rubricByCategory };
}

function evaluateProject(project, index) {
  const judges = index.judgesByCategory.get(project.category_id) || [];
  const rubric = index.rubricByCategory.get(project.category_id);
  const criterionCount = rubric?.criteria.length || CRITERIA_PER_RUBRIC;

  const judgeResults = judges.map((judge) => {
    const evaluation = index.evaluations.get(`${judge.id}:${project.project_id}`);
    const scores = evaluation ? [...evaluation.scores.values()] : [];
    const allScored = scores.length === criterionCount && scores.every((score) => Number.isInteger(score));
    const counted = Boolean(evaluation) && evaluation.status === 'submitted'
      && judge.setStatus === 'submitted' && allScored;
    let state = 'not_started';
    if (counted) state = 'submitted';
    else if (evaluation?.status === 'submitted') state = 'incomplete';
    else if (evaluation) state = 'draft';
    return {
      id: judge.id, name: judge.name, setStatus: judge.setStatus, state, counted,
      evaluationId: evaluation?.id ?? null, submittedAt: counted ? evaluation.submittedAt : null,
      total: counted ? scores.reduce((sum, score) => sum + score, 0) : null,
      scoresByOrder: counted ? evaluation.scores : null,
    };
  });

  const eligible = ELIGIBLE_STATUSES.has(project.participation_status);
  const countedJudges = judgeResults.filter((judge) => judge.counted).length;
  const complete = eligible && judges.length === EXPECTED_JUDGES && countedJudges === EXPECTED_JUDGES;
  const combined = complete ? judgeResults.reduce((sum, judge) => sum + judge.total, 0) : null;

  return {
    id: project.project_id, name: project.project_name, participationStatus: project.participation_status,
    categoryId: project.category_id, categoryKey: project.category_key, categoryName: project.category_name,
    eligible, complete,
    assignedJudgeCount: judges.length, submittedJudgeCount: countedJudges, expectedJudgeCount: EXPECTED_JUDGES,
    combinedScore: combined, averageScore: complete ? round2(combined / EXPECTED_JUDGES) : null,
    position: null, tied: false, status: complete ? 'complete' : 'pending',
    judges: judgeResults, rubric,
  };
}

function rankCategory(projects) {
  const complete = projects.filter((project) => project.complete);
  for (const project of complete) {
    project.position = 1 + complete.filter((other) => other.combinedScore > project.combinedScore).length;
    project.tied = complete.some((other) => other !== project && other.combinedScore === project.combinedScore);
  }
  return [...projects].sort((a, b) => {
    if (a.complete !== b.complete) return a.complete ? -1 : 1;
    if (a.complete) return a.position - b.position || a.name.localeCompare(b.name);
    return a.name.localeCompare(b.name);
  });
}

function summarize(project) {
  return {
    id: project.id, name: project.name, participationStatus: project.participationStatus,
    status: project.status, position: project.position, tied: project.tied,
    combinedScore: project.combinedScore, averageScore: project.averageScore,
    submittedJudgeCount: project.submittedJudgeCount, assignedJudgeCount: project.assignedJudgeCount,
    expectedJudgeCount: project.expectedJudgeCount,
  };
}

function buildAll(inputs) {
  const index = indexInputs(inputs);
  const categories = new Map();
  for (const project of inputs.projects) {
    if (!categories.has(project.category_id)) {
      categories.set(project.category_id, {
        id: project.category_id, key: project.category_key, name: project.category_name, projects: [], excluded: [],
      });
    }
    const evaluated = evaluateProject(project, index);
    const category = categories.get(project.category_id);
    if (evaluated.eligible) category.projects.push(evaluated);
    else category.excluded.push(evaluated);
  }
  for (const category of categories.values()) category.projects = rankCategory(category.projects);
  const order = (key) => (CATEGORY_ORDER.includes(key) ? CATEGORY_ORDER.indexOf(key) : CATEGORY_ORDER.length);
  return [...categories.values()].sort((a, b) => order(a.key) - order(b.key) || a.name.localeCompare(b.name));
}

export function buildResultsOverview(inputs) {
  return {
    scoring: { expectedJudges: EXPECTED_JUDGES, judgeMax: JUDGE_MAX, combinedMax: COMBINED_MAX, tieBreak: 'joint_position' },
    categories: buildAll(inputs).map((category) => {
      const completeCount = category.projects.filter((project) => project.complete).length;
      const eligibleCount = category.projects.length;
      return {
        id: category.id, key: category.key, name: category.name,
        eligibleCount, completeCount, pendingCount: eligibleCount - completeCount,
        excludedCount: category.excluded.length,
        excluded: category.excluded.map((project) => ({ id: project.id, name: project.name, participationStatus: project.participationStatus })),
        resultStatus: eligibleCount > 0 && completeCount === eligibleCount ? 'finalized' : 'pending',
        podium: category.projects.filter((project) => project.complete && project.position <= 3).map(summarize),
        projects: category.projects.map(summarize),
      };
    }),
  };
}

export function buildProjectResult(inputs, projectId) {
  for (const category of buildAll(inputs)) {
    const project = [...category.projects, ...category.excluded].find((item) => item.id === projectId);
    if (!project) continue;
    const criteria = (project.rubric?.criteria || []).map((criterion) => {
      const marks = project.judges.map((judge) => {
        const score = judge.counted ? judge.scoresByOrder.get(criterion.order) ?? null : null;
        return { judgeId: judge.id, score, level: levelFor(criterion.levels, score) };
      });
      const counted = marks.filter((mark) => mark.score !== null);
      return {
        id: criterion.id, order: criterion.order, name: criterion.name, maxScore: criterion.maxScore,
        levels: criterion.levels.map(({ key, name, minScore, maxScore, description }) => ({ key, name, minScore, maxScore, description })),
        marks,
        total: project.complete ? counted.reduce((sum, mark) => sum + mark.score, 0) : null,
        totalMax: criterion.maxScore * EXPECTED_JUDGES,
      };
    });
    return {
      scoring: { expectedJudges: EXPECTED_JUDGES, judgeMax: JUDGE_MAX, combinedMax: COMBINED_MAX, tieBreak: 'joint_position' },
      project: { ...summarize(project), categoryId: category.id, categoryKey: category.key, categoryName: category.name, eligible: project.eligible },
      judges: project.judges.map(({ id, name, setStatus, state, counted, submittedAt, total }) => ({
        id, name, setStatus, state, counted, submittedAt, total, totalMax: JUDGE_MAX,
      })),
      criteria,
      rubric: project.rubric ? { id: project.rubric.id, version: project.rubric.version } : null,
    };
  }
  return null;
}
