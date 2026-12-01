import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProjectResult, buildResultsOverview } from '../src/results/compute-results.js';

// Synthetic fixture (test-only): one category, three judges, five criteria.
const CAT = 'c0000000-0000-4000-8000-000000000001';
const RUBRIC = 'r0000000-0000-4000-8000-000000000001';
const judges = ['j1', 'j2', 'j3'].map((id, i) => ({ id, name: `Judge ${i + 1}` }));
const criteria = [1, 2, 3, 4, 5].map((order) => ({
  criterion_id: `crit-${order}`, rubric_id: RUBRIC, category_id: CAT, rubric_status: 'published',
  version_no: 1, sort_order: order, criterion_name: `Criterion ${order}`, max_score: 10,
}));
const levels = criteria.flatMap((c) => [
  ['poor', 'Poor', 1, 0, 2], ['satisfactory', 'Satisfactory', 2, 3, 5], ['good', 'Good', 3, 6, 8], ['excellent', 'Excellent', 4, 9, 10],
].map(([key, name, order, min, max]) => ({
  criterion_id: c.criterion_id, level_key: key, level_name: name, sort_order: order, min_score: min, max_score: max, description: `${name} for ${c.criterion_name}`,
})));

function project(id, name, status = 'exhibited') {
  return { project_id: id, project_name: name, participation_status: status, category_id: CAT, category_key: 'software-development', category_name: 'Software Development' };
}
function progress(setStatus = 'submitted', judgeList = judges) {
  return judgeList.map((j) => ({ judge_user_id: j.id, judge_display_name: j.name, category_id: CAT, submission_status: setStatus }));
}
function evaluation(judgeId, projectId, scores, status = 'submitted') {
  return scores.map((score, i) => ({
    evaluation_id: `e-${judgeId}-${projectId}`, judge_user_id: judgeId, project_id: projectId, category_id: CAT,
    evaluation_status: status, submitted_at: status === 'submitted' ? '2026-12-02T10:00:00Z' : null,
    criterion_id: `crit-${i + 1}`, criterion_order: i + 1, score,
  }));
}
const fullSet = (projectId, perJudge) => perJudge.flatMap((scores, i) => evaluation(judges[i].id, projectId, scores));

function inputs({ projects, evaluationRows, judgeProgress = progress() }) {
  return { projects, judgeProgress, evaluationRows, criteria, levels };
}

test('combined /150, average /50 and ranking by combined score', () => {
  const projects = [project('p1', 'Alpha'), project('p2', 'Beta'), project('p3', 'Gamma'), project('p4', 'Delta')];
  const evaluationRows = [
    ...fullSet('p1', [[8, 9, 7, 10, 8], [9, 8, 8, 8, 9], [7, 9, 9, 9, 8]]), // 42 + 42 + 42 = 126
    ...fullSet('p2', [[10, 10, 9, 9, 9], [9, 9, 9, 9, 9], [9, 9, 9, 9, 9]]), // 47 + 45 + 45 = 137
    ...fullSet('p3', [[5, 5, 5, 5, 5], [6, 6, 6, 6, 6], [7, 7, 7, 7, 7]]), // 25 + 30 + 35 = 90
    ...fullSet('p4', [[9, 9, 9, 9, 9], [9, 9, 9, 9, 9], [9, 9, 9, 9, 9]]), // 135
  ];
  const { categories: [cat] } = buildResultsOverview(inputs({ projects, evaluationRows }));
  assert.deepEqual(cat.projects.map((p) => [p.name, p.position, p.combinedScore, p.averageScore]), [
    ['Beta', 1, 137, 45.67], ['Delta', 2, 135, 45], ['Alpha', 3, 126, 42], ['Gamma', 4, 90, 30],
  ]);
  assert.deepEqual(cat.podium.map((p) => p.name), ['Beta', 'Delta', 'Alpha']);
  assert.equal(cat.resultStatus, 'finalized');
  assert.equal(cat.completeCount, 4);
});

