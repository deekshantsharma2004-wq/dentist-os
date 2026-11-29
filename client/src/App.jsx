import { useEffect } from 'react';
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

export default function App() {
  return (
    <>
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
        <Route path="audit" element={<Audit />} />
        <Route path="patients" element={<Patients />} />
        <Route path="appointments" element={<Appointments />} />
        <Route path="treatment-plans" element={<TreatmentPlans />} />
        <Route path="tooth-chart" element={<ToothChart />} />
        <Route path="dentists" element={<Dentists />} />
        <Route path="invoices" element={<Invoices />} />
        <Route path="leads" element={<LeadCRM />} />
        <Route path="social" element={<Social />} />
        <Route path="reviews" element={<ReviewsAdmin />} />
        <Route path="recall" element={<Recall />} />
        <Route path="automations" element={<Automations />} />
        <Route path="ai-assistant" element={<AiAssistant />} />
        <Route path="tasks" element={<Tasks />} />
        <Route path="whatsapp" element={<WhatsApp />} />
        <Route path="qr-codes" element={<QrCodes />} />
        <Route path="inventory" element={<Inventory />} />
        <Route path="settings" element={<Settings />} />
        <Route path="integrations" element={<Integrations />} />
        <Route path="agency" element={<Agency />} />
        <Route path="website" element={<WebsiteMgr />} />
        <Route path="compliance" element={<Compliance />} />
        <Route path="expenses" element={<Expenses />} />
        <Route path="waitlist" element={<Waitlist />} />
        <Route path="missed-calls" element={<MissedCalls />} />
        <Route path="intake" element={<IntakeAdmin />} />
        <Route path="lab-tracker" element={<LabTracker />} />
        <Route path="prescriptions" element={<Prescriptions />} />
        <Route path="clinical-notes" element={<ClinicalNotes />} />
        <Route path="consents" element={<Consents />} />
        <Route path="blog" element={<BlogAdmin />} />
      </Route>
      </Routes>
    </>
  );
}
