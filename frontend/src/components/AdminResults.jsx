import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, Award, CheckCircle2, ChevronRight, Clock3, Info, LoaderCircle, Medal, RefreshCw, Trophy, UsersRound,
} from 'lucide-react';
import { api, apiErrorMessage } from '../lib/api.js';

const CATEGORY_LABELS = { 'final-year-design-project': 'Final Year Design Project (FYDP)' };
const categoryLabel = (category) => CATEGORY_LABELS[category.key] || category.name;
const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th')}`;
const positionLabel = (project) => (project.position ? `${project.tied ? 'Joint ' : ''}${ordinal(project.position)}` : '—');
const fmt = (value) => (value === null || value === undefined ? '—' : Number.isInteger(value) ? String(value) : value.toFixed(2));
const MEDALS = { 1: 'gold', 2: 'silver', 3: 'bronze' };
const JUDGE_STATE_LABELS = { submitted: 'Submitted', draft: 'Draft · not counted', incomplete: 'Incomplete', not_started: 'Not started' };

function Loading({ label }) {
  return <div className="loading-state" role="status"><LoaderCircle size={20} className="spin-icon" />{label}</div>;
}

function ResultBadge({ status }) {
  return status === 'finalized' || status === 'complete'
    ? <span className="tv-badge tv-badge-success"><i aria-hidden="true" />{status === 'finalized' ? 'Finalized' : 'Complete'}</span>
    : <span className="tv-badge tv-badge-warning"><i aria-hidden="true" />Pending</span>;
}

function CategoryCards({ categories, onOpen }) {
  return (
    <div className="results-category-grid">
      {categories.map((category) => {
        const percent = category.eligibleCount ? Math.round((category.completeCount / category.eligibleCount) * 100) : 0;
        return (
          <button type="button" className="results-category-card" key={category.id} onClick={() => onOpen(category.id)}>
            <div className="results-category-top">
              <span className="results-category-icon"><Trophy size={19} aria-hidden="true" /></span>
              <ResultBadge status={category.resultStatus} />
            </div>
            <h3>{categoryLabel(category)}</h3>
            <dl className="results-category-stats">
              <div><dt>Eligible projects</dt><dd>{category.eligibleCount}</dd></div>
              <div><dt>Evaluations complete</dt><dd>{category.completeCount}</dd></div>
              <div><dt>Awaiting evaluations</dt><dd>{category.pendingCount}</dd></div>
            </dl>
            <div className="judge-progress-track" role="progressbar" aria-label={`${percent}% of projects fully evaluated`}
              aria-valuenow={percent} aria-valuemin="0" aria-valuemax="100"><span style={{ width: `${percent}%` }} /></div>
            <span className="results-category-open">View results <ChevronRight size={15} aria-hidden="true" /></span>
          </button>
        );
      })}
    </div>
  );
}

