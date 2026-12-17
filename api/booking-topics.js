/**
 * GET /api/booking-topics
 * Returns the list of training topics with metadata for the booking form.
 */
import { trainingTopics } from '../config/training-topics.js';

export default function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.status(200).json(trainingTopics);
}