test('equal combined scores share a joint position (no invented tie-break)', () => {
  const projects = [project('p1', 'Alpha'), project('p2', 'Beta'), project('p3', 'Gamma')];
  const same = [[8, 8, 8, 8, 8], [8, 8, 8, 8, 8], [8, 8, 8, 8, 8]];
  const evaluationRows = [...fullSet('p1', same), ...fullSet('p2', same), ...fullSet('p3', [[1, 1, 1, 1, 1], [1, 1, 1, 1, 1], [1, 1, 1, 1, 1]])];
  const { categories: [cat] } = buildResultsOverview(inputs({ projects, evaluationRows }));
  assert.deepEqual(cat.projects.map((p) => [p.name, p.position, p.tied]), [['Alpha', 1, true], ['Beta', 1, true], ['Gamma', 3, false]]);
});

test('pending projects stay visible, unranked and never get a zero score', () => {
  const projects = [project('p1', 'Alpha'), project('p2', 'Beta')];
  const evaluationRows = [
    ...fullSet('p1', [[8, 8, 8, 8, 8], [8, 8, 8, 8, 8], [8, 8, 8, 8, 8]]),
    ...evaluation('j1', 'p2', [9, 9, 9, 9, 9]), ...evaluation('j2', 'p2', [9, 9, 9, 9, 9]), // judge 3 missing
  ];
  const { categories: [cat] } = buildResultsOverview(inputs({ projects, evaluationRows }));
  const beta = cat.projects.find((p) => p.name === 'Beta');
  assert.equal(beta.status, 'pending');
  assert.equal(beta.position, null);
  assert.equal(beta.combinedScore, null);
  assert.equal(beta.submittedJudgeCount, 2);
  assert.equal(cat.resultStatus, 'pending');
  assert.deepEqual(cat.podium.map((p) => p.name), ['Alpha']);
});

test('registered projects remain unranked until marked exhibited', () => {
  const projects = [project('p1', 'Exhibited project'), project('p2', 'Registered project', 'registered')];
  const scores = [[8, 8, 8, 8, 8], [8, 8, 8, 8, 8], [8, 8, 8, 8, 8]];
  const evaluationRows = [...fullSet('p1', scores), ...fullSet('p2', scores)];
  const { categories: [cat] } = buildResultsOverview(inputs({ projects, evaluationRows }));
  assert.deepEqual(cat.projects.map((item) => item.name), ['Exhibited project']);
  assert.equal(cat.excludedCount, 1);
  assert.equal(cat.eligibleCount, 1);
});

test('draft evaluations and open (reopened) sets are not counted', () => {
  const projects = [project('p1', 'Alpha'), project('p2', 'Beta')];
  const evaluationRows = [
    ...evaluation('j1', 'p1', [9, 9, 9, 9, 9]), ...evaluation('j2', 'p1', [9, 9, 9, 9, 9]),
    ...evaluation('j3', 'p1', [9, 9, 9, 9, 9], 'draft'),
    ...fullSet('p2', [[8, 8, 8, 8, 8], [8, 8, 8, 8, 8], [8, 8, 8, 8, 8]]),
  ];
  let cat = buildResultsOverview(inputs({ projects, evaluationRows })).categories[0];
  assert.equal(cat.projects.find((p) => p.name === 'Alpha').status, 'pending');
  // A reopened set (status open) must not count even though its rows were submitted earlier.
  const reopened = progress().map((row) => (row.judge_user_id === 'j3' ? { ...row, submission_status: 'open' } : row));
  cat = buildResultsOverview(inputs({ projects, evaluationRows, judgeProgress: reopened })).categories[0];
  assert.equal(cat.completeCount, 0);
});