function Podium({ podium, scoring, onOpen }) {
  if (podium.length === 0) {
    return <div className="results-empty"><Clock3 size={20} aria-hidden="true" /><p><strong>No positions yet.</strong> Positions appear when all {scoring.expectedJudges} judges have submitted their evaluations for a project.</p></div>;
  }
  // Visual order: 2nd, 1st, 3rd (ties share a step).
  const steps = [2, 1, 3].map((position) => podium.filter((project) => project.position === position)).filter((group) => group.length);
  return (
    <div className="results-podium">
      {steps.map((group) => (
        <div className={`podium-step podium-${MEDALS[group[0].position]}`} key={group[0].position}>
          <div className="podium-medal">{group[0].position === 1 ? <Trophy size={22} aria-hidden="true" /> : <Medal size={21} aria-hidden="true" />}</div>
          <p className="podium-position">{group.length > 1 ? 'Joint ' : ''}{ordinal(group[0].position)} position</p>
          {group.map((project) => (
            <button type="button" className="podium-project" key={project.id} onClick={() => onOpen(project.id)}>
              <strong>{project.name}</strong>
              <span className="podium-score">{project.combinedScore}<small>/{scoring.combinedMax}</small></span>
              <span className="podium-average">Average {fmt(project.averageScore)}/{scoring.judgeMax}</span>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

function CategoryResults({ category, scoring, onBack, onOpenProject }) {
  return (
    <div className="results-view">
      <button type="button" className="back-link results-back" onClick={onBack}><ArrowLeft size={15} /> All categories</button>
      <div className="results-heading">
        <div><p className="eyebrow">Category results</p><h2>{categoryLabel(category)}</h2>
          <p className="section-subtitle">{category.completeCount} of {category.eligibleCount} eligible projects fully evaluated · ranked by combined score out of {scoring.combinedMax}</p></div>
        <ResultBadge status={category.resultStatus} />
      </div>

      <Podium podium={category.podium} scoring={scoring} onOpen={onOpenProject} />

      <div className="surface-card results-table-card">
        <div className="results-table-head"><h3>All eligible projects</h3><span className="section-subtitle">Select a project for its judge-wise breakdown</span></div>
        <div className="responsive-table">
          <table className="results-table">
            <thead><tr><th>Position</th><th>Project</th><th className="num">Combined</th><th className="num">Average</th><th>Judges</th><th>Status</th></tr></thead>
            <tbody>
              {category.projects.map((project) => (
                <tr key={project.id} className={project.position && project.position <= 3 ? `is-${MEDALS[project.position]}` : ''}
                  onClick={() => onOpenProject(project.id)}>
                  <td><span className="results-position">{positionLabel(project)}</span></td>
                  <td><button type="button" className="results-project-link" onClick={(event) => { event.stopPropagation(); onOpenProject(project.id); }}>{project.name}</button></td>
                  <td className="num">{project.combinedScore === null ? '—' : <><strong>{project.combinedScore}</strong>/{scoring.combinedMax}</>}</td>
                  <td className="num">{project.averageScore === null ? '—' : `${fmt(project.averageScore)}/${scoring.judgeMax}`}</td>
                  <td><span className="results-judges"><UsersRound size={13} aria-hidden="true" />{project.submittedJudgeCount}/{project.expectedJudgeCount}</span></td>
                  <td><ResultBadge status={project.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {category.projects.length === 0 && <div className="empty-state">This category has no eligible projects.</div>}
      </div>

      {category.excludedCount > 0 && (
        <div className="separate-activity-note"><Info size={17} /><p><strong>{category.excludedCount} project{category.excludedCount > 1 ? 's' : ''} excluded</strong> from official rankings (withdrawn or not exhibited): {category.excluded.map((project) => project.name).join(', ')}.</p></div>
      )}
      <p className="results-footnote">Pending projects have no official position and no score until all {scoring.expectedJudges} assigned judges have submitted. Equal combined scores share a joint position; no criterion-priority tie-break is configured in the rubric.</p>
    </div>
  );
}

function ProjectResult({ projectId, onBack }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api.get(`/admin/results/projects/${projectId}`)
      .then(({ data: body }) => { if (active) setData(body); })
      .catch((requestError) => { if (active) setError(apiErrorMessage(requestError, 'Project result could not be loaded.')); });
    return () => { active = false; };
  }, [projectId]);

  if (error) return <div className="results-view"><button type="button" className="back-link results-back" onClick={onBack}><ArrowLeft size={15} /> Back to category results</button><div className="inline-error" role="alert">{error}</div></div>;
  if (!data) return <Loading label="Loading project result…" />;

  const { project, judges, criteria, scoring } = data;
  return (
    <div className="results-view">
      <button type="button" className="back-link results-back" onClick={onBack}><ArrowLeft size={15} /> Back to {project.categoryName} results</button>

      <div className="surface-card result-hero">
        <div className="result-hero-copy">
          <p className="eyebrow">{project.categoryKey === 'final-year-design-project' ? 'Final Year Design Project (FYDP)' : project.categoryName}</p>
          <h2>{project.name}</h2>
          <ResultBadge status={project.status} />
          {!project.eligible && <p className="section-subtitle">This project is {project.participationStatus.replace('_', ' ')} and excluded from official rankings.</p>}
        </div>
        <dl className="result-hero-stats">
          <div className={project.position && project.position <= 3 ? `is-${MEDALS[project.position]}` : ''}><dt>Position</dt><dd>{positionLabel(project)}</dd></div>
          <div><dt>Combined score</dt><dd>{fmt(project.combinedScore)}<small>/{scoring.combinedMax}</small></dd></div>
          <div><dt>Average score</dt><dd>{fmt(project.averageScore)}<small>/{scoring.judgeMax}</small></dd></div>
          <div><dt>Evaluation completion</dt><dd>{project.submittedJudgeCount}<small>/{project.expectedJudgeCount} judges</small></dd></div>
        </dl>
      </div>

      <div className="result-judges">
        {judges.map((judge, index) => (
          <div className={`surface-card result-judge${judge.counted ? '' : ' is-pending'}`} key={judge.id}>
            <span className="result-judge-index">Judge {index + 1}</span>
            <strong>{judge.name}</strong>
            <span className="result-judge-total">{judge.total === null ? '—' : judge.total}<small>/{judge.totalMax}</small></span>
            <span className={`result-judge-state state-${judge.state}`}>{judge.counted ? <CheckCircle2 size={13} /> : <Clock3 size={13} />}{JUDGE_STATE_LABELS[judge.state]}</span>
          </div>
        ))}
        {judges.length === 0 && <div className="empty-state">No active judges are assigned to this category.</div>}
      </div>

      <div className="surface-card results-table-card">
        <div className="results-table-head"><h3>Criterion-wise marks</h3><span className="section-subtitle">Each criterion is marked out of 10 by each judge. Only submitted evaluations are shown.</span></div>
        <div className="responsive-table">
          <table className="results-table result-matrix">
            <thead>
              <tr><th>Rubric criterion</th>{judges.map((judge, index) => <th className="num" key={judge.id} title={judge.name}>Judge {index + 1}</th>)}<th className="num">Total</th></tr>
            </thead>
            <tbody>
              {criteria.map((criterion) => (
                <tr key={criterion.id}>
                  <td>
                    <strong className="criterion-name">{criterion.order}. {criterion.name}</strong>
                    <details className="criterion-guidance"><summary>Scoring guidance</summary>
                      <ul>{criterion.levels.map((level) => <li key={level.key}><b>{level.name} ({level.minScore}–{level.maxScore})</b> {level.description}</li>)}</ul>
                    </details>
                  </td>
                  {criterion.marks.map((mark) => (
                    <td className="num" key={mark.judgeId}>
                      {mark.score === null ? <span className="muted-dash">—</span> : <>
                        <span className="mark-score">{mark.score}<small>/{criterion.maxScore}</small></span>
                        {mark.level && <span className={`mark-level level-${mark.level.key}`} title={mark.level.description}>{mark.level.name}</span>}
                      </>}
                    </td>
                  ))}
                  <td className="num"><strong>{criterion.total === null ? '—' : criterion.total}</strong><small>/{criterion.totalMax}</small></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr><th>Total</th>{judges.map((judge) => <td className="num" key={judge.id}><strong>{judge.total === null ? '—' : judge.total}</strong><small>/{judge.totalMax}</small></td>)}<td className="num"><strong>{fmt(project.combinedScore)}</strong><small>/{scoring.combinedMax}</small></td></tr>
            </tfoot>
          </table>
        </div>
        {criteria.length === 0 && <div className="empty-state">No published rubric is available for this category.</div>}
      </div>
      {judges.length > 0 && <p className="results-footnote">Judges: {judges.map((judge, index) => `Judge ${index + 1} — ${judge.name}`).join(' · ')}</p>}
    </div>
  );
}

function AdminResults() {
  const [searchParams, setSearchParams] = useSearchParams();
  const categoryId = searchParams.get('category');
  const projectId = searchParams.get('project');
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/admin/results');
      setOverview(data);
      setError('');
    } catch (requestError) {
      setError(apiErrorMessage(requestError, 'Results are temporarily unavailable.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api.get('/admin/results')
      .then(({ data }) => { if (active) setOverview(data); })
      .catch((requestError) => { if (active) setError(apiErrorMessage(requestError, 'Results are temporarily unavailable.')); });
    return () => { active = false; };
  }, []);

  const go = (params) => setSearchParams({ view: 'results', ...params });
  const category = overview?.categories.find((item) => item.id === categoryId);

  return (
    <section className="admin-panel results-panel">
      <div className="section-title-row">
        <div><p className="eyebrow">Competition results</p><h2>TechVerse 2.0 results</h2>
          <p className="section-subtitle">Calculated live from submitted judge evaluations · 3 judges × 50 marks = 150 per project</p></div>
        <button className="button button-secondary" type="button" onClick={() => void load()} disabled={loading}>
          {loading ? <LoaderCircle size={15} className="spin-icon" /> : <RefreshCw size={15} />} Refresh
        </button>
      </div>
      {error && <div className="inline-error" role="alert">{error}</div>}
      {!overview && !error && <Loading label="Calculating results…" />}

      {overview && projectId && <ProjectResult key={projectId} projectId={projectId} onBack={() => go(categoryId ? { category: categoryId } : {})} />}
      {overview && !projectId && categoryId && (category
        ? <CategoryResults category={category} scoring={overview.scoring} onBack={() => go({})} onOpenProject={(id) => go({ category: categoryId, project: id })} />
        : <div className="results-view"><button type="button" className="back-link results-back" onClick={() => go({})}><ArrowLeft size={15} /> All categories</button><div className="empty-state">Category not found.</div></div>)}
      {overview && !projectId && !categoryId && <>
        <CategoryCards categories={overview.categories} onOpen={(id) => go({ category: id })} />
        <p className="results-footnote"><Award size={13} aria-hidden="true" /> A category is <b>Finalized</b> when every eligible project has submitted evaluations from all {overview.scoring.expectedJudges} assigned judges.</p>
      </>}
    </section>
  );
}

export default AdminResults;
