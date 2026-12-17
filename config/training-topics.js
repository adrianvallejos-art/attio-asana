/**
 * Training service/topic definitions.
 *
 * durations: [60] | [90] | [60,90]
 * details: rich HTML for single-duration topics — first <p> is shown as preview,
 *          remaining content is collapsible.
 * durationDetails: per-duration rich HTML for multi-duration topics.
 */
export const trainingTopics = [
  {
    id: 'app-movil',
    name: 'APP Móvil',
    audience: 'Agente y Supervisor',
    icon: 'smartphone',
    description: 'Capacitación para asesores comerciales y de servicio. Gestión de conversaciones, notificaciones y flujo operativo desde la app móvil de Atom.',
    details: `<p>Este espacio está dedicado exclusivamente a capacitación de asesores comerciales y de servicio.</p>
<p><b>Los principales temas que abordaremos:</b></p>
<ul>
  <li>Importancia de los estados online/offline</li>
  <li>Gestión de conversaciones</li>
  <li>Tipificaciones</li>
  <li>Búsqueda</li>
  <li>Uso de plantillas individuales</li>
  <li>Creación de conversaciones</li>
</ul>
<p><b>¿Quiénes deben asistir?</b><br>Rol de agente · Rol de Supervisor</p>
<p class="details-note">Recomendamos haber validado que los agentes ya tengan acceso a la APP. Para los roles de administrador es opcional pues no se abordarán características de configuración.</p>`,
    durations: [60],
  },
  {
    id: 'bandejas-admin',
    name: 'Bandejas y vistas',
    audience: 'Admin y Supervisor',
    icon: 'layout-list',
    description: 'Sesión enfocada en actualización de bandejas y vistas. Cubre los principales flujos de gestión desde la perspectiva de administradores y supervisores.',
    details: `<p>Sesión Enfocada — Actualización de Bandejas y Vistas.</p>
<p><b>Los principales temas que abordaremos:</b></p>
<ul>
  <li>Bandejas &amp; Vistas</li>
  <li>Importancia de los estados online/offline</li>
  <li>Gestión de conversaciones</li>
  <li>Tipificaciones</li>
  <li>Seguimiento de conversaciones</li>
  <li>Uso de plantillas individuales</li>
  <li>Creación de conversaciones</li>
</ul>`,
    durations: [90],
  },
  {
    id: 'flowbuilder',
    name: 'Flowbuilder',
    audience: 'Admin',
    icon: 'git-branch',
    description: 'Construcción base de flujos automatizados. Capacitación en lógica, condiciones y acciones dentro del módulo Flowbuilder.',
    details: `<p>Construcción Base de Flujos — este espacio está dedicado exclusivamente a capacitación de Flowbuilder.</p>
<p><b>Los principales temas que abordaremos:</b></p>
<ul>
  <li>Entendimiento de construcción de un bot (Base Smarton)</li>
  <li>Edición</li>
  <li>Componentes Base</li>
  <li>Buenas prácticas</li>
</ul>
<p><b>¿Quiénes deben asistir?</b><br>Exclusivamente roles administrativos · Encargado de edición de Bot/flujos o quién envía campañas</p>
<p class="details-note">Es vital que el rol de implementador esté presente. Para los demás roles administrativos es opcional.</p>`,
    durations: [90, 60],
  },
  {
    id: 'admin-configuraciones',
    name: 'Configuraciones',
    audience: 'Admin',
    icon: 'settings',
    description: 'Configuraciones de menús principales para admin y supervisores: ajustes del sistema, roles, permisos y parámetros operativos.',
    durationDetails: {
      90: `<p>Configuraciones Menús Principales — Admin y Supervisores. Este espacio está dedicado exclusivamente a capacitación de administradores.</p>
<p><b>Los principales temas que abordaremos:</b></p>
<ul>
  <li>Creación de usuarios</li>
  <li>Creación de grupos y horarios comerciales</li>
  <li>Estados de usuarios</li>
  <li>Creación de tipificaciones</li>
  <li>Creación de respuestas rápidas y de fuera de horario</li>
  <li>Creación de plantillas</li>
</ul>
<p><b>¿Quiénes deben asistir?</b><br>Exclusivamente roles administrativos · Líderes de Equipo (opcional)</p>
<p class="details-note">Es vital que el rol de implementador esté presente. Para los demás roles administrativos es opcional.</p>`,
      60: `<p>Este espacio está diseñado como un refuerzo de conocimientos para roles administrativos, enfocado en optimizar el uso de la plataforma en su gestión diaria.</p>
<p><b>Principales temas que abordaremos:</b></p>
<ul>
  <li>Gestión de usuarios</li>
  <li>Tipificaciones</li>
  <li>Creación de respuestas rápidas</li>
  <li>Creación de plantillas</li>
  <li>Módulo de seguimiento</li>
  <li>Bandejas, vistas y filtros</li>
</ul>
<p><b>¿Quiénes deben asistir?</b><br>Rol administrativo (especialmente implementador) · Líderes de equipo (opcional)</p>
<p class="details-note">Es fundamental la participación del rol de implementador. Para los demás roles administrativos, la asistencia es opcional.</p>`,
    },
    durations: [90, 60],
  },
  {
    id: 'agentes',
    name: 'Agentes',
    audience: 'Agente',
    icon: 'user',
    description: 'Sesión enfocada en el uso de Atom desde la perspectiva del asesor/agente. Cubre recepción, gestión y cierre de conversaciones.',
    durationDetails: {
      90: `<p>Sesión Enfocada al uso de Atom de cara al asesor/agente. Este espacio está dedicado exclusivamente a capacitación de asesores comerciales y de servicio.</p>
<p><b>Los principales temas que abordaremos:</b></p>
<ul>
  <li>Bandejas &amp; Vistas</li>
  <li>Importancia de los estados online/offline</li>
  <li>Gestión de conversaciones</li>
  <li>Tipificaciones</li>
  <li>Seguimiento de conversaciones</li>
  <li>Uso de plantillas individuales</li>
  <li>Creación de conversaciones</li>
</ul>
<p><b>¿Quiénes deben asistir?</b><br>Rol de agente · Rol de Supervisor</p>
<p class="details-note">Recomendamos haber validado que los agentes ya tengan acceso a <a href="https://app.atomchat.io/" target="_blank">app.atomchat.io</a>. Para los roles de administrador es opcional pues no se abordarán características de configuración.</p>`,
      60: `<p>Este espacio está diseñado como un refuerzo de conocimientos para asesores comerciales y de servicio, enfocado en optimizar el uso de la plataforma en su gestión diaria.</p>
<p><b>Durante la sesión abordaremos temas clave como:</b></p>
<ul>
  <li>Bandejas y vistas</li>
  <li>Importancia de los estados (online/offline)</li>
  <li>Gestión de conversaciones</li>
  <li>Tipificaciones</li>
  <li>Seguimiento de conversaciones</li>
  <li>Uso de plantillas individuales</li>
  <li>Creación de conversaciones</li>
</ul>
<p><b>¿Quiénes deben asistir?</b><br>Rol de agente · Rol de supervisor</p>`,
    },
    durations: [90, 60],
  },
];
