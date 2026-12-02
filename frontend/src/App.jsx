import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle, ArrowLeft, ArrowRight, Check, CheckCircle2, ClipboardCheck, Clock3,
  FileBarChart2, Info, KeyRound, LoaderCircle, LockKeyhole, LogIn,
  Menu, ShieldCheck, UsersRound,
} from 'lucide-react';
import {
  Link, Navigate, Route, Routes, useLocation, useNavigate,
  useParams, useSearchParams,
} from 'react-router-dom';
import Sidebar from './components/Sidebar.jsx';
import StatCard from './components/StatCard.jsx';
import ProjectList from './components/ProjectList.jsx';
import AdminProjects from './components/AdminProjects.jsx';
import ThemeToggle from './components/ThemeToggle.jsx';
import AdminResults from './components/AdminResults.jsx';
import { api, apiErrorMessage } from './lib/api.js';
import './App.css';

const participationLabels = {
  registered: 'Registered',
  exhibited: 'Exhibited',
  not_exhibited: 'Not Exhibited',
  withdrawn: 'Withdrawn',
};

function roleHome(role) {
  return role === 'judge' ? '/judge' : '/admin';
}

function LoadingState({ label = 'Loading portal data…' }) {
  return <div className="loading-state" role="status"><LoaderCircle size={20} className="spin-icon" />{label}</div>;
}

function ErrorNotice({ children }) {
  return <div className="inline-error" role="alert">{children}</div>;
}

