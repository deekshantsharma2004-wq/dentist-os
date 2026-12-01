import { useEffect, useState } from 'react';
import { NavLink, Outlet, Link, useNavigate } from 'react-router-dom';
import { HeartPulse, Bell, LogOut, Building2, Menu, X } from 'lucide-react';
import { api } from '../lib/api';
import { OfflineBanner } from './ui';
import { getSession, clearSession, updateSession, applyTenantTheme, ROLE_LABELS } from '../lib/auth';

// Role keys: super (agency owner), admin (clinic admin), dentist, front (receptionist)
const ALL = ['super', 'admin', 'dentist', 'front'];
const groups = [
  { label: null, items: [{ to: '/admin', label: 'Dashboard', end: true, roles: ALL }] },
  { label: null, items: [{ to: '/admin/audit', label: 'Clinic Audit', roles: ['admin', 'super'] }] },
  {
    label: 'CLINICAL',
    items: [
      { to: '/admin/patients', label: 'Patients', roles: ['admin', 'front', 'dentist'] },
      { to: '/admin/appointments', label: 'Appointments', roles: ['admin', 'front', 'dentist'] },
      { to: '/admin/treatment-plans', label: 'Treatment Plans', roles: ['admin', 'dentist'] },
      { to: '/admin/tooth-chart', label: 'Tooth Chart', roles: ['admin', 'dentist'] },
      { to: '/admin/dentists', label: 'Dentists', roles: ['admin'] },
      { to: '/admin/lab-tracker', label: 'Lab Tracker', roles: ['admin', 'dentist', 'front'] },
      { to: '/admin/prescriptions', label: 'Prescriptions', roles: ['admin', 'dentist'] },
      { to: '/admin/clinical-notes', label: 'Clinical Notes', roles: ['admin', 'dentist'] },
      { to: '/admin/consents', label: 'Consent & Estimates', roles: ['admin', 'dentist', 'front'] },
      { to: '/admin/xray-vault', label: 'X-Ray Vault', roles: ['admin', 'dentist', 'front'] }
    ]
  },
  { label: 'FINANCIAL', items: [
      { to: '/admin/invoices', label: 'Invoices', roles: ['admin', 'front'] },
      { to: '/admin/expenses', label: 'Expenses & Payables', roles: ['admin'] },
      { to: '/admin/payouts', label: 'Consultant Payouts', roles: ['admin', 'super'] }
    ] },
  {
    label: 'MARKETING',
    items: [
      { to: '/admin/leads', label: 'Lead CRM', roles: ['admin', 'front'] },
      { to: '/admin/social', label: 'Social Media', roles: ['admin'] },
      { to: '/admin/reviews', label: 'Reviews', roles: ['admin', 'front'] },
      { to: '/admin/blog', label: 'Blog Articles', roles: ['admin', 'super'] },
      { to: '/admin/recall', label: 'Recall', roles: ['admin', 'front'] },
      { to: '/admin/waitlist', label: 'Waitlist', roles: ['admin', 'front'] },
      { to: '/admin/missed-calls', label: 'Missed-Call Log', roles: ['admin', 'front'] },
      { to: '/admin/intake', label: 'Intake Forms', roles: ['admin', 'front', 'dentist'] }
    ]
  },
  {
    label: 'AUTOMATION',
    items: [
      { to: '/admin/automations', label: 'Automations', roles: ['admin'] },
      { to: '/admin/ai-assistant', label: 'Clinic Assistant', roles: ['admin', 'dentist'] },
      { to: '/admin/tasks', label: 'Tasks', roles: ['admin', 'front', 'dentist'] }
    ]
  },
  {
    label: 'CHANNELS',
    items: [
      { to: '/admin/whatsapp', label: 'WhatsApp', roles: ['admin', 'front'] },
      { to: '/admin/qr-codes', label: 'QR Codes', roles: ['admin', 'front'] }
    ]
  },
  {
    label: 'SYSTEM',
    items: [
      { to: '/admin/inventory', label: 'Inventory', roles: ['admin', 'dentist'] },
      { to: '/admin/integrations', label: 'Integrations', roles: ['admin', 'super'] },
      { to: '/admin/settings', label: 'Settings', roles: ['admin'] },
      { to: '/admin/compliance', label: 'Legal & Compliance', roles: ['admin'] },
      { to: '/admin/staff', label: 'Staff & Logins', roles: ['admin', 'super'] }
    ]
  },
  {
    label: 'AGENCY',
    items: [
      { to: '/admin/agency', label: 'Agency Mgmt', roles: ['super'] },
      { to: '/admin/website', label: 'Website Mgr', roles: ['super', 'admin'] }
    ]
  }
];

