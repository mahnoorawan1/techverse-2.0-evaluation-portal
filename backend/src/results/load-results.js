// Loads results inputs inside an authenticated admin/super_admin transaction.
// Uses only existing admin-only SECURITY DEFINER read models plus tables the
// runtime role can already read; no direct users-table access is needed.
export async function loadResultsInputs(client) {
  const projects = await client.query(`
    SELECT project.project_id, project.project_name, project.participation_status,
           category.category_id, category.category_key, category.display_name AS category_name
      FROM public.projects AS project
      JOIN public.categories AS category ON category.category_id = project.category_id
     WHERE project.is_active AND category.is_active
     ORDER BY category.display_name, project.project_name`);
  const judgeProgress = await client.query(`
    SELECT judge_user_id, judge_display_name, category_id, submission_status, submission_no, submitted_at
      FROM public.list_admin_judge_progress()`);
  const evaluationRows = await client.query(`
    SELECT evaluation_id, judge_user_id, judge_display_name, project_id, category_id,
           evaluation_status, submitted_at, criterion_id, criterion_order, score
      FROM public.list_admin_evaluation_details()`);
  const criteria = await client.query(`
    SELECT criterion.criterion_id, criterion.rubric_id, rubric.category_id, rubric.status AS rubric_status,
           rubric.version_no, criterion.sort_order, criterion.criterion_name, criterion.max_score
      FROM public.rubric_criteria AS criterion
      JOIN public.rubrics AS rubric ON rubric.rubric_id = criterion.rubric_id`);
  const levels = await client.query(`
    SELECT criterion_id, level_key, level_name, sort_order, min_score, max_score, description
      FROM public.rubric_levels`);
  return {
    projects: projects.rows,
    judgeProgress: judgeProgress.rows,
    evaluationRows: evaluationRows.rows,
    criteria: criteria.rows,
    levels: levels.rows,
  };
}
