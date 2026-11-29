import React, { useEffect } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import PublicLayout from './components/PublicLayout.jsx';
import AdminLayout from './components/AdminLayout.jsx';
import AdminLogin from './pages/admin/AdminLogin.jsx';
import { getSession } from './lib/auth';
import { Navigate } from 'react-router-dom';
import Home from './pages/public/Home.jsx';
import Services from './pages/public/Services.jsx';
import Team from './pages/public/Team.jsx';
import Reviews from './pages/public/Reviews.jsx';
import Contact from './pages/public/Contact.jsx';
import Book from './pages/public/Book.jsx';
import Portal from './pages/public/Portal.jsx';
import Legal from './pages/public/Legal.jsx';
import DataRights from './pages/public/DataRights.jsx';
import Dashboard from './pages/admin/Dashboard.jsx';
import Patients from './pages/admin/Patients.jsx';
import Appointments from './pages/admin/Appointments.jsx';
import TreatmentPlans from './pages/admin/TreatmentPlans.jsx';
import ToothChart from './pages/admin/ToothChart.jsx';
import Dentists from './pages/admin/Dentists.jsx';
import Invoices from './pages/admin/Invoices.jsx';
import LeadCRM from './pages/admin/LeadCRM.jsx';
import Social from './pages/admin/Social.jsx';
import ReviewsAdmin from './pages/admin/ReviewsAdmin.jsx';
import Recall from './pages/admin/Recall.jsx';
import Automations from './pages/admin/Automations.jsx';
import AiAssistant from './pages/admin/AiAssistant.jsx';
import Tasks from './pages/admin/Tasks.jsx';
import WhatsApp from './pages/admin/WhatsApp.jsx';
import QrCodes from './pages/admin/QrCodes.jsx';
import Inventory from './pages/admin/Inventory.jsx';
import Settings from './pages/admin/Settings.jsx';
import Integrations from './pages/admin/Integrations.jsx';
import Agency from './pages/admin/Agency.jsx';
import WebsiteMgr from './pages/admin/WebsiteMgr.jsx';
import Compliance from './pages/admin/Compliance.jsx';
import Staff from './pages/admin/Staff.jsx';
import Expenses from './pages/admin/Expenses.jsx';
import Waitlist from './pages/admin/Waitlist.jsx';
import MissedCalls from './pages/admin/MissedCalls.jsx';
import IntakeAdmin from './pages/admin/IntakeAdmin.jsx';
import Intake from './pages/public/Intake.jsx';
import Blog from './pages/public/Blog.jsx';
import BlogPost from './pages/public/BlogPost.jsx';
import BlogAdmin from './pages/admin/BlogAdmin.jsx';
import LabTracker from './pages/admin/LabTracker.jsx';
import Prescriptions from './pages/admin/Prescriptions.jsx';
import ClinicalNotes from './pages/admin/ClinicalNotes.jsx';
import Consents from './pages/admin/Consents.jsx';
import Audit from './pages/admin/Audit.jsx';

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
  if (s.staff.role === 'super') return children;
  if (!roles.includes(s.staff.role)) return <Navigate to="/admin" replace />;
  return children;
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
  blog: ['admin']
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
      <a href="#/" className="mt-4 inline-block rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Home par jao</a>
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
        <Route path="/portal" element={<Portal />} />
        <Route path="/privacy" element={<Legal />} />
        <Route path="/terms" element={<Legal />} />
        <Route path="/grievance" element={<Legal />} />
        <Route path="/consent" element={<Legal />} />
        <Route path="/cookies" element={<Legal />} />
        <Route path="/data-rights" element={<DataRights />} />
        <Route path="/intake" element={<Intake />} />
        <Route path="/blog" element={<Blog />} />
        <Route path="/blog/:slug" element={<BlogPost />} />
      </Route>
      <Route path="/admin" element={<RequireStaff><AdminLayout /></RequireStaff>}>
        <Route index element={<Dashboard />} />
        <Route path="audit" element={<RequireRole roles={R.audit}><Audit /></RequireRole>} />
        <Route path="patients" element={<RequireRole roles={R.patients}><Patients /></RequireRole>} />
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
