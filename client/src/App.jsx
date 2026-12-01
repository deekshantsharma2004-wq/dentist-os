import React, { useEffect, lazy, Suspense } from 'react';
import { Routes, Route, useLocation, Link } from 'react-router-dom';
import PublicLayout from './components/PublicLayout.jsx';
import AdminLayout from './components/AdminLayout.jsx';
import AdminLogin from './pages/admin/AdminLogin.jsx';
import { getSession } from './lib/auth';
import { Navigate } from 'react-router-dom';
import { LoadingSkeleton } from './components/ui';
import Home from './pages/public/Home.jsx';
import Services from './pages/public/Services.jsx';
import Team from './pages/public/Team.jsx';
import Reviews from './pages/public/Reviews.jsx';
import Contact from './pages/public/Contact.jsx';
import Book from './pages/public/Book.jsx';
// Secondary public pages are code-split (frontend round 52): the first-load
// bundle only carries the conversion path (Home/Services/Team/Reviews/
// Contact/Book). Portal/Intake/Blog/Legal load on demand.
const Portal = lazy(() => import('./pages/public/Portal.jsx'));
const Legal = lazy(() => import('./pages/public/Legal.jsx'));
const DataRights = lazy(() => import('./pages/public/DataRights.jsx'));
const Intake = lazy(() => import('./pages/public/Intake.jsx'));
const Blog = lazy(() => import('./pages/public/Blog.jsx'));
const BlogPost = lazy(() => import('./pages/public/BlogPost.jsx'));
// Admin pages are code-split (big-rounds 2026-11-30): the public bundle no
// longer carries the whole admin + recharts. Public pages stay eager.
const Dashboard = lazy(() => import('./pages/admin/Dashboard.jsx'));
const Patients = lazy(() => import('./pages/admin/Patients.jsx'));
const PatientProfile = lazy(() => import('./pages/admin/PatientProfile.jsx'));
const Appointments = lazy(() => import('./pages/admin/Appointments.jsx'));
const TreatmentPlans = lazy(() => import('./pages/admin/TreatmentPlans.jsx'));
const ToothChart = lazy(() => import('./pages/admin/ToothChart.jsx'));
const Dentists = lazy(() => import('./pages/admin/Dentists.jsx'));
const Invoices = lazy(() => import('./pages/admin/Invoices.jsx'));
const LeadCRM = lazy(() => import('./pages/admin/LeadCRM.jsx'));
const Social = lazy(() => import('./pages/admin/Social.jsx'));
const ReviewsAdmin = lazy(() => import('./pages/admin/ReviewsAdmin.jsx'));
const Recall = lazy(() => import('./pages/admin/Recall.jsx'));
const Automations = lazy(() => import('./pages/admin/Automations.jsx'));
const AiAssistant = lazy(() => import('./pages/admin/AiAssistant.jsx'));
const Tasks = lazy(() => import('./pages/admin/Tasks.jsx'));
const WhatsApp = lazy(() => import('./pages/admin/WhatsApp.jsx'));
const QrCodes = lazy(() => import('./pages/admin/QrCodes.jsx'));
const Inventory = lazy(() => import('./pages/admin/Inventory.jsx'));
const Settings = lazy(() => import('./pages/admin/Settings.jsx'));
const Integrations = lazy(() => import('./pages/admin/Integrations.jsx'));
const Agency = lazy(() => import('./pages/admin/Agency.jsx'));
const WebsiteMgr = lazy(() => import('./pages/admin/WebsiteMgr.jsx'));
const Compliance = lazy(() => import('./pages/admin/Compliance.jsx'));
const Staff = lazy(() => import('./pages/admin/Staff.jsx'));
const Expenses = lazy(() => import('./pages/admin/Expenses.jsx'));
const Waitlist = lazy(() => import('./pages/admin/Waitlist.jsx'));
const MissedCalls = lazy(() => import('./pages/admin/MissedCalls.jsx'));
const IntakeAdmin = lazy(() => import('./pages/admin/IntakeAdmin.jsx'));
const BlogAdmin = lazy(() => import('./pages/admin/BlogAdmin.jsx'));
const LabTracker = lazy(() => import('./pages/admin/LabTracker.jsx'));
const Prescriptions = lazy(() => import('./pages/admin/Prescriptions.jsx'));
const ClinicalNotes = lazy(() => import('./pages/admin/ClinicalNotes.jsx'));
const Consents = lazy(() => import('./pages/admin/Consents.jsx'));
const Audit = lazy(() => import('./pages/admin/Audit.jsx'));
const XrayVault = lazy(() => import('./pages/admin/XrayVault.jsx'));
const Payouts = lazy(() => import('./pages/admin/Payouts.jsx'));

