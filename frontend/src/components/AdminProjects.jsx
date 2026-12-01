import { useMemo, useState } from 'react';
import { ChevronDown, LoaderCircle, RefreshCw, Search, UsersRound, X } from 'lucide-react';

const participationMeta = {
  registered: { label: 'Registered', tone: 'neutral' },
  exhibited: { label: 'Exhibited', tone: 'success' },
  not_exhibited: { label: 'Not Exhibited', tone: 'warning' },
  withdrawn: { label: 'Withdrawn', tone: 'danger' },
};

const statusFilters = [['all', 'All statuses'], ...Object.entries(participationMeta).map(([key, meta]) => [key, meta.label])];

function StatusBadge({ status }) {
  const meta = participationMeta[status] || { label: status, tone: 'neutral' };
  return <span className={`tv-badge tv-badge-${meta.tone}`}><i aria-hidden="true" />{meta.label}</span>;
}

function JudgeProgress({ submitted, assigned, compact = false }) {
  const percent = assigned ? Math.round((submitted / assigned) * 100) : 0;
  const complete = assigned > 0 && submitted >= assigned;
  return (
    <div className={`judge-progress${compact ? ' is-compact' : ''}${complete ? ' is-complete' : ''}`}>
      <div className="judge-progress-label">
        <UsersRound size={13} aria-hidden="true" />
        <span>{submitted}/{assigned} judges submitted</span>
      </div>
      <div className="judge-progress-track" role="progressbar" aria-label={`${submitted} of ${assigned} judges submitted`}
        aria-valuenow={percent} aria-valuemin="0" aria-valuemax="100"><span style={{ width: `${percent}%` }} /></div>
    </div>
  );
}

function countBy(projects, status) {
  return projects.filter((project) => project.participation_status === status).length;
}

