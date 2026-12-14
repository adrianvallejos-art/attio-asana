import { timingSafeEqual } from 'crypto';

/**
 * Shared-secret gate for the internal sync dashboard (public/index.html) and
 * its 3 backing endpoints (dashboard-data, update-project-fields,
 * attio-notes). There's no login system in this repo — the dashboard prompts
 * once for DASHBOARD_API_SECRET and keeps it in sessionStorage, same pattern
 * csm-audit already uses for csm-project.js (CSM_AUDIT_SHARED_SECRET),
 * just a separate secret since this isn't called by csm-audit.
 *
 * Returns true and does nothing on success; on failure it writes the 401
 * response itself and returns false.
 */
export function requireDashboardAuth(req, res) {
  const expected = process.env.DASHBOARD_API_SECRET;
  if (!expected) {
    res.status(500).json({ error: 'DASHBOARD_API_SECRET not configured' });
    return false;
  }
  const got = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }
  return true;
}
