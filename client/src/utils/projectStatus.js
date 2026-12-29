export const PROJECT_STATUSES = [
  'Not Started',
  'Ongoing',
  'Pending',
  'Finalize with Client',
  'Completed',
];

export const UNFINISHED_PROJECT_STATUSES = [
  'Ongoing',
  'Pending',
  'Not Started',
  'Finalize with Client',
];

export const PROJECT_STATUS_META = {
  'Not Started': {
    label: 'Not Started',
    shortLabel: 'Not Started',
    badgeClass: 'badge-slate',
    bg: '#f1f5f9',
    color: '#475569',
    dot: '#64748b',
  },
  Ongoing: {
    label: 'Ongoing',
    shortLabel: 'Ongoing',
    badgeClass: 'badge-blue',
    bg: '#e0f2fe',
    color: '#0369a1',
    dot: '#0284c7',
  },
  Pending: {
    label: 'Pending',
    shortLabel: 'Pending',
    badgeClass: 'badge-amber',
    bg: '#fef3c7',
    color: '#b45309',
    dot: '#d97706',
  },
  'Finalize with Client': {
    label: 'Finalize with Client',
    shortLabel: 'Client Finalize',
    badgeClass: 'badge-purple',
    bg: '#ede9fe',
    color: '#6d28d9',
    dot: '#7c3aed',
  },
  Completed: {
    label: 'Completed',
    shortLabel: 'Completed',
    badgeClass: 'badge-green',
    bg: '#dcfce7',
    color: '#15803d',
    dot: '#16a34a',
  },
};

export function inferProjectStatusFromStage(stage) {
  if (stage === 'Completed') return 'Completed';
  if (stage === 'Review') return 'Finalize with Client';
  return 'Ongoing';
}

export function normalizeProjectStatus(status, stage) {
  if (stage === 'Completed') return 'Completed';
  if (PROJECT_STATUSES.includes(status)) return status;
  return inferProjectStatusFromStage(stage);
}

const PROJECT_STATUS_TAG_RE = /^\[PROJECT_STATUS:\s*([^\]]+)\]\s*/;

export function stripProjectStatusTag(rawNotes) {
  return String(rawNotes || '').replace(PROJECT_STATUS_TAG_RE, '').trim();
}

export function parseProjectNotesAndStatus(rawNotes, dbProjectStatus, stage) {
  const raw = String(rawNotes || '');
  const match = raw.match(PROJECT_STATUS_TAG_RE);
  const tagStatus = match ? match[1].trim() : '';
  const notes = match ? raw.slice(match[0].length).trim() : raw;
  const project_status = normalizeProjectStatus(dbProjectStatus || tagStatus, stage);
  return { project_status, notes };
}

export function buildProjectNotesWithStatus(rawNotes, projectStatus) {
  const cleanNotes = stripProjectStatusTag(rawNotes);
  if (!projectStatus) return cleanNotes;
  return cleanNotes
    ? `[PROJECT_STATUS: ${projectStatus}] ${cleanNotes}`
    : `[PROJECT_STATUS: ${projectStatus}]`;
}

export function syncStageWithProjectStatus(nextStatus, currentStage) {
  if (nextStatus === 'Completed') return 'Completed';
  if (currentStage === 'Completed') {
    if (nextStatus === 'Finalize with Client') return 'Review';
    if (nextStatus === 'Not Started') return 'Planning';
    return 'Development';
  }
  return currentStage || 'Planning';
}

export function syncProjectStatusWithStage(nextStage, currentStatus) {
  if (nextStage === 'Completed') return 'Completed';
  if (currentStatus === 'Completed') {
    return nextStage === 'Review' ? 'Finalize with Client' : 'Ongoing';
  }
  return normalizeProjectStatus(currentStatus, nextStage);
}

export function getProjectStatusMeta(status) {
  return PROJECT_STATUS_META[status] || PROJECT_STATUS_META.Ongoing;
}