function AdminProjects({
  projects, error, statusMap, onStatusChange, reasonMap, onReasonChange, busyKey, onSave, onRefresh,
}) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [openId, setOpenId] = useState(null);
  const filtering = query.trim() !== '' || statusFilter !== 'all';

  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matches = projects.filter((project) => (statusFilter === 'all' || project.participation_status === statusFilter)
      && (!needle || project.project_name.toLowerCase().includes(needle) || project.category_name.toLowerCase().includes(needle)));
    const byCategory = new Map();
    for (const project of matches) {
      if (!byCategory.has(project.category_id)) byCategory.set(project.category_id, { id: project.category_id, name: project.category_name, projects: [] });
      byCategory.get(project.category_id).projects.push(project);
    }
    return [...byCategory.values()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((group) => ({ ...group, projects: [...group.projects].sort((a, b) => a.project_name.localeCompare(b.project_name)) }));
  }, [projects, query, statusFilter]);

  const totals = {
    all: projects.length,
    exhibited: countBy(projects, 'exhibited'),
    registered: countBy(projects, 'registered'),
    excluded: countBy(projects, 'not_exhibited') + countBy(projects, 'withdrawn'),
    judged: projects.filter((p) => p.assigned_judge_count > 0 && p.submitted_judge_count >= p.assigned_judge_count).length,
  };

  return (
    <section className="admin-panel projects-panel">
      <div className="section-title-row">
        <div><p className="eyebrow">Project participation</p><h2>Registered projects</h2>
          <p className="section-subtitle">Open a category to review its projects and record audited participation changes.</p></div>
        <button className="button button-secondary" type="button" onClick={onRefresh}><RefreshCw size={15} /> Refresh</button>
      </div>

      {error && <div className="inline-error" role="alert">{error}</div>}

      {projects.length === 0 && !error ? (
        <div className="loading-state" role="status"><LoaderCircle size={20} className="spin-icon" />Loading projects…</div>
      ) : (
        <>
          <div className="projects-summary" aria-label="Project summary">
            <div className="projects-summary-item"><strong>{totals.all}</strong><span>Total projects</span></div>
            <div className="projects-summary-item tone-success"><strong>{totals.exhibited}</strong><span>Exhibited</span></div>
            <div className="projects-summary-item"><strong>{totals.registered}</strong><span>Registered</span></div>
            <div className="projects-summary-item tone-warning"><strong>{totals.excluded}</strong><span>Not exhibited / withdrawn</span></div>
            <div className="projects-summary-item tone-accent"><strong>{totals.judged}</strong><span>Fully judged</span></div>
          </div>

          <div className="projects-toolbar">
            <label className="projects-search">
              <Search size={16} aria-hidden="true" />
              <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
                placeholder="Search projects or categories" aria-label="Search projects or categories" />
              {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={15} /></button>}
            </label>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter by participation status">
              {statusFilters.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>

          {groups.length === 0 && <div className="empty-state">No projects match your search or filter.</div>}

          <div className="project-categories">
            {groups.map((group) => {
              const isOpen = filtering || openId === group.id;
              const assigned = group.projects.reduce((sum, p) => sum + p.assigned_judge_count, 0);
              const submitted = group.projects.reduce((sum, p) => sum + p.submitted_judge_count, 0);
              const excluded = countBy(group.projects, 'not_exhibited') + countBy(group.projects, 'withdrawn');
              return (
                <section className={`project-category${isOpen ? ' is-open' : ''}`} key={group.id}>
                  <h3 className="project-category-title">
                    <button type="button" className="project-category-toggle" aria-expanded={isOpen}
                      aria-controls={`project-category-${group.id}`} disabled={filtering}
                      onClick={() => setOpenId(isOpen ? null : group.id)}>
                      <span className="project-category-count">{group.projects.length}</span>
                      <span className="project-category-name">
                        <strong>{group.name}</strong>
                        <small>{countBy(group.projects, 'exhibited')} exhibited · {countBy(group.projects, 'registered')} registered{excluded ? ` · ${excluded} excluded` : ''}</small>
                      </span>
                      <JudgeProgress submitted={submitted} assigned={assigned} compact />
                      {!filtering && <ChevronDown size={18} className="project-category-chevron" aria-hidden="true" />}
                    </button>
                  </h3>

                  {isOpen && (
                    <ol className="project-items" id={`project-category-${group.id}`}>
                      {group.projects.map((project, index) => {
                        const key = `project:${project.project_id}`;
                        const selected = statusMap[project.project_id] ?? project.participation_status;
                        const changed = selected !== project.participation_status;
                        const reason = reasonMap[key] || '';
                        return (
                          <li className="project-item" key={project.project_id}>
                            <div className="project-item-main">
                              <span className="project-item-index" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                              <div className="project-item-copy">
                                <h4>{project.project_name}</h4>
                                <div className="project-item-meta">
                                  <StatusBadge status={project.participation_status} />
                                  {project.participation_reason && <span className="project-item-reason">Reason: {project.participation_reason}</span>}
                                </div>
                              </div>
                              <JudgeProgress submitted={project.submitted_judge_count} assigned={project.assigned_judge_count} />
                            </div>
                            <div className={`project-item-controls${changed ? ' is-changed' : ''}`}>
                              <label><span>Participation status</span>
                                <select value={selected} onChange={(event) => onStatusChange(project.project_id, event.target.value)}>
                                  {Object.entries(participationMeta).map(([value, meta]) => <option key={value} value={value}>{meta.label}</option>)}
                                </select>
                              </label>
                              <label><span>Reason for change {changed && <b>required</b>}</span>
                                <input value={reason} onChange={(event) => onReasonChange(key, event.target.value)}
                                  placeholder={changed ? 'Explain this status change' : 'Choose a new status first'} maxLength={1000} />
                              </label>
                              <button className="button button-primary" type="button"
                                disabled={!changed || !reason.trim() || busyKey === key} onClick={() => onSave(project)}>
                                {busyKey === key ? <LoaderCircle size={15} className="spin-icon" /> : null}
                                {busyKey === key ? 'Saving…' : 'Save status'}
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

export default AdminProjects;
