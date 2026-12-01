const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export class ScoreValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ScoreValidationError';
  }
}

export function parseScorePayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
      || !Array.isArray(body.scores) || body.scores.length !== 5) {
    throw new ScoreValidationError('Provide a score for each of the five rubric criteria.');
  }

  const scores = new Map();
  for (const item of body.scores) {
    if (!item || typeof item !== 'object' || Array.isArray(item)
        || !isUuid(item.criterion_id)
        || !Number.isInteger(item.score)
        || item.score < 0
        || item.score > 10) {
      throw new ScoreValidationError('Each score must include a valid criterion_id and an integer from 0 to 10.');
    }

    const criterionId = item.criterion_id.toLowerCase();
    if (scores.has(criterionId)) {
      throw new ScoreValidationError('Each rubric criterion must appear once.');
    }
    scores.set(criterionId, item.score);
  }

  return scores;
}

export function validateScoresAgainstCriteria(scores, criteria) {
  if (!Array.isArray(criteria) || criteria.length !== 5) {
    throw new ScoreValidationError('The project rubric is not configured with five criteria.');
  }

  const criterionIds = new Set(criteria.map((criterion) => criterion.criterion_id.toLowerCase()));
  if (criterionIds.size !== 5
      || scores.size !== 5
      || [...scores.keys()].some((criterionId) => !criterionIds.has(criterionId))) {
    throw new ScoreValidationError('Scores must match all five criteria in the assigned project rubric.');
  }

  for (const criterion of criteria) {
    const score = scores.get(criterion.criterion_id.toLowerCase());
    if (!Number.isInteger(criterion.max_score)
        || criterion.max_score < 0
        || score > criterion.max_score) {
      throw new ScoreValidationError('A score exceeds the maximum for its rubric criterion.');
    }
  }
}