export default function AdminLayout() {
  const navigate = useNavigate();
  const [session, setSessionState] = useState(getSession());
  const [tenants, setTenants] = useState([]);
  const [dash, setDash] = useState(null);
  const [bellOpen, setBellOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);

  const isSuper = session?.staff?.role === 'super';
  const role = session?.staff?.role || 'admin';

  useEffect(() => {
    // White-label theming: use the switched tenant's brand color, else the staff member's clinic
    let t = session?.tenant || null;
    if (isSuper && session?.viewTenantId) {
      t = tenants.find((x) => x.id === session.viewTenantId) || null;
    }
    applyTenantTheme(isSuper && !session?.viewTenantId ? null : t);
  }, [session?.viewTenantId, tenants, isSuper, session?.tenant]);

  useEffect(() => {
    if (isSuper) {
      api
        .get('/tenants')
        .then(setTenants)
        .catch(() => {});
    }
    api
      .get('/dashboard')
      .then(setDash)
      .catch(() => {});
  }, [isSuper]);

  const notes = [];
  if (dash) {
    (dash.tasks || []).slice(0, 4).forEach((t) =>
      notes.push({ icon: '📋', label: t.title || 'Pending task', to: '/admin/tasks' })
    );
    (dash.lowStock || []).slice(0, 3).forEach((i) =>
      notes.push({ icon: '📦', label: `Low stock: ${i.item} (${i.quantity} ${i.unit} left)`, to: '/admin/inventory' })
    );
    if (dash.pendingInvoicesCount > 0) {
      notes.push({
        icon: '🧾',
        label: `${dash.pendingInvoicesCount} pending invoice${dash.pendingInvoicesCount > 1 ? 's' : ''} · ₹${dash.pendingInvoicesAmount.toLocaleString('en-IN')}`,
        to: '/admin/invoices'
      });
    }
  }

  const logout = async () => {
    try { await api.post('/auth/logout', {}); } catch (_) {}
    clearSession();
    applyTenantTheme(null);
    navigate('/admin-login');
  };

  const switchTenant = async (e) => {
    const id = e.target.value ? Number(e.target.value) : null;
    // Server mode reads viewTenantId from the SERVER session — must tell it.
    try { await api.put('/auth/view-tenant', { tenantId: id }); } catch (_) {}
    updateSession({ viewTenantId: id });
    setSessionState(getSession());
    // Reload so every module re-fetches with the new tenant scope
    window.location.reload();
  };

  const activeTenant = isSuper
    ? session?.viewTenantId
      ? tenants.find((x) => x.id === session.viewTenantId)?.name || '…'
      : 'All clinics'
    : session?.tenant?.name || 'Dental Clinic';

  return (
    <div className="flex min-h-dvh">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground">Skip to content</a>
      {navOpen && (
        <button type="button" aria-label="Close menu" onClick={() => setNavOpen(false)} className="fixed inset-0 z-40 bg-black/50 lg:hidden" />
      )}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-64 max-w-[85vw] flex-col overflow-y-auto border-r bg-card transition-transform duration-200 lg:z-40 lg:w-60 lg:translate-x-0 print:hidden ${navOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <button onClick={() => setNavOpen(false)} aria-label="Close menu" className="absolute right-2 top-2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md text-muted-foreground hover:bg-muted lg:hidden">
          <X className="h-5 w-5" />
        </button>
        <Link to="/admin" className="flex items-center gap-2 border-b px-5 py-4">
          <span className="rounded-full bg-primary/10 p-2">
            <HeartPulse className="h-5 w-5 text-primary" />
          </span>
          <div>
            <p className="font-bold leading-tight">DentOS</p>
            <p className="text-xs text-muted-foreground">{session?.tenant?.name || 'Dental Practice OS'}</p>
          </div>
        </Link>
        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Admin">
          {groups.map((g, gi) => {
            const items = g.items.filter((item) => !item.roles || item.roles.includes(role));
            if (!items.length) return null;
            return (
              <div key={gi}>
                {g.label && (
                  <p className="mb-1 mt-4 px-3 text-[11px] font-semibold tracking-wider text-muted-foreground">
                    {g.label}
                  </p>
                )}
                {items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setNavOpen(false)}
                    className={({ isActive }) =>
                      'flex min-h-[44px] items-center rounded-md px-3 py-2 text-sm font-medium transition-colors ' +
                      (isActive
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground')
                    }
                  >
                    {item.label}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-1 flex-col bg-muted/30 lg:ml-60">
        <header className="safe-top sticky top-0 z-30 flex min-h-[56px] items-center justify-between gap-2 border-b bg-card px-3 sm:px-6 print:hidden">
          <div className="flex min-w-0 items-center gap-1">
            <button onClick={() => setNavOpen(true)} aria-label="Open menu" className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md text-muted-foreground hover:bg-muted lg:hidden">
              <Menu className="h-5 w-5" />
            </button>
            <p className="truncate text-sm font-medium text-muted-foreground">{activeTenant}</p>
          </div>
          <div className="flex items-center gap-4">
            {isSuper && (
              <div className="flex items-center gap-2 rounded-md border bg-muted/50 px-2 py-1.5 text-sm">
                <Building2 className="h-4 w-4 text-primary" />
                <select
                  value={session?.viewTenantId || ''}
                  onChange={switchTenant}
                  className="bg-transparent text-sm font-medium outline-none"
                >
                  <option value="">All clinics</option>
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="relative">
              <button
                onClick={() => setBellOpen((o) => !o)}
                title="Notifications"
                className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <Bell className="h-4 w-4" />
                {notes.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
                    {notes.length}
                  </span>
                )}
              </button>
              {bellOpen && (
                <div className="absolute right-0 top-11 z-50 w-[calc(100vw-2rem)] max-w-80 rounded-lg border bg-popover p-2 shadow-lg">
                  {notes.length === 0 ? (
                    <p className="px-3 py-4 text-center text-sm text-muted-foreground">All caught up 🎉</p>
                  ) : (
                    notes.map((n, i) => (
                      <Link
                        key={i}
                        to={n.to}
                        onClick={() => setBellOpen(false)}
                        className="flex items-start gap-2 rounded-md px-3 py-2 text-sm hover:bg-accent"
                      >
                        <span>{n.icon}</span>
                        <span className="flex-1">{n.label}</span>
                      </Link>
                    ))
                  )}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                {(session?.staff?.name || 'A').slice(0, 1)}
              </span>
              <div className="leading-tight">
                <p className="text-sm font-medium">{session?.staff?.name || 'Staff'}</p>
                <p className="text-[11px] text-muted-foreground">
                  {ROLE_LABELS[role] || role} · {activeTenant}
                </p>
              </div>
              <button
                onClick={logout}
                title="Sign out"
                className="ml-2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>
        <OfflineBanner />
        <main id="main-content" tabIndex={-1} className="safe-bottom min-w-0 flex-1 p-3 outline-none sm:p-6 print:p-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
