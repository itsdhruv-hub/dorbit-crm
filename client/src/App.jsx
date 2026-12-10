import { useEffect, useState } from 'react';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Leads from './pages/Leads';
import Customers from './pages/Customers';
import Projects from './pages/Projects';
import Wallet from './pages/Wallet';
import Expenses from './pages/Expenses';
import AgreementSigningPage from './pages/AgreementSigningPage';
import { api } from './api/client';
import { supabase } from './lib/supabase';
import { isFollowUpDueLocal } from './utils/format';

function AdminCrmApp() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [activePage, setActivePage] = useState('dashboard');
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);
  const [dueFollowUpsCount, setDueFollowUpsCount] = useState(0);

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

  useEffect(() => {
    if (!session) return;
    let active = true;
    const checkDue = async () => {
      try {
        const leads = await api.getLeads();
        if (!active) return;
        const count = leads.filter(
          (l) => Boolean(l.is_followup_due) || isFollowUpDueLocal(l)
        ).length;
        setDueFollowUpsCount(count);
      } catch {
        // ignore if schema not applied yet
      }
    };
    checkDue();
    const timer = setInterval(checkDue, 60000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [session]);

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
    <Layout
      activePage={activePage}
      onNavigate={handleNavigate}
      dueFollowUpsCount={dueFollowUpsCount}
      userEmail={session.user?.email}
      onSignOut={handleSignOut}
    >
      {activePage === 'dashboard' && (
        <Dashboard onNavigate={handleNavigate} onRefreshDue={setDueFollowUpsCount} />
      )}
      {activePage === 'leads' && <Leads onRefreshDue={setDueFollowUpsCount} />}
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