// Reset scroll to top on every route change (HashRouter keeps scroll position otherwise)
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function RequireStaff({ children }) {
  const s = getSession();
  if (!s || !s.staff) return <Navigate to="/admin-login" replace />;
  return children;
}

// Per-route role guard (audit S3): mirrors the nav roles in AdminLayout and
// the server TABLE_ACCESS matrix. A role that cannot see a section in the nav
// also cannot open it by typing the URL.
function RequireRole({ roles, children }) {
  const s = getSession();
  if (!s || !s.staff) return <Navigate to="/admin-login" replace />;
  // Suspense here covers every lazy admin page behind a role guard.
  const wrapped = <Suspense fallback={<LoadingSkeleton rows={4} />}>{children}</Suspense>;
  if (s.staff.role === 'super') return wrapped;
  if (!roles.includes(s.staff.role)) return <Navigate to="/admin" replace />;
  return wrapped;
}
const R = {
  audit: ['admin'],
  patients: ['admin', 'front', 'dentist'],
  appointments: ['admin', 'front', 'dentist'],
  treatmentPlans: ['admin', 'dentist'],
  toothChart: ['admin', 'dentist'],
  dentists: ['admin'],
  invoices: ['admin', 'front'],
  leads: ['admin', 'front'],
  social: ['admin'],
  reviews: ['admin', 'front'],
  recall: ['admin', 'front'],
  automations: ['admin'],
  aiAssistant: ['admin', 'dentist'],
  tasks: ['admin', 'front', 'dentist'],
  whatsapp: ['admin', 'front'],
  qrCodes: ['admin', 'front'],
  inventory: ['admin', 'dentist'],
  settings: ['admin'],
  integrations: ['admin'],
  agency: [], // super only (RequireRole lets super through)
  website: ['admin'],
  compliance: ['admin'],
  staff: ['admin', 'super'],
  expenses: ['admin'],
  waitlist: ['admin', 'front'],
  missedCalls: ['admin', 'front'],
  intake: ['admin', 'front', 'dentist'],
  labTracker: ['admin', 'dentist', 'front'],
  prescriptions: ['admin', 'dentist'],
  clinicalNotes: ['admin', 'dentist'],
  consents: ['admin', 'dentist', 'front'],
  blog: ['admin'],
  xrayVault: ['admin', 'dentist', 'front'],
  payouts: ['admin']
};

class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { crashed: false }; }
  static getDerivedStateFromError() { return { crashed: true }; }
  render() {
    if (this.state.crashed) {
      return (
        <div className="mx-auto max-w-md p-10 text-center">
          <p className="font-semibold">Page load me gadbad ho gayi</p>
          <p className="mt-1 text-sm text-muted-foreground">Aapka saved data safe hai. Page dobara load karo.</p>
          <button className="mt-4 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground" onClick={() => window.location.reload()}>Reload page</button>
        </div>
      );
    }
    return this.props.children;
  }
}

