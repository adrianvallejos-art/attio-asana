/**
 * POST /api/booking-create
 *
 * Body: { topicId, trainerId, slotISO, duration, empresa, atomId,
 *         attioCompanyId, solicitante:{nombre,email}, invitados[],
 *         perfil, topicos[], casoUso, notas }
 */
import { trainers } from '../config/trainers.js';
import { trainingTopics } from '../config/training-topics.js';
import { createCalendarEvent } from './_googleCalendarHelper.js';
import { createTask } from './_asanaHelper.js';

const ASANA_TRAINING_PROJECT_GID = process.env.ASANA_TRAINING_PROJECT_GID;
const ASANA_NUEVO_SECTION_GID = '1214141215844313';
const DEFAULT_CC_EMAIL = process.env.DEFAULT_CC_EMAIL;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  } catch {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }

  const {
    topicId, trainerId, slotISO, duration,
    empresa, atomId, attioCompanyId,
    solicitante, invitados,
    perfil, topicos, casoUso, notas,
  } = body;

  const missing = [];
  if (!topicId) missing.push('topicId');
  if (!trainerId) missing.push('trainerId');
  if (!slotISO) missing.push('slotISO');
  if (!duration) missing.push('duration');
  if (!empresa) missing.push('empresa');
  if (!solicitante?.nombre) missing.push('solicitante.nombre');
  if (!solicitante?.email) missing.push('solicitante.email');
  if (missing.length) return res.status(400).json({ error: `Missing: ${missing.join(', ')}` });

  const trainer = trainers.find((t) => t.id === trainerId);
  if (!trainer) return res.status(404).json({ error: `Trainer "${trainerId}" not found` });

  const topicName = trainingTopics.find((t) => t.id === topicId)?.name || topicId;
  const durationMins = parseInt(duration, 10);
  const startDate = new Date(slotISO);
  if (isNaN(startDate.getTime())) return res.status(400).json({ error: 'Invalid slotISO' });
  const endDate = new Date(startDate.getTime() + durationMins * 60 * 1000);

  const extraEmails = (Array.isArray(invitados) ? invitados : [])
    .filter((e) => e && e.includes('@'));

  const allAttendees = [...new Set([
    trainer.email,
    ...extraEmails,
    ...(DEFAULT_CC_EMAIL ? [DEFAULT_CC_EMAIL] : []),
  ])];

  const topicosArr = Array.isArray(topicos) ? topicos : [];
  const displayDate = startDate.toLocaleString('es-MX', {
    timeZone: trainer.timezone, dateStyle: 'full', timeStyle: 'short',
  });

  const gcalDescription = [
    `Solicitante: ${solicitante.nombre} <${solicitante.email}>`,
    `Empresa: ${empresa}${atomId ? ` (${atomId})` : ''}`,
    perfil ? `Perfil: ${perfil}` : null,
    topicosArr.length ? `Tópicos: ${topicosArr.join(', ')}` : null,
    casoUso ? `\nCaso de uso:\n${casoUso}` : null,
    notas ? `\nNotas:\n${notas}` : null,
  ].filter(Boolean).join('\n');

  const asanaNotes = [
    `📅 ${displayDate} (${durationMins} min)`,
    `🏢 ${empresa}${atomId ? ` — Atom ID: ${atomId}` : ''}`,
    `👤 Solicitante: ${solicitante.nombre} <${solicitante.email}>`,
    `👩‍🏫 Capacitador: ${trainer.name} <${trainer.email}>`,
    perfil ? `🎯 Perfil: ${perfil}` : null,
    topicosArr.length ? `🏷 Tópicos: ${topicosArr.join(', ')}` : null,
    extraEmails.length ? `➕ Invitados: ${extraEmails.join(', ')}` : null,
    casoUso ? `\n📋 Caso de uso:\n${casoUso}` : null,
    notas ? `\n📝 Notas:\n${notas}` : null,
  ].filter(Boolean).join('\n');

  // Run GCal + Asana in parallel
  const [gcalResult, asanaResult] = await Promise.allSettled([
    createCalendarEvent({
      summary: `[Capacitación] ${empresa} — ${topicName}`,
      description: gcalDescription,
      startISO: startDate.toISOString(),
      endISO: endDate.toISOString(),
      attendees: allAttendees,
      organizerCalendarId: trainer.calendarId,
    }),
    ASANA_TRAINING_PROJECT_GID
      ? createTask(ASANA_TRAINING_PROJECT_GID, {
          name: `[Cap] ${empresa} — ${topicName} — ${displayDate}`,
          notes: asanaNotes,
          due_on: startDate.toISOString().split('T')[0],
          sectionGid: ASANA_NUEVO_SECTION_GID,
        })
      : Promise.reject(new Error('ASANA_TRAINING_PROJECT_GID not configured')),
  ]);

  const eventLink = gcalResult.status === 'fulfilled' ? (gcalResult.value?.htmlLink || null) : null;
  const gcalError = gcalResult.status === 'rejected' ? gcalResult.reason?.message : null;

  const taskGid = asanaResult.status === 'fulfilled' ? asanaResult.value?.gid : null;
  const asanaError = asanaResult.status === 'rejected' ? asanaResult.reason?.message : null;
  const taskUrl = taskGid ? `https://app.asana.com/0/${ASANA_TRAINING_PROJECT_GID}/${taskGid}` : null;

  if (gcalError) console.error('[booking-create] GCal:', gcalError);
  if (asanaError) console.error('[booking-create] Asana:', asanaError);

  if (gcalError && asanaError) {
    return res.status(502).json({ error: 'Both integrations failed', gcalError, asanaError });
  }

  return res.status(200).json({
    success: true,
    eventLink,
    taskId: taskGid,
    taskUrl,
    warnings: {
      ...(gcalError ? { gcal: gcalError } : {}),
      ...(asanaError ? { asana: asanaError } : {}),
    },
  });
}
