import { Router } from 'express';
import { pool } from '../db/pool.js';

const router = Router();

router.get('/catalog', async (_request, response) => {
  try {
    const { rows } = await pool.query(
      `SELECT category_id, category_key, category_name,
              project_id, project_name, participation_status
         FROM public.list_public_event_catalog()`,
    );
    const categories = new Map();
    for (const row of rows) {
      if (!categories.has(row.category_id)) {
        categories.set(row.category_id, {
          id: row.category_id,
          key: row.category_key,
          name: row.category_name,
          projects: [],
        });
      }
      categories.get(row.category_id).projects.push({
        id: row.project_id,
        name: row.project_name,
        participationStatus: row.participation_status,
      });
    }
    response.set('Cache-Control', 'public, max-age=60');
    return response.json({ categories: [...categories.values()] });
  } catch {
    return response.status(503).json({ error: 'Event catalogue is temporarily unavailable.' });
  }
});

export default router;
