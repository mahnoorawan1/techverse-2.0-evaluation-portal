import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXPECTED_PROJECT_COUNTS,
  OFFICIAL_JUDGES,
  OFFICIAL_RUBRICS,
  OFFICIAL_RUBRIC_LEVELS,
  judgeLoginId,
} from '../src/data/official-event-setup.js';

test('official event manifest has 12 judges, three per canonical category', () => {
  assert.equal(OFFICIAL_JUDGES.length, 12);
  for (const categoryKey of Object.keys(EXPECTED_PROJECT_COUNTS)) {
    assert.equal(OFFICIAL_JUDGES.filter((judge) => judge.categoryKey === categoryKey).length, 3);
  }
  assert.equal(new Set(OFFICIAL_JUDGES.map((judge) => judge.displayName)).size, 12);
  assert.equal(new Set(OFFICIAL_JUDGES.map((judge) => judgeLoginId(judge.displayName))).size, 12);
});

test('official rubric manifest has five 10-mark criteria per category and four source bands', () => {
  assert.equal(OFFICIAL_RUBRICS.length, 4);
  assert.equal(OFFICIAL_RUBRIC_LEVELS.length, 4);
  for (const rubric of OFFICIAL_RUBRICS) {
    assert.equal(rubric.criteria.length, 5, rubric.categoryKey);
    assert.equal(rubric.maxScore, 50, rubric.categoryKey);
    for (const criterion of rubric.criteria) {
      assert.equal(criterion.maxScore, 10, criterion.name);
      assert.equal(criterion.descriptions.length, 4, criterion.name);
      assert.ok(criterion.descriptions.every((description) => description.trim().length > 0));
    }
  }
  assert.deepEqual(OFFICIAL_RUBRIC_LEVELS.map(({ min, max }) => [min, max]), [[0, 2], [3, 5], [6, 8], [9, 10]]);
});

test('event manifest contains no PUBG academic category', () => {
  assert.ok(Object.keys(EXPECTED_PROJECT_COUNTS).every((key) => !key.startsWith('pubg')));
  assert.ok(OFFICIAL_RUBRICS.every((rubric) => !rubric.categoryKey.startsWith('pubg')));
  assert.equal(Object.values(EXPECTED_PROJECT_COUNTS).reduce((total, count) => total + count, 0), 44);
  assert.equal(Object.entries(EXPECTED_PROJECT_COUNTS)
    .reduce((total, [, projects]) => total + projects * 3, 0), 132);
});
