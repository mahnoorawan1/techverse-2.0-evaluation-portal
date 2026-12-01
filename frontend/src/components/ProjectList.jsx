import { ArrowUpRight, CheckCircle2, Clock3, FileText, MinusCircle } from 'lucide-react';
import { Link } from 'react-router-dom';

function statusText(project) {
  if (project.participationStatus === 'not_exhibited') return 'Not Exhibited';
  if (project.participationStatus === 'withdrawn') return 'Withdrawn';
  if (project.evaluation.completionStatus === 'submitted') return 'Submitted';
  if (project.evaluation.completionStatus === 'ready_to_submit') return 'Draft saved';
  if (project.evaluation.completionStatus === 'in_progress') return 'In progress';
  return 'Not started';
}

function ProjectStatus({ project }) {
  const text = statusText(project);
  const excluded = !project.required;
  const submitted = project.evaluation.completionStatus === 'submitted';
  const Icon = excluded ? MinusCircle : submitted ? CheckCircle2 : Clock3;
  return (
    <span className={`project-status${excluded ? ' is-excluded' : submitted ? ' is-submitted' : ' is-pending'}`}>
      <Icon size={15} strokeWidth={1.9} aria-hidden="true" />
      {text}
    </span>
  );
}

function ProjectList({ projects }) {
  return (
    <section className="surface-card project-section" id="assigned-projects" aria-labelledby="projects-title">
      <div className="project-section-header">
        <div>
          <p className="eyebrow">Evaluation queue</p>
          <h2 id="projects-title">Assigned projects</h2>
          <p className="section-subtitle">Project scope is determined by your active category assignment.</p>
        </div>
        <a className="text-action" href="#evaluation-progress">View progress <ArrowUpRight size={15} /></a>
      </div>
      {projects.length === 0 ? (
        <div className="empty-state">No projects are currently assigned to this account.</div>
      ) : (
        <div className="project-list">
          {projects.map((project) => (
            <article className="project-row" key={project.id}>
              <div className="project-file-icon"><FileText size={19} strokeWidth={1.7} aria-hidden="true" /></div>
              <div className="project-details">
                <div className="project-title-line"><h3>{project.name}</h3></div>
                <div className="project-meta"><span>{project.category.name}</span><i aria-hidden="true" /><span>{project.evaluation.savedScoreCount}/{project.evaluation.criterionCount} criteria saved</span></div>
              </div>
              <ProjectStatus project={project} />
              <Link className="project-open-link" to={`/judge/projects/${project.id}`} aria-label={`${project.required ? 'Open evaluation for' : 'View'} ${project.name}`}>
                <ArrowUpRight size={18} />
              </Link>
            </article>
          ))}
        </div>
      )}
      {projects.some((project) => !project.required) && (
        <div className="project-list-note">Not Exhibited and Withdrawn projects remain visible but are excluded from required evaluations.</div>
      )}
    </section>
  );
}

export default ProjectList;
