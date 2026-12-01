import { useState, useEffect } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { HeartPulse, Phone, Mail, Clock, MapPin, Menu, X, CalendarCheck, Megaphone, MessageCircle } from 'lucide-react';
import { api } from '../lib/api';
import { setSiteName, setClinicSchema } from '../lib/seo';
import { tenantPreset, applyBrandTheme } from '../lib/tenant';
import ClinicLogo from './ClinicLogo';
import { OfflineBanner } from './ui';

// Patient-facing nav only — conversion first. Staff Login / Patient Portal /
// Intake Form live in the footer (small links), not in the front nav.
const nav = [
  { to: '/', label: 'Home' },
  { to: '/services', label: 'Services' },
  { to: '/team', label: 'Our Team' },
  { to: '/reviews', label: 'Reviews' },
  { to: '/blog', label: 'Articles' },
  { to: '/contact', label: 'Contact' }
];

export default function PublicLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  // First paint uses the detected tenant's preset (logo/name/theme/phone)
  // so personalized demos never flash SmileCraft while /settings loads.
  const [siteSettings, setSiteSettings] = useState(() => tenantPreset());
  const { pathname } = useLocation();
  const onBookPage = pathname.startsWith('/book');

  const closeMenu = () => setMenuOpen(false);

  useEffect(() => {
    let isMounted = true;
    api.get('/settings')
      .then((data) => {
        if (isMounted && data) {
          setSiteSettings(data);
          setSiteName(data.clinicName, data.city);
          setClinicSchema(data);
          // Per-tenant brand theme (CSS variables): Anupama = red logo + pink
          // family. applyBrandTheme clears old vars first, so tenants
          // without a theme fall back to the default tokens cleanly.
          applyBrandTheme(data.brandTheme || null);
        }
      })
      .catch(() => {});
    return () => { isMounted = false; };
  }, []);

  // Owner-controlled in Admin → Settings / Website Mgr
  const showBanner = siteSettings?.showOfferBanner === true && String(siteSettings?.offersText || '').trim();

  // Clinic identity comes from settings (Admin → Settings) so a real clinic's
  // own name/number/address show everywhere — never a hardcoded demo number.
  const clinicName = siteSettings?.clinicName || 'SmileCraft Dental Clinic';
  const clinicPhone = siteSettings?.phone || '+91 98765 43210';
  const clinicTelHref = 'tel:+' + String(clinicPhone).replace(/\D/g, '').replace(/^0+/, '').replace(/^(?!91)/, '91');
  // WhatsApp CTA (big-rounds 2026-11-30): wa.me link from the clinic's own
  // number in Settings (whatsapp field, else phone). Just a link — the system
  // sends nothing; the patient opens their own WhatsApp.
  const waDigits = String(siteSettings?.whatsapp || clinicPhone).replace(/\D/g, '').replace(/^0+/, '').replace(/^(?!91)/, '91');
  const waHref = waDigits.length >= 12 ? `https://wa.me/${waDigits}?text=${encodeURIComponent('Hello, I want to book a dental appointment.')}` : null;
  const clinicAddress = siteSettings?.address || '12 MG Road, Bengaluru, Karnataka 560001';
  // No fallback email: a clinic without a set email shows no email link
  // (never another clinic's address). While settings load, keep it empty too.
  const clinicEmail = siteSettings?.email || '';
  const clinicHours = `${siteSettings?.hours || '09:00 - 18:00'}, ${siteSettings?.daysOpen || 'Mon – Sat'}`;
  const visibleNav = nav.filter((n) => {
    if (!siteSettings) return true;
    if (n.to === '/services') return siteSettings.showServices !== false;
    if (n.to === '/team') return siteSettings.showTeam !== false;
    if (n.to === '/reviews') return siteSettings.showTestimonials !== false;
    if (n.to === '/contact') return siteSettings.showContact !== false;
    return true;
  });

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground">Skip to content</a>
      <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur safe-top print:hidden">
        {/* min-h (not fixed h-16): a long clinic name must never clip the
            header on laptop widths. Logo can shrink/truncate; nav moves to
            the hamburger below lg so 6 links + Book Now never squeeze. */}
        <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-2 px-4 py-1.5">
          <Link to="/" className="flex min-h-[44px] min-w-0 items-center gap-2" onClick={closeMenu} aria-label={clinicName}>
            <ClinicLogo settings={siteSettings} />
          </Link>
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
            {visibleNav.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                className={({ isActive }) =>
                  'flex min-h-[44px] items-center rounded-md px-3 text-sm font-medium transition-colors hover:text-primary ' +
                  (isActive ? 'text-primary' : 'text-muted-foreground')
                }
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <Link
              to="/book"
              className="flex min-h-[44px] items-center whitespace-nowrap rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Book Now
            </Link>
            <button
              type="button"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-input hover:bg-muted lg:hidden"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav className="border-t bg-card px-4 py-2 lg:hidden" aria-label="Mobile">
            <ul className="divide-y divide-border/60">
              {visibleNav.map((n) => (
                <li key={n.to}>
                  <NavLink
                    to={n.to}
                    onClick={closeMenu}
                    className={({ isActive }) =>
                      'flex min-h-[44px] items-center py-2 text-sm font-medium ' +
                      (isActive ? 'text-primary' : 'text-foreground')
                    }
                  >
                    {n.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>

      {showBanner && (
        <div className="bg-primary text-primary-foreground">
          <p className="mx-auto flex max-w-6xl items-center justify-center gap-2 px-4 py-2 text-center text-sm font-medium">
            <Megaphone className="h-4 w-4 shrink-0" /> {siteSettings.offersText}
          </p>
        </div>
      )}

      <OfflineBanner />
      <main id="main-content" tabIndex={-1} key={pathname} className="page-enter flex-1 pb-20 outline-none md:pb-0 print:pb-0">
        <Outlet />
      </main>

      {/* Phone sticky bottom bar — thumb zone, above Safari safe-area. Hidden on booking page (it has its own sticky Next). */}
      {!onBookPage && (
        <div className="safe-bar fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur md:hidden print:hidden">
          <div className="mx-auto flex max-w-6xl items-stretch gap-2 px-3 pt-2.5">
            <a
              href={clinicTelHref}
              className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-lg border border-input text-sm font-semibold"
            >
              <Phone className="h-4 w-4 text-primary" /> Call
            </a>
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-lg border border-input text-sm font-semibold"
              >
                <MessageCircle className="h-4 w-4 text-primary" /> WhatsApp
              </a>
            )}
            <Link
              to="/book"
              className="flex min-h-[52px] flex-[1.4] items-center justify-center gap-2 rounded-lg bg-primary text-sm font-semibold text-primary-foreground"
            >
              <CalendarCheck className="h-4 w-4" /> Book Now
            </Link>
          </div>
        </div>
      )}

      {/* Compact footer (UX fix 2026-11-30): one contact block + inline
          link rows instead of three tall 44px-link columns. */}
      <footer className="border-t bg-card safe-bottom pb-24 md:pb-0 print:hidden">
        <div className="mx-auto max-w-6xl px-4 py-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div className="min-w-0">
              <ClinicLogo settings={siteSettings} compact />
              <p className="mt-2 flex items-start gap-1.5 text-sm text-muted-foreground">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0" /> {clinicAddress}
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                {(Array.isArray(siteSettings?.phones) && siteSettings.phones.length ? siteSettings.phones : [clinicPhone]).map((p) => (
                  <a key={p} href={'tel:+' + String(p).replace(/\D/g, '').replace(/^0+/, '').replace(/^(?!91)/, '91')} className="inline-flex items-center gap-1.5 hover:text-primary">
                    <Phone className="h-4 w-4" /> {p}
                  </a>
                ))}
                {waHref && (
                  <a href={waHref} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-primary">
                    <MessageCircle className="h-4 w-4" /> WhatsApp
                  </a>
                )}
                {clinicEmail && (
                  <a href={`mailto:${clinicEmail}`} className="inline-flex items-center gap-1.5 hover:text-primary">
                    <Mail className="h-4 w-4" /> {clinicEmail}
                  </a>
                )}
                <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4" /> {clinicHours}</span>
              </p>
            </div>
            <nav className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground md:justify-end" aria-label="Footer">
              <Link className="hover:text-primary" to="/book">Book Appointment</Link>
              <Link className="hover:text-primary" to="/services">Services</Link>
              <Link className="hover:text-primary" to="/team">Our Team</Link>
              <Link className="hover:text-primary" to="/reviews">Reviews</Link>
              <Link className="hover:text-primary" to="/blog">Articles</Link>
              <Link className="hover:text-primary" to="/contact">Contact</Link>
              <Link className="hover:text-primary" to="/portal">Patient Portal</Link>
            </nav>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border/60 pt-3 text-xs text-muted-foreground">
            <span>© 2026 {clinicName}. All rights reserved.</span>
            <span>Demo website — sample clinic data.</span>
            <span className="flex flex-wrap gap-x-3">
              <Link className="hover:text-primary" to="/privacy">Privacy Notice</Link>
              <Link className="hover:text-primary" to="/terms">Terms of Use</Link>
              <Link className="hover:text-primary" to="/grievance">Privacy &amp; Grievance</Link>
              <Link className="hover:text-primary" to="/data-rights">Data Rights</Link>
              <Link className="hover:text-primary" to="/cookies">Cookies</Link>
              <Link className="hover:text-primary" to="/intake">Intake Form</Link>
              <Link className="hover:text-primary" to="/admin-login">Staff Login</Link>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