test('missing criterion score keeps the project pending', () => {
  const projects = [project('p1', 'Alpha')];
  const evaluationRows = fullSet('p1', [[8, 8, 8, 8, 8], [8, 8, 8, 8, 8], [8, 8, 8, 8, null]]);
  const { categories: [cat] } = buildResultsOverview(inputs({ projects, evaluationRows }));
  assert.equal(cat.projects[0].status, 'pending');
});

test('withdrawn and not-exhibited projects are excluded from rankings', () => {
  const projects = [project('p1', 'Alpha', 'exhibited'), project('p2', 'Beta', 'withdrawn'), project('p3', 'Gamma', 'not_exhibited')];
  const all = [[8, 8, 8, 8, 8], [8, 8, 8, 8, 8], [8, 8, 8, 8, 8]];
  const evaluationRows = [...fullSet('p1', all), ...fullSet('p2', all), ...fullSet('p3', all)];
  const { categories: [cat] } = buildResultsOverview(inputs({ projects, evaluationRows }));
  assert.deepEqual(cat.projects.map((p) => p.name), ['Alpha']);
  assert.equal(cat.excludedCount, 2);
  assert.equal(cat.eligibleCount, 1);
});

test('fewer than three active assigned judges never finalizes a result', () => {
  const projects = [project('p1', 'Alpha')];
  const evaluationRows = fullSet('p1', [[8, 8, 8, 8, 8], [8, 8, 8, 8, 8], [8, 8, 8, 8, 8]]);
  const twoJudges = progress('submitted', judges.slice(0, 2)); // e.g. third judge deactivated
  const { categories: [cat] } = buildResultsOverview(inputs({ projects, evaluationRows, judgeProgress: twoJudges }));
  assert.equal(cat.projects[0].status, 'pending');
  assert.equal(cat.projects[0].assignedJudgeCount, 2);
});

test('project detail gives judge totals /50, criterion marks, levels and totals /30', () => {
  const projects = [project('p1', 'Alpha')];
  const evaluationRows = fullSet('p1', [[8, 9, 7, 10, 8], [9, 8, 8, 8, 9], [7, 9, 9, 9, 8]]);
  const detail = buildProjectResult(inputs({ projects, evaluationRows }), 'p1');
  assert.deepEqual(detail.judges.map((j) => [j.name, j.total, j.totalMax]), [['Judge 1', 42, 50], ['Judge 2', 42, 50], ['Judge 3', 42, 50]]);
  assert.equal(detail.project.combinedScore, 126);
  assert.equal(detail.project.averageScore, 42);
  assert.equal(detail.project.position, 1);
  assert.deepEqual(detail.criteria.map((c) => [c.name, c.marks.map((m) => m.score), c.total, c.totalMax]), [
    ['Criterion 1', [8, 9, 7], 24, 30], ['Criterion 2', [9, 8, 9], 26, 30], ['Criterion 3', [7, 8, 9], 24, 30],
    ['Criterion 4', [10, 8, 9], 27, 30], ['Criterion 5', [8, 9, 8], 25, 30],
  ]);
  assert.equal(detail.criteria[3].marks[0].level.name, 'Excellent');
  assert.equal(detail.criteria[0].marks[2].level.name, 'Good');
  assert.equal(detail.criteria[0].levels.length, 4);
  assert.equal(buildProjectResult(inputs({ projects, evaluationRows }), 'missing'), null);
});

test('draft marks are hidden in project detail', () => {
  const projects = [project('p1', 'Alpha')];
  const evaluationRows = [...evaluation('j1', 'p1', [9, 9, 9, 9, 9]), ...evaluation('j2', 'p1', [5, 5, 5, 5, 5], 'draft')];
  const detail = buildProjectResult(inputs({ projects, evaluationRows }), 'p1');
  assert.deepEqual(detail.judges.map((j) => [j.state, j.total]), [['submitted', 45], ['draft', null], ['not_started', null]]);
  assert.deepEqual(detail.criteria[0].marks.map((m) => m.score), [9, null, null]);
  assert.equal(detail.criteria[0].total, null);
});
