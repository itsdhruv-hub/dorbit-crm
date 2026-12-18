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
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'leads', label: 'Leads', shortLabel: 'Leads', icon: UserPlus },
  { id: 'customers', label: 'Customers', shortLabel: 'Clients', icon: Users },
  { id: 'projects', label: 'Projects', shortLabel: 'Projects', icon: FolderKanban },
  { id: 'wallet', label: 'Wallet', shortLabel: 'Wallet', icon: Wallet },
  { id: 'expenses', label: 'Expenses', shortLabel: 'Expenses', icon: Receipt },
];

const PAGE_META = {
  dashboard: { title: 'Dashboard', subtitle: 'Earnings, follow-ups & agency overview' },
  leads: { title: 'Leads', subtitle: 'Track inquiries, follow-up calls & convert deals' },
  customers: { title: 'Customers', subtitle: 'Clients organized by service category' },
  projects: { title: 'Projects', subtitle: 'Manage project stages & generate invoices' },
  wallet: { title: 'Partner Wallet', subtitle: 'Monthly capital added by the 3 partners' },
  expenses: { title: 'Expenses', subtitle: 'Company expenses & monthly spending' },
};

export default function Layout({
  activePage,
  onNavigate,
  dueFollowUpsCount = 0,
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
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          {userEmail && (
            <div
              style={{
                fontSize: 12,
                color: '#475569',
                fontWeight: 500,
                marginBottom: 8,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
              title={userEmail}
            >
              {userEmail}
            </div>
          )}
          {onSignOut && (
            <button
              className="btn btn-secondary btn-sm"
              style={{ width: '100%', marginBottom: 8 }}
              onClick={onSignOut}
            >
              <LogOut size={14} /> Sign Out
            </button>
          )}
          <div>Techno Dorbit &copy; {new Date().getFullYear()}</div>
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

          {dueFollowUpsCount > 0 && (
            <button
              className="followup-pill-btn"
              onClick={() => handleSelect('leads')}
              title="View clients whose follow-up time is due"
            >
              <BellRing size={15} />
              <span>
                {dueFollowUpsCount} Due
              </span>
            </button>
          )}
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
              </span>
              <span className="mobile-tab-label">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
