import { useState } from 'react';
import {
  LayoutDashboard,
  UserPlus,
  Users,
  FolderKanban,
  Wallet,
  Receipt,
  BellRing,
  Menu,
  X,
  LogOut,
  Volume2,
  VolumeX,
  Sparkles,
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'leads', label: 'Leads', shortLabel: 'Leads', icon: UserPlus },
  { id: 'muse-leads', label: 'Muse AI Leads', shortLabel: 'Muse AI', icon: Sparkles },
  { id: 'customers', label: 'Customers', shortLabel: 'Clients', icon: Users },
  { id: 'projects', label: 'Projects', shortLabel: 'Projects', icon: FolderKanban },
  { id: 'wallet', label: 'Wallet', shortLabel: 'Wallet', icon: Wallet },
  { id: 'expenses', label: 'Expenses', shortLabel: 'Expenses', icon: Receipt },
];

const PAGE_META = {
  dashboard: { title: 'Dashboard', subtitle: 'Earnings, follow-ups & agency overview' },
  leads: { title: 'Leads', subtitle: 'Track inquiries, follow-up calls & convert deals' },
  'muse-leads': {
    title: 'Muse AI Leads',
    subtitle: 'Verified client contacts & service requirements from Muse AI',
  },
  customers: { title: 'Customers', subtitle: 'Clients organized by service category' },
  projects: { title: 'Projects', subtitle: 'Manage project stages & generate invoices' },
  wallet: { title: 'Partner Wallet', subtitle: 'Monthly capital added by the 3 partners' },
  expenses: { title: 'Expenses', subtitle: 'Company expenses & monthly spending' },
};

export default function Layout({
  activePage,
  onNavigate,
  dueFollowUpsCount = 0,
  museLeadsCount = 0,
  soundEnabled = true,
  onOpenReminderSettings,
  userEmail = '',
  onSignOut,
  children,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const meta = PAGE_META[activePage] || PAGE_META.dashboard;

  const handleSelect = (id) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  return (
    <div className="app-shell">
      {mobileOpen && (
        <div
          className="mobile-backdrop"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
        <div className="brand-card">
          <img src="/logo.png" alt="Techno Dorbit" />
          <div className="brand-text">
            <span className="brand-name">Techno Dorbit</span>
            <span className="brand-sub">Agency CRM</span>
          </div>
          {mobileOpen && (
            <button
              className="btn-danger-ghost"
              style={{ marginLeft: 'auto', color: '#94a3b8' }}
              onClick={() => setMobileOpen(false)}
              aria-label="Close menu"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <nav className="nav-list">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                className={`nav-item ${isActive ? 'active' : ''}`}
                onClick={() => handleSelect(item.id)}
              >
                <span className="nav-item-left">
                  <Icon size={18} />
                  <span>{item.label}</span>
                </span>
                {item.id === 'leads' && dueFollowUpsCount > 0 && (
                  <span className="nav-badge" title="Follow-up time done — call now">
                    {dueFollowUpsCount}
                  </span>
                )}
                {item.id === 'muse-leads' && museLeadsCount > 0 && (
                  <span
                    className="nav-badge"
                    style={{ background: '#ede9fe', color: '#6d28d9' }}
                    title="Muse AI leads waiting for review"
                  >
                    {museLeadsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          {userEmail && (
            <div className="sidebar-user-row">
              <span className="sidebar-user-email" title={userEmail}>
                {userEmail}
              </span>
              {onSignOut && (
                <button
                  type="button"
                  className="btn btn-danger-ghost btn-sm"
                  style={{ height: 28, padding: '0 6px', flexShrink: 0 }}
                  onClick={onSignOut}
                  title="Sign Out"
                >
                  <LogOut size={14} />
                </button>
              )}
            </div>
          )}
          <div className="sidebar-copy">Techno Dorbit &copy; {new Date().getFullYear()}</div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="mobile-menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>
            <div>
              <h1 className="page-title">{meta.title}</h1>
              <p className="page-subtitle">{meta.subtitle}</p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onOpenReminderSettings}
              title="Reminder Sound & WhatsApp Alert Settings"
            >
              {soundEnabled ? <Volume2 size={14} color="#0284c7" /> : <VolumeX size={14} color="#94a3b8" />}
              <span className="hide-xs">Reminders</span>
            </button>

            {dueFollowUpsCount > 0 && (
              <button
                className="followup-pill-btn"
                onClick={() => handleSelect('leads')}
                title="View clients whose follow-up time is due"
              >
                <BellRing size={14} />
                <span>{dueFollowUpsCount} Due</span>
              </button>
            )}
          </div>
        </header>

        <main className="content">{children}</main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav className="mobile-bottom-nav" aria-label="Mobile Navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`mobile-tab ${isActive ? 'active' : ''}`}
              onClick={() => handleSelect(item.id)}
            >
              <span className="mobile-tab-icon">
                <Icon size={19} />
                {item.id === 'leads' && dueFollowUpsCount > 0 && (
                  <span className="mobile-tab-badge">{dueFollowUpsCount}</span>
                )}
                {item.id === 'muse-leads' && museLeadsCount > 0 && (
                  <span className="mobile-tab-badge" style={{ background: '#7c3aed' }}>
                    {museLeadsCount}
                  </span>
                )}
              </span>
              <span className="mobile-tab-label">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
