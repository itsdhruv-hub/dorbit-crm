export function formatCurrency(amount) {
  const num = Number(amount || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
}

export function formatPdfMoney(amount) {
  const num = Number(amount || 0);
  return `Rs. ${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num)}`;
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(dateTimeStr) {
  if (!dateTimeStr) return '—';
  const normalized = dateTimeStr.includes('T') ? dateTimeStr : dateTimeStr.replace(' ', 'T');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return dateTimeStr;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function isFollowUpDueLocal(lead) {
  if (!lead?.follow_up_at) return false;
  if (lead.status !== 'New' && lead.status !== 'Follow-up') return false;
  const raw = lead.follow_up_at.includes('T')
    ? lead.follow_up_at
    : lead.follow_up_at.replace(' ', 'T');
  const target = new Date(raw);
  return !Number.isNaN(target.getTime()) && target.getTime() <= Date.now();
}

export function toDateTimeLocalInput(dtStr) {
  if (!dtStr) return '';
  const normalized = dtStr.includes('T') ? dtStr : dtStr.replace(' ', 'T');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return normalized.slice(0, 16);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function currentMonthKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function todayDateKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseLocalDay(dateInput) {
  if (!dateInput) return null;
  const str = String(dateInput).trim();
  const ymdMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymdMatch && !str.includes('T')) {
    const d = new Date(Number(ymdMatch[1]), Number(ymdMatch[2]) - 1, Number(ymdMatch[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

export function formatElapsedDays(days) {
  const total = Math.max(0, Math.floor(Number(days) || 0));
  if (total === 0) return 'Today';
  if (total === 1) return '1 day';
  if (total < 30) return `${total} days`;
  if (total < 365) {
    const months = Math.floor(total / 30);
    const rem = total % 30;
    return `${months} mo${months > 1 ? 's' : ''}${rem > 0 ? ` ${rem}d` : ''}`;
  }
  const years = Math.floor(total / 365);
  const remMonths = Math.floor((total % 365) / 30);
  return `${years} yr${years > 1 ? 's' : ''}${remMonths > 0 ? ` ${remMonths}m` : ''}`;
}

export function getProjectRunningInfo(project) {
  const rawDate = project?.start_date || project?.created_at;
  const startDay = parseLocalDay(rawDate);
  const today = parseLocalDay(todayDateKey());
  const startLabel = project?.start_date
    ? formatDate(project.start_date)
    : project?.created_at
      ? formatDate(String(project.created_at).slice(0, 10))
      : '—';
  const status = project?.project_status;

  if (!startDay || !today) {
    return {
      days: 0,
      label: status === 'Not Started' ? 'Not started yet' : 'Active',
      subLabel: startLabel !== '—' ? `Started ${startLabel}` : 'No start date',
      isLongRunning: false,
    };
  }

  const diffDays = Math.round((today.getTime() - startDay.getTime()) / 86400000);

  if (status === 'Completed') {
    return {
      days: Math.max(0, diffDays),
      label: 'Completed',
      subLabel: `Started ${startLabel}`,
      isLongRunning: false,
    };
  }

  if (status === 'Not Started') {
    if (diffDays < 0) {
      const ahead = Math.abs(diffDays);
      return {
        days: 0,
        label: `Starts in ${ahead} day${ahead === 1 ? '' : 's'}`,
        subLabel: `Planned ${startLabel}`,
        isLongRunning: false,
      };
    }
    return {
      days: diffDays,
      label: diffDays === 0 ? 'Not started yet' : `Not started (${formatElapsedDays(diffDays)})`,
      subLabel: diffDays === 0 ? 'Added today' : `Waiting since ${startLabel}`,
      isLongRunning: diffDays >= 14,
    };
  }

  if (diffDays < 0) {
    const ahead = Math.abs(diffDays);
    return {
      days: 0,
      label: `Starts in ${ahead} day${ahead === 1 ? '' : 's'}`,
      subLabel: `Planned ${startLabel}`,
      isLongRunning: false,
    };
  }

  return {
    days: diffDays,
    label: diffDays === 0 ? 'Started today' : `${formatElapsedDays(diffDays)} running`,
    subLabel: `Started ${startLabel}`,
    isLongRunning: diffDays >= 30,
  };
}