function NotFound() {
  return (
    <div className="mx-auto max-w-md p-10 text-center">
      <p className="text-2xl font-bold">Page nahi mila</p>
      <p className="mt-1 text-sm text-muted-foreground">Ye link purana ya galat ho sakta hai.</p>
      {/* Link (not href="#/"): works in both HashRouter demo and BrowserRouter server mode. */}
      <Link to="/" className="mt-4 inline-flex min-h-[44px] items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Home par jao</Link>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ScrollToTop />
      <Routes>
      <Route path="/admin-login" element={<AdminLogin />} />
      <Route element={<PublicLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/services" element={<Services />} />
        <Route path="/team" element={<Team />} />
        <Route path="/reviews" element={<Reviews />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/book" element={<Book />} />
        <Route path="/portal" element={<Suspense fallback={<LoadingSkeleton rows={3} />}><Portal /></Suspense>} />
        <Route path="/privacy" element={<Suspense fallback={<LoadingSkeleton rows={3} />}><Legal /></Suspense>} />
        <Route path="/terms" element={<Suspense fallback={<LoadingSkeleton rows={3} />}><Legal /></Suspense>} />
        <Route path="/grievance" element={<Suspense fallback={<LoadingSkeleton rows={3} />}><Legal /></Suspense>} />
        <Route path="/consent" element={<Suspense fallback={<LoadingSkeleton rows={3} />}><Legal /></Suspense>} />
        <Route path="/cookies" element={<Suspense fallback={<LoadingSkeleton rows={3} />}><Legal /></Suspense>} />
        <Route path="/data-rights" element={<Suspense fallback={<LoadingSkeleton rows={3} />}><DataRights /></Suspense>} />
        <Route path="/intake" element={<Suspense fallback={<LoadingSkeleton rows={3} />}><Intake /></Suspense>} />
        <Route path="/blog" element={<Suspense fallback={<LoadingSkeleton rows={3} />}><Blog /></Suspense>} />
        <Route path="/blog/:slug" element={<Suspense fallback={<LoadingSkeleton rows={3} />}><BlogPost /></Suspense>} />
      </Route>
      <Route path="/admin" element={<RequireStaff><AdminLayout /></RequireStaff>}>
        <Route index element={<Suspense fallback={<LoadingSkeleton rows={4} />}><Dashboard /></Suspense>} />
        <Route path="audit" element={<RequireRole roles={R.audit}><Suspense fallback={<LoadingSkeleton rows={4} />}><Audit /></Suspense></RequireRole>} />
        <Route path="patients" element={<RequireRole roles={R.patients}><Suspense fallback={<LoadingSkeleton rows={4} />}><Patients /></Suspense></RequireRole>} />
        <Route path="patients/:id" element={<RequireRole roles={R.patients}><Suspense fallback={<LoadingSkeleton rows={5} />}><PatientProfile /></Suspense></RequireRole>} />
        <Route path="xray-vault" element={<RequireRole roles={R.xrayVault}><Suspense fallback={<LoadingSkeleton rows={3} />}><XrayVault /></Suspense></RequireRole>} />
        <Route path="payouts" element={<RequireRole roles={R.payouts}><Suspense fallback={<LoadingSkeleton rows={3} />}><Payouts /></Suspense></RequireRole>} />
        <Route path="appointments" element={<RequireRole roles={R.appointments}><Appointments /></RequireRole>} />
        <Route path="treatment-plans" element={<RequireRole roles={R.treatmentPlans}><TreatmentPlans /></RequireRole>} />
        <Route path="tooth-chart" element={<RequireRole roles={R.toothChart}><ToothChart /></RequireRole>} />
        <Route path="dentists" element={<RequireRole roles={R.dentists}><Dentists /></RequireRole>} />
        <Route path="invoices" element={<RequireRole roles={R.invoices}><Invoices /></RequireRole>} />
        <Route path="leads" element={<RequireRole roles={R.leads}><LeadCRM /></RequireRole>} />
        <Route path="social" element={<RequireRole roles={R.social}><Social /></RequireRole>} />
        <Route path="reviews" element={<RequireRole roles={R.reviews}><ReviewsAdmin /></RequireRole>} />
        <Route path="recall" element={<RequireRole roles={R.recall}><Recall /></RequireRole>} />
        <Route path="automations" element={<RequireRole roles={R.automations}><Automations /></RequireRole>} />
        <Route path="ai-assistant" element={<RequireRole roles={R.aiAssistant}><AiAssistant /></RequireRole>} />
        <Route path="tasks" element={<RequireRole roles={R.tasks}><Tasks /></RequireRole>} />
        <Route path="whatsapp" element={<RequireRole roles={R.whatsapp}><WhatsApp /></RequireRole>} />
        <Route path="qr-codes" element={<RequireRole roles={R.qrCodes}><QrCodes /></RequireRole>} />
        <Route path="inventory" element={<RequireRole roles={R.inventory}><Inventory /></RequireRole>} />
        <Route path="settings" element={<RequireRole roles={R.settings}><Settings /></RequireRole>} />
        <Route path="integrations" element={<RequireRole roles={R.integrations}><Integrations /></RequireRole>} />
        <Route path="agency" element={<RequireRole roles={R.agency}><Agency /></RequireRole>} />
        <Route path="website" element={<RequireRole roles={R.website}><WebsiteMgr /></RequireRole>} />
        <Route path="compliance" element={<RequireRole roles={R.compliance}><Compliance /></RequireRole>} />
        <Route path="staff" element={<RequireRole roles={R.staff}><Staff /></RequireRole>} />
        <Route path="expenses" element={<RequireRole roles={R.expenses}><Expenses /></RequireRole>} />
        <Route path="waitlist" element={<RequireRole roles={R.waitlist}><Waitlist /></RequireRole>} />
        <Route path="missed-calls" element={<RequireRole roles={R.missedCalls}><MissedCalls /></RequireRole>} />
        <Route path="intake" element={<RequireRole roles={R.intake}><IntakeAdmin /></RequireRole>} />
        <Route path="lab-tracker" element={<RequireRole roles={R.labTracker}><LabTracker /></RequireRole>} />
        <Route path="prescriptions" element={<RequireRole roles={R.prescriptions}><Prescriptions /></RequireRole>} />
        <Route path="clinical-notes" element={<RequireRole roles={R.clinicalNotes}><ClinicalNotes /></RequireRole>} />
        <Route path="consents" element={<RequireRole roles={R.consents}><Consents /></RequireRole>} />
        <Route path="blog" element={<RequireRole roles={R.blog}><BlogAdmin /></RequireRole>} />
      </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </ErrorBoundary>
  );
}