function PublicHome() {
  const [catalog, setCatalog] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api.get('/public/catalog')
      .then(({ data }) => { if (active) setCatalog(data.categories); })
      .catch((requestError) => { if (active) setError(apiErrorMessage(requestError, 'The event catalogue is not available right now.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <div className="public-page">
      <header className="public-header">
        <Link className="brand-lockup" to="/" aria-label="TechVerse 2.0 home">
          <span className="brand-logo-frame"><img src="/society-logo.jpeg" alt="Society of Computer Engineers logo" /></span>
          <span className="brand-name-block"><strong>TechVerse <b>2.0</b></strong><small>Digital Evaluation Portal</small></span>
        </Link>
        <div className="header-actions"><ThemeToggle /><Link className="button button-primary" to="/login"><LogIn size={16} /> Judge login</Link></div>
      </header>

      <main className="public-main">
        <section className="public-hero">
          <div>
            <p className="eyebrow">Society of Computer Engineers · DUET Karachi</p>
            <h1>TechVerse <span>2.0</span></h1>
            <p className="public-lead">Departmental exhibition and academic project evaluation portal.</p>
            <p className="public-event-meta">2 December 2026 <span>·</span> Department of Computer System Engineering</p>
            <Link className="button button-primary public-cta" to="/login">Continue to judge portal <ArrowRight size={17} /></Link>
          </div>
          <div className="public-brand-panel"><img src="/society-logo.jpeg" alt="Society of Computer Engineers society logo" /></div>
        </section>

        <section className="public-catalog" aria-labelledby="catalog-heading">
          <div className="section-title-row">
            <div><p className="eyebrow">Academic evaluation</p><h2 id="catalog-heading">Categories and registered projects</h2></div>
            <span className="public-count">{catalog?.reduce((count, category) => count + category.projects.length, 0) ?? '—'} projects</span>
          </div>
          {loading && <LoadingState label="Loading official event catalogue…" />}
          {error && <ErrorNotice>{error}</ErrorNotice>}
          {!loading && !error && catalog?.length === 0 && <div className="empty-state">The event catalogue has no active entries.</div>}
          {catalog?.length > 0 && (
            <div className="catalog-grid">
              {catalog.map((category) => (
                <article className="surface-card catalog-card" key={category.id}>
                  <div className="catalog-card-heading"><div><p className="eyebrow">Academic category</p><h3>{category.name}</h3></div><span>{category.projects.length}</span></div>
                  <ul>
                    {category.projects.map((project) => (
                      <li key={project.id}><span>{project.name}</span><small>{participationLabels[project.participationStatus] || project.participationStatus}</small></li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          )}
        </section>

        <aside className="separate-activity-note"><Info size={17} /><p><strong>PUBG Competition</strong> is a separate fun activity and is not part of academic project evaluation.</p></aside>
      </main>
      <footer className="public-footer">TechVerse 2.0 <span>·</span> Society of Computer Engineers, DUET Karachi</footer>
    </div>
  );
}

function LoginPage({ onLogin }) {
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { data } = await api.post('/auth/login', { login_id: loginId.trim(), password });
      onLogin(data.user);
    } catch (requestError) {
      setError(apiErrorMessage(requestError, 'Sign-in is temporarily unavailable.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-page">
      <ThemeToggle className="theme-toggle-floating" />
      <Link className="brand-lockup login-brand" to="/">
        <span className="brand-logo-frame"><img src="/society-logo.jpeg" alt="Society of Computer Engineers logo" /></span>
        <span className="brand-name-block"><strong>TechVerse <b>2.0</b></strong><small>Evaluation portal</small></span>
      </Link>
      <section className="login-card surface-card" aria-labelledby="login-title">
        <span className="login-icon"><LockKeyhole size={21} /></span>
        <p className="eyebrow">Judge and staff access</p>
        <h1 id="login-title">Sign in to your account</h1>
        <p className="login-copy">Use the individual login ID and password provided to you by the event organizers.</p>
        <form onSubmit={submit} className="portal-form">
          <label htmlFor="login-id">Login ID</label>
          <input id="login-id" autoComplete="username" value={loginId} onChange={(event) => setLoginId(event.target.value)} required maxLength={80} />
          <label htmlFor="login-password">Password</label>
          <input id="login-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          {error && <ErrorNotice>{error}</ErrorNotice>}
          <button className="button button-primary button-wide" type="submit" disabled={busy}>
            {busy ? <LoaderCircle size={16} className="spin-icon" /> : <LogIn size={16} />}
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <Link className="back-link" to="/"><ArrowLeft size={15} /> Return to event page</Link>
      </section>
      <p className="login-footer">Access is limited to event judges and authorized staff.</p>
    </main>
  );
}

function AppFrame({ user, children, onLogout }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const roleLabel = user.role === 'judge' ? 'Judge workspace' : user.role === 'super_admin' ? 'President workspace' : 'Teacher administration';
  const pageTitle = location.pathname.includes('/projects/')
    ? 'Project evaluation'
    : location.pathname === '/judge' ? 'Dashboard' : 'Event administration';

  return (
    <div className="app-shell">
      <Sidebar user={user} isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} onLogout={onLogout} />
      <div className="app-main">
        <header className="dashboard-header">
          <button className="mobile-menu-button" type="button" onClick={() => setSidebarOpen(true)} aria-label="Open navigation menu"><Menu size={21} /></button>
          <div className="header-title"><p>{roleLabel} <span className="header-divider">/</span> TechVerse 2.0</p><h1>{pageTitle}</h1></div>
          <div className="header-account"><ThemeToggle /><span className="header-account-copy"><strong>{user.role === 'judge' ? 'Judge account' : user.role === 'super_admin' ? 'President account' : 'Teacher admin account'}</strong><small>{user.role.replace('_', ' ')}</small></span><div className="avatar" aria-hidden="true">{user.role === 'judge' ? 'J' : user.role === 'super_admin' ? 'P' : 'A'}</div></div>
        </header>
        <main className="dashboard-content">{children}</main>
      </div>
    </div>
  );
}

function JudgeDashboard() {
  const [dashboard, setDashboard] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/judge/dashboard');
      setDashboard(data);
    } catch (requestError) {
      setError(apiErrorMessage(requestError, 'Judge dashboard could not be loaded.'));
    }
  }, []);

  useEffect(() => {
    let active = true;
    api.get('/judge/dashboard')
      .then(({ data }) => { if (active) setDashboard(data); })
      .catch((requestError) => { if (active) setError(apiErrorMessage(requestError, 'Judge dashboard could not be loaded.')); });
    return () => { active = false; };
  }, []);

  const projects = dashboard?.projects || [];
  const required = projects.filter((project) => project.required);
  const submittedCount = required.filter((project) => project.evaluation.completionStatus === 'submitted').length;
  const canSubmit = Boolean(required.length)
    && dashboard?.submission?.status !== 'submitted'
    && required.every((project) => project.evaluation.savedScoreCount === 5 && project.evaluation.criterionCount === 5);
  const percent = required.length ? Math.round((submittedCount / required.length) * 100) : 0;

  async function submitAll() {
    if (!canSubmit || !window.confirm('Submit your complete evaluation set? You will not be able to edit it unless an administrator reopens it.')) return;
    setBusy(true);
    setError('');
    try {
      await api.post('/judge/submit-all');
      await load();
    } catch (requestError) {
      setError(apiErrorMessage(requestError, 'The evaluation set could not be submitted.'));
    } finally {
      setBusy(false);
    }
  }

  if (!dashboard && !error) return <LoadingState label="Loading your assigned work…" />;

  return (
    <div className="judge-dashboard" id="overview">
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {dashboard && <>
        <div className="welcome-block">
          <div><p className="eyebrow">TechVerse 2.0 · Your evaluation workspace</p><h2>Review your assigned projects</h2><p className="welcome-copy">Only projects in your assigned academic category are shown here.</p></div>
          <div className="welcome-mark"><ClipboardCheck size={27} strokeWidth={1.6} /></div>
        </div>

        <section className="stat-grid" aria-label="Evaluation summary">
          <StatCard label="Assigned projects" value={dashboard.summary.assignedProjectCount} detail="Includes projects marked not exhibited or withdrawn" icon={ClipboardCheck} />
          <StatCard label="Submitted evaluations" value={submittedCount} detail={`Of ${required.length} required evaluations`} icon={CheckCircle2} accent="purple" />
          <StatCard label="Remaining evaluations" value={dashboard.summary.remainingEvaluationCount} detail="Projects still required for submission" icon={Clock3} />
        </section>

        <div className="dashboard-grid">
          <div className="dashboard-primary-column">
            <ProjectList projects={projects} />
            <section className="surface-card submit-card" aria-labelledby="submit-title">
              <div><p className="eyebrow">Final step</p><h2 id="submit-title">Submit all evaluations</h2><p className="section-subtitle">Every eligible project must have all five scores saved. Submission locks this set until it is reopened by an administrator.</p></div>
              <button className="button button-primary" type="button" disabled={!canSubmit || busy} onClick={submitAll}>
                {busy ? <LoaderCircle size={16} className="spin-icon" /> : <Check size={17} />}
                {dashboard.submission?.status === 'submitted' ? 'Evaluation set submitted' : busy ? 'Submitting…' : 'Submit all evaluations'}
              </button>
            </section>
          </div>
          <aside className="dashboard-secondary-column" aria-label="Judge evaluation progress">
            <section className="surface-card profile-card">
              <div className="card-heading"><div><p className="eyebrow">Account</p><h2>Judge profile</h2></div><span className="icon-box"><UsersRound size={18} /></span></div>
              <div className="profile-person"><div className="avatar avatar-large">J</div><div><h3>Authenticated judge</h3><p>Account ID · {dashboard.judge.id.slice(0, 8)}</p></div></div>
              <div className="profile-details"><div><span>Assigned category</span><strong>{dashboard.categories.map((category) => category.name).join(', ') || 'No active assignment'}</strong></div><div><span>Submission set</span><strong>{dashboard.submission?.status || 'Open'}</strong></div></div>
            </section>
            <section className="surface-card progress-card" id="evaluation-progress">
              <div className="card-heading"><div><p className="eyebrow">Your workload</p><h2>Evaluation progress</h2></div><span className="icon-box"><FileBarChart2 size={18} /></span></div>
              <div className="progress-summary"><strong>{percent}%</strong><span>{submittedCount} of {required.length} submitted</span></div>
              <div className="progress-track" role="progressbar" aria-label="Submitted evaluation progress" aria-valuenow={percent} aria-valuemin="0" aria-valuemax="100"><span style={{ width: `${percent}%` }} /></div>
              <div className="progress-legend"><span><i className="legend-dot is-complete" /> Submitted <b>{submittedCount}</b></span><span><i className="legend-dot" /> Remaining <b>{required.length - submittedCount}</b></span></div>
            </section>
          </aside>
        </div>
      </>}
    </div>
  );
}

function EvaluationPage() {
  const { projectId } = useParams();
  const [record, setRecord] = useState(null);
  const [scores, setScores] = useState([]);
  const [savedScores, setSavedScores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    api.get(`/judge/projects/${projectId}`)
      .then(({ data }) => {
        if (!active) return;
        setRecord(data);
        const initial = data.rubric.criteria.map((criterion) => criterion.score === null ? '' : String(criterion.score));
        setScores(initial);
        setSavedScores(initial);
      })
      .catch((requestError) => { if (active) setError(apiErrorMessage(requestError, 'Project evaluation could not be loaded.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [projectId]);

  const criteria = record?.rubric.criteria || [];
  const saved = scores.length === savedScores.length && scores.every((score, index) => score === savedScores[index]);
  const complete = criteria.length === 5 && scores.length === 5 && scores.every((score) => score !== '' && Number.isInteger(Number(score)) && Number(score) >= 0 && Number(score) <= 10);
  const isLocked = record?.evaluation.status === 'submitted';
  const isEligible = ['registered', 'exhibited'].includes(record?.project.participationStatus);

  async function saveDraft(event) {
    event.preventDefault();
    if (!complete || saved || isLocked || !isEligible) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const payload = criteria.map((criterion, index) => ({ criterion_id: criterion.id, score: Number(scores[index]) }));
      await api.put(`/judge/projects/${projectId}/evaluation`, { scores: payload });
      setSavedScores(scores);
      setNotice('Your draft was saved. You can return and edit it before final submission.');
    } catch (requestError) {
      setError(apiErrorMessage(requestError, 'Draft could not be saved.'));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingState label="Loading project rubric…" />;
  if (error && !record) return <><Link className="back-link" to="/judge"><ArrowLeft size={15} /> Back to assigned projects</Link><ErrorNotice>{error}</ErrorNotice></>;

  return (
    <div className="evaluation-page">
      <Link className="back-link" to="/judge"><ArrowLeft size={15} /> Back to assigned projects</Link>
      <div className="evaluation-heading"><div><p className="eyebrow">{record.project.category.name}</p><h2>{record.project.name}</h2><p className="section-subtitle">{record.rubric.name} · {record.rubric.maxScore} marks total</p></div><span className={`project-status${isLocked ? ' is-submitted' : ' is-pending'}`}>{isLocked ? 'Submitted and locked' : participationLabels[record.project.participationStatus]}</span></div>

      {!isEligible && <div className="separate-activity-note"><Info size={17} /><p>This project is {participationLabels[record.project.participationStatus]?.toLowerCase()} and does not require a score. It remains visible for event monitoring.</p></div>}
      {isLocked && <div className="status-banner"><CheckCircle2 size={17} /><span>This evaluation is locked after final submission. An administrator must reopen the judge’s evaluation set before edits can be made.</span></div>}
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {notice && <div className="success-notice" role="status"><CheckCircle2 size={17} />{notice}</div>}

      <form className="criteria-form" onSubmit={saveDraft}>
        {criteria.map((criterion, index) => (
          <section className="surface-card criterion-card" key={criterion.id}>
            <div className="criterion-heading"><div><p className="eyebrow">Criterion {criterion.order} · max {criterion.maxScore}</p><h3>{criterion.name}</h3></div>
              <label className="score-field"><span>Score</span><span className="score-input-wrap"><input type="number" min="0" max={criterion.maxScore} step="1" inputMode="numeric" value={scores[index] ?? ''} disabled={!isEligible || isLocked} onChange={(event) => setScores((current) => current.map((value, position) => position === index ? event.target.value : value))} aria-label={`Score for ${criterion.name}`} /><small>/ {criterion.maxScore}</small></span></label>
            </div>
            <details className="rubric-levels"><summary>View official scoring guidance</summary><div>{criterion.levels.map((level) => <article key={level.key}><strong>{level.name} ({level.minScore}–{level.maxScore})</strong><p>{level.description}</p></article>)}</div></details>
          </section>
        ))}

        {isEligible && !isLocked && <div className="evaluation-actions"><p>{!complete ? 'Enter one whole-number score from 0 to 10 for each of the five criteria.' : saved ? 'All five scores are saved in this draft.' : 'You have unsaved score changes.'}</p><button className="button button-primary" type="submit" disabled={!complete || saved || busy}>{busy ? <LoaderCircle size={16} className="spin-icon" /> : <Check size={17} />}{busy ? 'Saving…' : 'Save draft'}</button></div>}
      </form>
      <p className="evaluation-disclaimer">Your scores are private to your judge account. Final submission applies to all required projects in your assigned category.</p>
    </div>
  );
}

function AdminDashboard({ user }) {
  const [searchParams] = useSearchParams();
  const view = searchParams.get('view') || 'monitoring';
  const [dashboard, setDashboard] = useState(null);
  const [projects, setProjects] = useState([]);
  const [evaluations, setEvaluations] = useState(null);
  const [audit, setAudit] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [systemStatus, setSystemStatus] = useState(null);
  const [resetPreviews, setResetPreviews] = useState({});
  const [resetInputs, setResetInputs] = useState({});
  const [errors, setErrors] = useState({});
  const [reasonMap, setReasonMap] = useState({});
  const [statusMap, setStatusMap] = useState({});
  const [accountRoleMap, setAccountRoleMap] = useState({});
  const [accountDraft, setAccountDraft] = useState({ display_name: '', login_id: '', role: 'judge', reason: '' });
  const [newCredential, setNewCredential] = useState(null);
  const [busyKey, setBusyKey] = useState('');
  const [notice, setNotice] = useState('');

  const loadResource = useCallback(async (key, url, apply) => {
    try {
      const { data } = await api.get(url);
      apply(data);
      setErrors((current) => ({ ...current, [key]: '' }));
    } catch (requestError) {
      setErrors((current) => ({ ...current, [key]: apiErrorMessage(requestError, 'This section is unavailable. Apply the pending portal read-model migration if required.')}));
    }
  }, []);

  const refresh = useCallback(async () => {
    const tasks = [
      loadResource('monitoring', '/admin/dashboard', (data) => setDashboard(data.dashboard)),
      loadResource('projects', '/admin/projects', (data) => setProjects(data.projects)),
      loadResource('evaluations', '/admin/evaluations', (data) => setEvaluations(data.evaluations)),
      loadResource('audit', '/admin/audit', (data) => setAudit(data.entries)),
    ];
    if (user.role === 'super_admin') {
      tasks.push(loadResource('accounts', '/admin/accounts', (data) => setAccounts(data.accounts)));
      tasks.push(loadResource('system', '/admin/super-admin/system-status', setSystemStatus));
    }
    await Promise.all(tasks);
  }, [loadResource, user.role]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function updateProject(project) {
    const status = statusMap[project.project_id] || project.participation_status;
    const reason = reasonMap[`project:${project.project_id}`]?.trim();
    if (status === project.participation_status || !reason) return;
    setBusyKey(`project:${project.project_id}`);
    setNotice('');
    try {
      await api.patch(`/admin/projects/${project.project_id}/participation`, { status, reason });
      setNotice('Project participation status updated and audited.');
      await refresh();
    } catch (requestError) {
      setErrors((current) => ({ ...current, projects: apiErrorMessage(requestError, 'Project status could not be updated.') }));
    } finally { setBusyKey(''); }
  }

  async function reopenJudge(judge) {
    const reason = reasonMap[`judge:${judge.judge_user_id}`]?.trim();
    if (!reason) return;
    setBusyKey(`judge:${judge.judge_user_id}`);
    try {
      await api.post(`/admin/judges/${judge.judge_user_id}/reopen`, { reason });
      setNotice(`Evaluation set reopened for ${judge.judge_display_name}.`);
      await refresh();
    } catch (requestError) {
      setErrors((current) => ({ ...current, monitoring: apiErrorMessage(requestError, 'Evaluation set could not be reopened.') }));
    } finally { setBusyKey(''); }
  }

  async function correctScore(evaluation, criterion, value) {
    const score = Number(value);
    const reason = reasonMap[`score:${evaluation.id}:${criterion.id}`]?.trim();
    if (!Number.isInteger(score) || score < 0 || score > 10 || !reason) return;
    const key = `score:${evaluation.id}:${criterion.id}`;
    setBusyKey(key);
    try {
      await api.post(`/admin/evaluations/${evaluation.id}/criteria/${criterion.id}/correction`, { score, reason });
      setNotice('Submitted score corrected and audited.');
      await refresh();
    } catch (requestError) {
      setErrors((current) => ({ ...current, evaluations: apiErrorMessage(requestError, 'Score correction failed.') }));
    } finally { setBusyKey(''); }
  }

  async function createAccount(event) {
    event.preventDefault();
    setBusyKey('account-create');
    setErrors((current) => ({ ...current, accounts: '' }));
    setNewCredential(null);
    try {
      const { data } = await api.post('/admin/accounts', accountDraft);
      setNewCredential(data);
      setAccountDraft({ display_name: '', login_id: '', role: 'judge', reason: '' });
      setNotice('Account created. Copy its temporary credential now; it is not stored in this page after refresh.');
      await refresh();
    } catch (requestError) {
      setErrors((current) => ({ ...current, accounts: apiErrorMessage(requestError, 'Account could not be created.') }));
    } finally { setBusyKey(''); }
  }

  async function changeAccount(account, field, value) {
    const key = `account:${account.user_id}`;
    const reason = reasonMap[key]?.trim();
    if (!reason || value === undefined || (field === 'role' && value === account.role_key)) return;
    setBusyKey(key);
    try {
      if (field === 'role') await api.patch(`/admin/accounts/${account.user_id}/role`, { role: value, reason });
      else await api.patch(`/admin/accounts/${account.user_id}/active`, { is_active: value, reason });
      if (field === 'role') {
        setAccountRoleMap((current) => {
          const updated = { ...current };
          delete updated[account.user_id];
          return updated;
        });
      }
      setNotice('Account updated and audited.');
      await refresh();
    } catch (requestError) {
      setErrors((current) => ({ ...current, accounts: apiErrorMessage(requestError, 'Account could not be updated.') }));
    } finally { setBusyKey(''); }
  }

  async function previewReset(scope) {
    setBusyKey(`reset-preview:${scope}`);
    setErrors((current) => ({ ...current, reset: '' }));
    try {
      const { data } = await api.get(`/admin/super-admin/reset/${scope}/preview`);
      setResetPreviews((current) => ({ ...current, [scope]: data.preview }));
      setResetInputs((current) => ({ ...current, [scope]: { reason: '', confirmation: '', backup_verified: false } }));
    } catch (requestError) {
      setErrors((current) => ({ ...current, reset: apiErrorMessage(requestError, 'Reset preview is unavailable. Apply migration 009 if needed.') }));
    } finally { setBusyKey(''); }
  }

  async function executeReset(scope) {
    const input = resetInputs[scope] || {};
    const preview = resetPreviews[scope];
    if (!preview || !input.reason?.trim() || !input.backup_verified) return;
    setBusyKey(`reset:${scope}`);
    setErrors((current) => ({ ...current, reset: '' }));
    setNotice('');
    try {
      await api.post(`/admin/super-admin/reset/${scope}`, {
        reason: input.reason,
        confirmation: input.confirmation,
        backup_verified: input.backup_verified,
        expected_counts: preview.deleteCounts,
      });
      setNotice('Reset completed. Submission snapshots and audit history were retained.');
      setResetPreviews((current) => ({ ...current, [scope]: null }));
      await refresh();
    } catch (requestError) {
      setErrors((current) => ({ ...current, reset: apiErrorMessage(requestError, 'Reset failed. No changes were committed.') }));
    } finally { setBusyKey(''); }
  }

  function updateResetInput(scope, field, value) {
    setResetInputs((current) => ({ ...current, [scope]: { ...(current[scope] || {}), [field]: value } }));
  }

  function setReason(key, value) { setReasonMap((current) => ({ ...current, [key]: value })); }

  const tabs = [
    ['monitoring', 'Monitoring'], ['projects', 'Projects'], ['evaluations', 'Evaluations'],
    ['results', 'Results'], ['audit', 'Audit history'],
    ...(user.role === 'super_admin' ? [['accounts', 'Accounts'], ['control-center', 'Control center']] : []),
  ];

  return (
    <div className="admin-dashboard">
      <div className="welcome-block"><div><p className="eyebrow">{user.role === 'super_admin' ? 'President · super admin' : 'Teacher supervisor · admin'}</p><h2>TechVerse 2.0 event administration</h2><p className="welcome-copy">Review live event data and perform only audited administrative actions.</p></div><div className="welcome-mark"><ShieldCheck size={26} /></div></div>
      {notice && <div className="success-notice" role="status"><CheckCircle2 size={17} />{notice}</div>}
      <nav className="admin-tabs" aria-label="Administration sections">{tabs.map(([key, label]) => <Link className={`admin-tab${view === key ? ' is-active' : ''}`} key={key} to={`/admin?view=${key}`}>{label}</Link>)}</nav>

      {view === 'monitoring' && <section className="admin-panel"><div className="section-title-row"><div><p className="eyebrow">Current event progress</p><h2>Category and judge monitoring</h2></div><button className="button button-secondary" type="button" onClick={() => void refresh()}>Refresh</button></div>
        {errors.monitoring && <ErrorNotice>{errors.monitoring}</ErrorNotice>}
        {dashboard ? <>
          <div className="catalog-grid admin-category-grid">{dashboard.categories.map((category) => <article className="surface-card admin-category-card" key={category.category_id}><p className="eyebrow">{category.display_name}</p><strong>{category.project_count} projects</strong><small>{category.exhibited_count} exhibited · {category.not_exhibited_count} not exhibited · {category.withdrawn_count} withdrawn</small></article>)}</div>
          <div className="table-card surface-card"><h3>Judge evaluation progress</h3><div className="responsive-table"><table><thead><tr><th>Judge</th><th>Category</th><th>Required</th><th>Submitted</th><th>Set status</th><th>Action</th></tr></thead><tbody>{dashboard.judges.map((judge) => <tr key={judge.judge_user_id}><td>{judge.judge_display_name}</td><td>{judge.category_name || 'Unassigned'}</td><td>{judge.required_project_count}</td><td>{judge.submitted_project_count}</td><td><span className={`status-chip ${judge.submission_status}`}>{judge.submission_status}</span></td><td>{judge.submission_status === 'submitted' ? <div className="table-action-form"><input aria-label={`Reason to reopen ${judge.judge_display_name}`} placeholder="Required reason" value={reasonMap[`judge:${judge.judge_user_id}`] || ''} onChange={(event) => setReason(`judge:${judge.judge_user_id}`, event.target.value)} /><button className="button button-secondary" type="button" disabled={!reasonMap[`judge:${judge.judge_user_id}`]?.trim() || busyKey === `judge:${judge.judge_user_id}`} onClick={() => void reopenJudge(judge)}>Reopen set</button></div> : '—'}</td></tr>)}</tbody></table></div></div>
        </> : !errors.monitoring && <LoadingState />}
      </section>}

      {view === 'projects' && <AdminProjects projects={projects} error={errors.projects} statusMap={statusMap} onStatusChange={(projectId, value) => setStatusMap((current) => ({ ...current, [projectId]: value }))} reasonMap={reasonMap} onReasonChange={setReason} busyKey={busyKey} onSave={(project) => void updateProject(project)} onRefresh={() => void refresh()} />}

      {view === 'evaluations' && <section className="admin-panel"><div className="section-title-row"><div><p className="eyebrow">Submitted and draft records</p><h2>Evaluation review</h2></div><button className="button button-secondary" type="button" onClick={() => void refresh()}>Refresh</button></div>{errors.evaluations && <ErrorNotice>{errors.evaluations}</ErrorNotice>}<div className="review-list">{(evaluations || []).map((evaluation) => <details className="surface-card evaluation-review" key={evaluation.id}><summary><span><strong>{evaluation.projectName}</strong><small>{evaluation.judgeName} · {evaluation.categoryName}</small></span><span className={`status-chip ${evaluation.status}`}>{evaluation.status}</span></summary><div className="review-criteria">{evaluation.criteria.map((criterion) => <div className="review-criterion" key={criterion.id}><div><strong>{criterion.name}</strong><span>Score: {criterion.score ?? 'Not saved'}/10</span></div>{evaluation.status === 'submitted' && <div className="correction-controls"><input type="number" min="0" max="10" step="1" defaultValue={criterion.score ?? ''} aria-label={`Corrected score for ${criterion.name}`} onChange={(event) => setStatusMap((current) => ({ ...current, [`score:${evaluation.id}:${criterion.id}`]: event.target.value }))} /><input placeholder="Correction reason" value={reasonMap[`score:${evaluation.id}:${criterion.id}`] || ''} onChange={(event) => setReason(`score:${evaluation.id}:${criterion.id}`, event.target.value)} /><button className="button button-secondary" type="button" disabled={!reasonMap[`score:${evaluation.id}:${criterion.id}`]?.trim() || busyKey === `score:${evaluation.id}:${criterion.id}` || String(statusMap[`score:${evaluation.id}:${criterion.id}`] ?? criterion.score) === String(criterion.score)} onClick={() => void correctScore(evaluation, criterion, statusMap[`score:${evaluation.id}:${criterion.id}`] ?? criterion.score)}>Correct</button></div>}</div>)}</div></details>)}{evaluations === null && !errors.evaluations && <LoadingState label="Loading evaluation records…" />}{evaluations?.length === 0 && <div className="empty-state">No evaluations have been saved yet. Records appear here as judges save their scores.</div>}</div></section>}

      {view === 'results' && <AdminResults />}

      {view === 'control-center' && user.role === 'super_admin' && <section className="admin-panel super-admin-control-center">
        <div className="section-title-row"><div><p className="eyebrow">President · super admin only</p><h2>Super Admin Control Center</h2></div><span className={`event-mode-badge ${systemStatus?.eventMode === 'live_event' ? 'live' : systemStatus?.eventMode === 'testing' ? 'testing' : 'unknown'}`}>{systemStatus?.eventMode === 'live_event' ? 'LIVE EVENT' : systemStatus?.eventMode === 'testing' ? 'TESTING' : 'ENVIRONMENT UNKNOWN'}</span></div>
        {errors.system && <ErrorNotice>{errors.system}</ErrorNotice>}
        {errors.reset && <ErrorNotice>{errors.reset}</ErrorNotice>}
        <p className="control-center-intro">Reset operations are audited and run atomically. They cannot be undone from this dashboard. Take and verify a database backup before continuing.</p>
        <div className="reset-cards">
          {[
            { scope: 'test-evaluations', title: 'Reset test evaluations', description: 'Removes all marks and evaluation rows, then reopens judge sets. Keeps the event catalogue, people, assignments and rubrics.' },
            { scope: 'full-event-data', title: 'Full event data reset', description: 'Also removes projects, project members and judge-category assignments. Keeps categories, rubrics, accounts and security settings.' },
          ].map(({ scope, title, description }) => {
            const preview = resetPreviews[scope];
            const input = resetInputs[scope] || {};
            const live = systemStatus?.eventMode === 'live_event';
            const phrase = live
              ? (scope === 'test-evaluations' ? 'AUTHORIZE LIVE EVENT EVALUATION RESET' : 'AUTHORIZE LIVE EVENT DATA RESET')
              : (scope === 'test-evaluations' ? 'RESET TEST EVALUATIONS' : 'RESET ALL EVENT DATA');
            const hasAffectedRows = preview && Object.values(preview.deleteCounts).some((count) => Number(count) > 0);
            const canReset = Boolean(systemStatus?.resetsEnabled && hasAffectedRows && preview && input.reason?.trim().length >= 10
              && input.confirmation === phrase && input.backup_verified && !busyKey);
            return <article className="surface-card reset-card" key={scope}>
              <div className="reset-card-heading"><span className="reset-warning-icon"><AlertTriangle size={19} /></span><div><h3>{title}</h3><p>{description}</p></div></div>
              {!preview ? <button className="button button-secondary" type="button" disabled={!systemStatus?.resetsEnabled || Boolean(busyKey)} onClick={() => void previewReset(scope)}>{busyKey === `reset-preview:${scope}` ? 'Preparing preview…' : 'Preview affected data'}</button> : <>
                <div className="reset-count-columns"><div><strong>Will be removed or reset</strong><dl>{Object.entries(preview.deleteCounts).map(([key, count]) => <div key={key}><dt>{key.replaceAll('_', ' ')}</dt><dd>{count}</dd></div>)}</dl></div><div><strong>Will be retained</strong><dl>{Object.entries(preview.retainCounts).map(([key, count]) => <div key={key}><dt>{key.replaceAll('_', ' ')}</dt><dd>{count}</dd></div>)}</dl></div></div>
                <p className="reset-preview-time">Preview created {new Date(preview.previewedAt).toLocaleString()}. Refresh it if event data changes.</p>
                {!hasAffectedRows && <p className="reset-preview-time">No rows are currently eligible for this reset. The reset action stays disabled.</p>}
                {!systemStatus?.resetsEnabled && <ErrorNotice>Resets are disabled for this environment. A server operator must verify the database target and explicitly enable the matching reset flag.</ErrorNotice>}
                {systemStatus?.resetsEnabled && <form className="reset-confirm-form" onSubmit={(event) => { event.preventDefault(); void executeReset(scope); }}>
                  <label>Reason (at least 10 characters)<textarea rows="2" maxLength="1000" value={input.reason || ''} onChange={(event) => updateResetInput(scope, 'reason', event.target.value)} /></label>
                  <label className="reset-backup-check"><input type="checkbox" checked={Boolean(input.backup_verified)} onChange={(event) => updateResetInput(scope, 'backup_verified', event.target.checked)} /> I verified a current database backup and recovery point.</label>
                  <label>Type <code>{phrase}</code> to confirm<input autoComplete="off" value={input.confirmation || ''} onChange={(event) => updateResetInput(scope, 'confirmation', event.target.value)} /></label>
                  <div className="reset-form-actions"><button className="button button-secondary" type="button" disabled={Boolean(busyKey)} onClick={() => void previewReset(scope)}>Refresh preview</button><button className="button button-danger" type="submit" disabled={!canReset}>{busyKey === `reset:${scope}` ? 'Resetting…' : 'Confirm reset'}</button></div>
                </form>}
              </>}
            </article>;
          })}
        </div>
      </section>}

      {view === 'audit' && <section className="admin-panel"><div className="section-title-row"><div><p className="eyebrow">Recorded administrative actions</p><h2>Audit history</h2></div></div>{errors.audit && <ErrorNotice>{errors.audit}</ErrorNotice>}<div className="audit-list">{audit.map((entry) => <article className="surface-card audit-item" key={entry.audit_log_id}><div><strong>{entry.action_key}</strong><small>{entry.target_type} · {entry.target_id || '—'} · {new Date(entry.occurred_at).toLocaleString()}</small></div><p>{entry.reason || 'No reason recorded'}</p></article>)}{audit.length === 0 && !errors.audit && <div className="empty-state">No audit entries are available.</div>}</div></section>}

      {view === 'accounts' && user.role === 'super_admin' && <section className="admin-panel"><div className="section-title-row"><div><p className="eyebrow">Super-admin only</p><h2>Application accounts</h2></div></div>{errors.accounts && <ErrorNotice>{errors.accounts}</ErrorNotice>}
        <form className="surface-card account-create-form" onSubmit={createAccount}><h3>Create judge or teacher admin account</h3><div className="account-form-grid"><label>Display name<input value={accountDraft.display_name} onChange={(event) => setAccountDraft((current) => ({ ...current, display_name: event.target.value }))} required maxLength={120} /></label><label>Login ID<input value={accountDraft.login_id} onChange={(event) => setAccountDraft((current) => ({ ...current, login_id: event.target.value }))} required maxLength={80} /></label><label>Role<select value={accountDraft.role} onChange={(event) => setAccountDraft((current) => ({ ...current, role: event.target.value }))}><option value="judge">Judge</option><option value="admin">Teacher admin</option></select></label><label>Audit reason<input value={accountDraft.reason} onChange={(event) => setAccountDraft((current) => ({ ...current, reason: event.target.value }))} required maxLength={1000} /></label></div><button className="button button-primary" disabled={busyKey === 'account-create'}>{busyKey === 'account-create' ? 'Creating…' : 'Create account'}</button></form>
        {newCredential && <section className="credential-reveal" aria-live="polite"><h3>Temporary credential · copy and deliver privately</h3><p>This password is shown once in this page and is not stored in the frontend.</p><dl><dt>Login ID</dt><dd>{newCredential.temporaryCredential.loginId}</dd><dt>Temporary password</dt><dd><code>{newCredential.temporaryCredential.password}</code></dd></dl><button className="button button-secondary" type="button" onClick={() => navigator.clipboard?.writeText(`${newCredential.temporaryCredential.loginId}\t${newCredential.temporaryCredential.password}`)}>Copy credential</button></section>}
        <div className="table-card surface-card"><h3>Existing accounts</h3><div className="responsive-table"><table><thead><tr><th>Name</th><th>Login ID</th><th>Role</th><th>Status</th><th>Audited action</th></tr></thead><tbody>{accounts.map((account) => { const accountKey = `account:${account.user_id}`; const selectedRole = accountRoleMap[account.user_id] ?? account.role_key; return <tr key={account.user_id}><td>{account.display_name}</td><td>{account.login_id}</td><td>{account.role_key}</td><td>{account.is_active ? 'Active' : 'Inactive'}</td><td><div className="account-actions"><input aria-label={`Audit reason for ${account.display_name}`} placeholder="Required reason" value={reasonMap[accountKey] || ''} onChange={(event) => setReason(accountKey, event.target.value)} /><select aria-label={`Change role for ${account.display_name}`} value={selectedRole} onChange={(event) => setAccountRoleMap((current) => ({ ...current, [account.user_id]: event.target.value }))} disabled={account.role_key === 'super_admin'}><option value="judge">Judge</option><option value="admin">Teacher admin</option></select><button className="button button-secondary" type="button" disabled={account.role_key === 'super_admin' || selectedRole === account.role_key || !reasonMap[accountKey]?.trim() || busyKey === accountKey} onClick={() => void changeAccount(account, 'role', selectedRole)}>Save role</button><button className="button button-secondary" type="button" disabled={!reasonMap[accountKey]?.trim() || busyKey === accountKey} onClick={() => void changeAccount(account, 'active', !account.is_active)}>{account.is_active ? 'Deactivate' : 'Activate'}</button></div></td></tr>;})}</tbody></table></div></div>
      </section>}
    </div>
  );
}

function PasswordChangePage({ user, onChanged }) {
  const [form, setForm] = useState({ login_id: '', current_password: '', new_password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/auth/change-password', form);
      onChanged();
    } catch (requestError) {
      setError(apiErrorMessage(requestError, 'Password could not be changed.'));
    } finally { setBusy(false); }
  }
  return <main className="login-page"><ThemeToggle className="theme-toggle-floating" /><section className="login-card surface-card"><span className="login-icon"><KeyRound size={21} /></span><p className="eyebrow">First sign-in security</p><h1>Change your temporary password</h1><p className="login-copy">This account must set a private password before using the {user.role.replace('_', ' ')} workspace.</p><form className="portal-form" onSubmit={submit}><label htmlFor="change-login">Login ID</label><input id="change-login" autoComplete="username" value={form.login_id} onChange={(event) => setForm({ ...form, login_id: event.target.value })} required /><label htmlFor="current-password">Current password</label><input id="current-password" type="password" autoComplete="current-password" value={form.current_password} onChange={(event) => setForm({ ...form, current_password: event.target.value })} required /><label htmlFor="new-password">New password</label><input id="new-password" type="password" autoComplete="new-password" minLength={12} value={form.new_password} onChange={(event) => setForm({ ...form, new_password: event.target.value })} required /><small>Use at least 12 characters. You will sign in again after changing it.</small>{error && <ErrorNotice>{error}</ErrorNotice>}<button className="button button-primary button-wide" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button></form></section></main>;
}

function Protected({ user, loading, allowed, children }) {
  const location = useLocation();
  if (loading) return <LoadingState label="Checking your session…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!allowed.includes(user.role)) return <Navigate to={roleHome(user.role)} replace />;
  if (user.mustChangePassword && location.pathname !== '/change-password') return <Navigate to="/change-password" replace />;
  return children;
}

function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    api.get('/auth/me')
      .then(({ data }) => { if (active) setUser(data.user); })
      .catch(() => { if (active) setUser(null); })
      .finally(() => { if (active) setAuthLoading(false); });
    const expired = () => { setUser(null); navigate('/login', { replace: true }); };
    window.addEventListener('techverse:session-expired', expired);
    return () => { active = false; window.removeEventListener('techverse:session-expired', expired); };
  }, [navigate]);

  async function logout() {
    try {
      await api.post('/auth/logout');
      setUser(null);
      navigate('/login', { replace: true });
    } catch {
      window.alert('Sign out could not reach the server. Check your connection and try again.');
    }
  }

  function renderProtected(allowed, page) {
    return <Protected user={user} loading={authLoading} allowed={allowed}>{page}</Protected>;
  }

  return (
    <Routes>
      <Route path="/" element={<PublicHome />} />
      <Route path="/login" element={user ? <Navigate to={user.mustChangePassword ? '/change-password' : roleHome(user.role)} replace /> : <LoginPage onLogin={(account) => { setUser(account); navigate(account.mustChangePassword ? '/change-password' : roleHome(account.role), { replace: true }); }} />} />
      <Route path="/change-password" element={renderProtected(['judge', 'admin', 'super_admin'], user ? <PasswordChangePage user={user} onChanged={() => { setUser(null); navigate('/login', { replace: true }); }} /> : null)} />
      <Route path="/judge" element={renderProtected(['judge'], user && <AppFrame user={user} onLogout={logout}><JudgeDashboard /></AppFrame>)} />
      <Route path="/judge/projects/:projectId" element={renderProtected(['judge'], user && <AppFrame user={user} onLogout={logout}><EvaluationPage /></AppFrame>)} />
      <Route path="/admin" element={renderProtected(['admin', 'super_admin'], user && <AppFrame user={user} onLogout={logout}><AdminDashboard user={user} /></AppFrame>)} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
