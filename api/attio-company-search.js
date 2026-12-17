/**
 * GET /api/attio-company-search?q=query
 * Returns: [{ name, atomId, attioId }]
 */
import { searchAttioCompanies } from './_attioHelper.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const q = (req.query.q || '').trim();
  if (q.length < 2) return res.status(200).json([]);
  try {
    const results = await searchAttioCompanies(q);
    return res.status(200).json(results);
  } catch {
    return res.status(200).json([]);
  }
}
