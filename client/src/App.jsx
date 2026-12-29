import { useEffect, useState } from 'react';
import { BellRing, MessageCircle, Phone, Volume2, X, CheckCircle2 } from 'lucide-react';
import Layout from './components/Layout';
import Modal from './components/Modal';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Leads from './pages/Leads';
import MuseLeads from './pages/MuseLeads';
import Customers from './pages/Customers';
import Projects from './pages/Projects';
import Wallet from './pages/Wallet';
import Expenses from './pages/Expenses';
import AgreementSigningPage from './pages/AgreementSigningPage';
import { api } from './api/client';
import { supabase } from './lib/supabase';
import { isFollowUpDueLocal } from './utils/format';
import {
  buildAdminWhatsAppReminderUrl,
  getAlertedFollowUpsMap,
  getReminderSettings,
  markFollowUpsAlerted,
  playReminderChime,
  requestBrowserNotificationPermission,
  saveReminderSettings,
  showBrowserNotification,
  unlockAudio,
} from './utils/notifications';

function AdminCrmApp() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [activePage, setActivePage] = useState('dashboard');
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);
  const [dueFollowUps, setDueFollowUps] = useState([]);
  const [dueFollowUpsCount, setDueFollowUpsCount] = useState(0);
  const [museLeadsCount, setMuseLeadsCount] = useState(0);

  // Reminder Settings & Live Toast
  const [reminderSettings, setReminderSettings] = useState(() => getReminderSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsForm, setSettingsForm] = useState(() => getReminderSettings());
  const [permStatus, setPermStatus] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [testPlayedMsg, setTestPlayedMsg] = useState('');
  const [toastLeads, setToastLeads] = useState([]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session || null);
      setAuthReady(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession || null);
      setAuthReady(true);
    });

    return () => subscription.unsubscribe();
  }, []);

  // Unlock Web Audio on first user interaction so timer chimes play reliably
  useEffect(() => {
    const onFirstGesture = () => {
      unlockAudio();
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, []);

  // Poll due follow-ups every 15s and trigger chime + notification for newly due leads
  useEffect(() => {
    if (!session) return;
    let active = true;

    const checkDue = async () => {
      try {
        const leads = await api.getLeads({ status: 'All' });
        if (!active) return;
        const due = leads.filter(
          (l) => Boolean(l.is_followup_due) || isFollowUpDueLocal(l)
        );
        setDueFollowUps(due);
        setDueFollowUpsCount(due.length);

        const alertedMap = getAlertedFollowUpsMap();
        const newlyDue = due.filter((l) => alertedMap[l.id] !== (l.follow_up_at || 'due'));

        if (newlyDue.length > 0) {
          markFollowUpsAlerted(newlyDue);
          const cfg = getReminderSettings();
          if (cfg.soundEnabled) playReminderChime();
          if (cfg.browserNotify) {
            const first = newlyDue[0];
            showBrowserNotification({
              title:
                newlyDue.length === 1
                  ? `Follow-up Due: ${first.name}`
                  : `${newlyDue.length} Follow-ups Due Now`,
              body:
                newlyDue.length === 1
                  ? `Call ${first.phone}${first.follow_up_note ? ` — ${first.follow_up_note}` : ''}`
                  : newlyDue.map((l) => l.name).slice(0, 3).join(', '),
              onClick: () => setActivePage('leads'),
            });
          }
          setToastLeads(newlyDue);
        }
      } catch {
        // ignore background check error
      }
    };

    const refreshMuseCount = async () => {
      try {
        const museRows = await api.getMuseLeads();
        if (active) setMuseLeadsCount(museRows.length);
      } catch {
        // ignore background check error
      }
    };

    checkDue();
    refreshMuseCount();
    const timer = setInterval(checkDue, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [session]);

  const refreshMuseLeadsCount = async () => {
    try {
      const museRows = await api.getMuseLeads();
      setMuseLeadsCount(museRows.length);
    } catch {
      // ignore
    }
  };

  const handleNavigate = (page) => {
    setActivePage(page);
    if (page !== 'projects') setSelectedProjectId(null);
    if (page !== 'customers') setSelectedCustomerId(null);
  };

  const openProjectDetail = (projectId) => {
    setSelectedProjectId(projectId);
    setActivePage('projects');
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setActivePage('dashboard');
    setSelectedProjectId(null);
    setSelectedCustomerId(null);
  };

  const openReminderSettings = () => {
    const current = getReminderSettings();
    setSettingsForm(current);
    setTestPlayedMsg('');
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPermStatus(Notification.permission);
    }
    setSettingsOpen(true);
  };

  const handleSaveReminderSettings = (e) => {
    e.preventDefault();
    saveReminderSettings(settingsForm);
    setReminderSettings(settingsForm);
    setSettingsOpen(false);
  };

  const handleTestReminder = async () => {
    unlockAudio();
    const ok = playReminderChime();
    const perm = await requestBrowserNotificationPermission();
    setPermStatus(perm);
    if (perm === 'granted') {
      showBrowserNotification({
        title: 'Techno Dorbit CRM Reminder',
        body: 'Notification sound & alerts are active!',
      });
    }
    setTestPlayedMsg(
      ok
        ? 'Chime played! Sound & alerts are ready.'
        : 'Could not play audio — check device volume/mute.'
    );
  };

  const adminWaUrl = buildAdminWhatsAppReminderUrl(
    reminderSettings.adminWhatsApp,
    dueFollowUps
  );

  if (!authReady) {
    return (
      <div className="login-page">
        <div className="card panel" style={{ textAlign: 'center', minWidth: 260 }}>
          Loading Techno Dorbit CRM...
        </div>
      </div>
    );
  }

  if (!session) {
    return <Login />;
  }

  return (
    <>
      <Layout
        activePage={activePage}
        onNavigate={handleNavigate}
        dueFollowUpsCount={dueFollowUpsCount}
        museLeadsCount={museLeadsCount}
        soundEnabled={reminderSettings.soundEnabled}
        onOpenReminderSettings={openReminderSettings}
        userEmail={session.user?.email}
        onSignOut={handleSignOut}
      >
        {activePage === 'dashboard' && (
          <Dashboard
            onNavigate={handleNavigate}
            onOpenProject={openProjectDetail}
            onRefreshDue={setDueFollowUpsCount}
          />
        )}
        {activePage === 'leads' && <Leads onRefreshDue={setDueFollowUpsCount} />}
        {activePage === 'muse-leads' && (
          <MuseLeads onNavigate={handleNavigate} onRefreshCounts={refreshMuseLeadsCount} />
        )}
        {activePage === 'customers' && (
          <Customers
            onOpenProject={openProjectDetail}
            selectedCustomerId={selectedCustomerId}
            onSelectCustomer={setSelectedCustomerId}
          />
        )}
        {activePage === 'projects' && (
          <Projects
            selectedProjectId={selectedProjectId}
            onSelectProject={setSelectedProjectId}
          />
        )}
        {activePage === 'wallet' && <Wallet />}
        {activePage === 'expenses' && <Expenses />}
      </Layout>

      {/* Live Follow-up Reminder Toast */}
      {toastLeads.length > 0 && (
        <div className="reminder-toast" role="alert">
          <div className="reminder-toast-head">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 13.5, color: '#b91c1c' }}>
              <BellRing size={15} />
              Follow-up Reminder ({toastLeads.length} Due)
            </span>
            <button
              type="button"
              className="btn-danger-ghost"
              style={{ height: 26, padding: '0 4px' }}
              onClick={() => setToastLeads([])}
              aria-label="Dismiss reminder"
            >
              <X size={15} />
            </button>
          </div>

          <div style={{ fontSize: 13, color: '#334155', marginBottom: 10 }}>
            <strong>{toastLeads[0].name}</strong> ({toastLeads[0].phone})
            {toastLeads[0].follow_up_note ? ` — ${toastLeads[0].follow_up_note}` : ''}
            {toastLeads.length > 1 ? ` + ${toastLeads.length - 1} more` : ''}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <a href={`tel:${toastLeads[0].phone}`} className="btn btn-secondary btn-sm">
              <Phone size={13} /> Call
            </a>
            {adminWaUrl ? (
              <a
                href={adminWaUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-whatsapp btn-sm"
              >
                <MessageCircle size={13} /> My WhatsApp
              </a>
            ) : (
              <button
                type="button"
                className="btn btn-whatsapp btn-sm"
                onClick={() => {
                  setToastLeads([]);
                  openReminderSettings();
                }}
              >
                <MessageCircle size={13} /> Set WhatsApp
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setToastLeads([]);
                handleNavigate('leads');
              }}
            >
              Open Leads
            </button>
          </div>
        </div>
      )}

      {/* Reminder Sound & WhatsApp Alert Settings Modal */}
      {settingsOpen && (
        <Modal
          title="Reminder Sound & WhatsApp Alerts"
          onClose={() => setSettingsOpen(false)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setSettingsOpen(false)}>
                Cancel
              </button>
              <button className="btn btn-primary" form="reminder-settings-form" type="submit">
                Save Settings
              </button>
            </>
          }
        >
          <form id="reminder-settings-form" onSubmit={handleSaveReminderSettings}>
            <div className="form-field">
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 14, fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={settingsForm.soundEnabled}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, soundEnabled: e.target.checked })
                  }
                />
                Play Notification Sound when Follow-up Time is Due
              </label>
            </div>

            <div className="form-field">
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 14, fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={settingsForm.browserNotify}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, browserNotify: e.target.checked })
                  }
                />
                Show Desktop / Mobile Browser Notification ({permStatus})
              </label>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleTestReminder}
              >
                <Volume2 size={14} /> Test Sound &amp; Enable Notifications
              </button>
              {testPlayedMsg && (
                <span style={{ fontSize: 12.5, color: '#059669', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <CheckCircle2 size={14} /> {testPlayedMsg}
                </span>
              )}
            </div>

            <div className="form-field" style={{ marginBottom: 10 }}>
              <label className="form-label">Your WhatsApp Number for Due Reminders</label>
              <input
                className="input"
                placeholder="919687567294"
                value={settingsForm.adminWhatsApp}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, adminWhatsApp: e.target.value })
                }
              />
              <span style={{ fontSize: 12, color: '#64748b' }}>
                Adds a 1-tap &ldquo;Send Due List to My WhatsApp&rdquo; button. (Automatic silent WhatsApp messages when the browser is closed require Meta WhatsApp Business API.)
              </span>
            </div>

            {dueFollowUps.length > 0 && settingsForm.adminWhatsApp && (
              <a
                href={buildAdminWhatsAppReminderUrl(settingsForm.adminWhatsApp, dueFollowUps)}
                target="_blank"
                rel="noreferrer"
                className="btn btn-whatsapp"
                style={{ width: '100%' }}
              >
                <MessageCircle size={15} /> Send {dueFollowUps.length} Due Reminder(s) to My WhatsApp Now
              </a>
            )}
          </form>
        </Modal>
      )}
    </>
  );
}

export default function App() {
  const agreementMatch =
    typeof window !== 'undefined'
      ? window.location.pathname.match(/^\/agreement\/([a-zA-Z0-9_-]+)\/?$/)
      : null;

  if (agreementMatch) {
    return <AgreementSigningPage token={agreementMatch[1]} />;
  }

  return <AdminCrmApp />;
}
