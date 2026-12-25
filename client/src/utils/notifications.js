import { sanitizeWhatsAppNumber } from './agreementContent';
import { formatDateTime } from './format';

const SETTINGS_KEY = 'td_reminder_settings';
const ALERTED_KEY = 'td_alerted_followups';
export const DEFAULT_ADMIN_WHATSAPP = '919687567294';

let audioCtx = null;

export function getReminderSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      soundEnabled: parsed.soundEnabled !== false,
      browserNotify: parsed.browserNotify !== false,
      adminWhatsApp: parsed.adminWhatsApp || DEFAULT_ADMIN_WHATSAPP,
    };
  } catch {
    return {
      soundEnabled: true,
      browserNotify: true,
      adminWhatsApp: DEFAULT_ADMIN_WHATSAPP,
    };
  }
}

export function saveReminderSettings(next) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
}

export function unlockAudio() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!audioCtx) audioCtx = new AudioContextClass();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

export function playReminderChime() {
  try {
    const ctx = unlockAudio();
    if (!ctx) return false;

    const now = ctx.currentTime;
    const notes = [
      { freq: 880, start: 0, dur: 0.16 },
      { freq: 1174.66, start: 0.18, dur: 0.28 },
    ];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.start);

      gain.gain.setValueAtTime(0.001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(0.22, now + n.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.02);
    }
    return true;
  } catch {
    return false;
  }
}

export async function requestBrowserNotificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function showBrowserNotification({ title, body, onClick }) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    const notif = new Notification(title, {
      body,
      icon: '/logo.png',
      tag: 'td-followup-reminder',
      renotify: true,
    });
    if (onClick) {
      notif.onclick = () => {
        window.focus();
        onClick();
        notif.close();
      };
    }
  } catch {
    // ignore environments where Notification constructor fails (e.g. some mobile WebViews)
  }
}

export function getAlertedFollowUpsMap() {
  try {
    const raw = sessionStorage.getItem(ALERTED_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function markFollowUpsAlerted(leads) {
  const map = getAlertedFollowUpsMap();
  for (const l of leads) {
    map[l.id] = l.follow_up_at || 'due';
  }
  sessionStorage.setItem(ALERTED_KEY, JSON.stringify(map));
}

function toIcsUtcStamp(date) {
  const iso = date.toISOString();
  return iso.replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(value) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function downloadFollowUpCalendarReminder({ name, phone, followUpAt, note }) {
  if (!followUpAt) return false;
  const start = new Date(followUpAt);
  if (Number.isNaN(start.getTime())) return false;
  const end = new Date(start.getTime() + 15 * 60 * 1000);
  const now = new Date();

  const summary = `Call ${name || 'Client'}${phone ? ` (${phone})` : ''} — Techno Dorbit CRM`;
  const descriptionParts = [
    phone ? `Phone / WhatsApp: ${phone}` : '',
    note ? `Note: ${note}` : '',
    'Reminder from Techno Dorbit CRM',
  ].filter(Boolean);

  const uid = `td-followup-${start.getTime()}-${Math.random().toString(36).slice(2, 8)}@technodorbit.com`;
  const icsLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Techno Dorbit//CRM Follow-up//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${toIcsUtcStamp(now)}`,
    `DTSTART:${toIcsUtcStamp(start)}`,
    `DTEND:${toIcsUtcStamp(end)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT0M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(summary)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([`${icsLines.join('\r\n')}\r\n`], {
    type: 'text/calendar;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const safeName = String(name || 'followup')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'followup';
  anchor.href = url;
  anchor.download = `call-${safeName}.ics`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export function buildAdminWhatsAppReminderUrl(adminPhone, dueLeads) {
  const num = sanitizeWhatsAppNumber(adminPhone);
  if (!num || !dueLeads?.length) return '';

  const lines = dueLeads.slice(0, 8).map((l, idx) => {
    const notePart = l.follow_up_note ? ` — ${l.follow_up_note}` : '';
    return `${idx + 1}. ${l.name} (${l.phone}) · Due ${formatDateTime(l.follow_up_at)}${notePart}`;
  });

  const text =
    `Techno Dorbit CRM — Follow-up Reminder (${dueLeads.length} Due)\n\n` +
    lines.join('\n') +
    (dueLeads.length > 8 ? `\n...and ${dueLeads.length - 8} more` : '');

  return `https://wa.me/${num}?text=${encodeURIComponent(text)}`;
}
