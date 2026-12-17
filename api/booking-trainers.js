/**
 * GET /api/booking-trainers
 * Returns the public list of trainers (no internal fields like calendarId).
 */
import { trainers } from '../config/trainers.js';

export default function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const publicTrainers = trainers.map(({ id, name, title, timezone, avatar, availability }) => ({
    id, name, title, timezone, avatar,
    availability: { weekdays: availability.weekdays },
  }));

  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.status(200).json(publicTrainers);
}
