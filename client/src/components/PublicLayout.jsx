import { useState, useEffect } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { HeartPulse, Phone, Mail, Clock, MapPin, Menu, X, CalendarCheck, Megaphone, MessageCircle } from 'lucide-react';
import { api } from '../lib/api';
import { setSiteName, setClinicSchema } from '../lib/seo';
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
  const [siteSettings, setSiteSettings] = useState(null);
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
          // family. Other tenants without brandTheme keep the default tokens.
          const root = document.documentElement;
          if (data.brandTheme) {
            for (const [k, v] of Object.entries(data.brandTheme)) root.style.setProperty(`--${k}`, v);
          }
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
      <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur safe-top">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Link to="/" className="flex min-h-[44px] items-center gap-2" onClick={closeMenu} aria-label={clinicName}>
            <ClinicLogo settings={siteSettings} />
          </Link>
          <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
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
          <div className="flex items-center gap-1 sm:gap-2">
            <Link
              to="/book"
              className="flex min-h-[44px] items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Book Now
            </Link>
            <button
              type="button"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-input hover:bg-muted md:hidden"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav className="border-t bg-card px-4 py-2 md:hidden" aria-label="Mobile">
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
      <main key={pathname} className="page-enter flex-1 pb-20 md:pb-0">
        <Outlet />
      </main>

      {/* Phone sticky bottom bar — thumb zone, above Safari safe-area. Hidden on booking page (it has its own sticky Next). */}
      {!onBookPage && (
        <div className="safe-bar fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur md:hidden">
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

      <footer className="border-t bg-card safe-bottom pb-24 md:pb-0">
        <div className="mx-auto grid max-w-6xl gap-5 px-4 py-6 md:gap-6 md:py-8 md:grid-cols-3">
          <div>
            <ClinicLogo settings={siteSettings} compact />
            <p className="mt-3 flex items-start gap-2 text-sm text-muted-foreground">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0" /> {clinicAddress}
            </p>
            {(Array.isArray(siteSettings?.phones) && siteSettings.phones.length ? siteSettings.phones : [clinicPhone]).map((p) => (
              <a key={p} href={'tel:+' + String(p).replace(/\D/g, '').replace(/^0+/, '').replace(/^(?!91)/, '91')} className="mt-1 flex min-h-[44px] items-center gap-2 text-sm text-muted-foreground">
                <Phone className="h-4 w-4" /> {p}
              </a>
            ))}
            {waHref && (
              <a href={waHref} target="_blank" rel="noreferrer" className="flex min-h-[44px] items-center gap-2 text-sm text-muted-foreground">
                <MessageCircle className="h-4 w-4" /> Chat on WhatsApp
              </a>
            )}
            {clinicEmail && (
              <a href={`mailto:${clinicEmail}`} className="flex min-h-[44px] items-center gap-2 text-sm text-muted-foreground">
                <Mail className="h-4 w-4" /> {clinicEmail}
              </a>
            )}
            <p className="mt-1.5 flex items-center gap-2 text-sm text-muted-foreground">
              <Clock className="h-4 w-4" /> {clinicHours}
            </p>
          </div>
          <div>
            <p className="font-semibold">Quick Links</p>
            <ul className="mt-1 grid grid-cols-2 text-sm text-muted-foreground md:grid-cols-1">
              <li><Link className="flex min-h-[44px] items-center hover:text-primary" to="/book">Book Appointment</Link></li>
              <li><Link className="flex min-h-[44px] items-center hover:text-primary" to="/services">Services</Link></li>
              <li><Link className="flex min-h-[44px] items-center hover:text-primary" to="/team">Our Team</Link></li>
              <li><Link className="flex min-h-[44px] items-center hover:text-primary" to="/reviews">Reviews</Link></li>
              <li><Link className="flex min-h-[44px] items-center hover:text-primary" to="/blog">Articles</Link></li>
              <li><Link className="flex min-h-[44px] items-center hover:text-primary" to="/contact">Contact</Link></li>
              <li><Link className="flex min-h-[44px] items-center hover:text-primary" to="/portal">Patient Portal</Link></li>
            </ul>
          </div>
          <div>
            <p className="font-semibold">Legal</p>
            <ul className="mt-1 grid grid-cols-2 text-sm text-muted-foreground md:grid-cols-1">
              <li><Link className="flex min-h-[44px] items-center hover:text-primary" to="/privacy">Privacy Notice</Link></li>
              <li><Link className="flex min-h-[44px] items-center hover:text-primary" to="/terms">Terms of Use</Link></li>
              <li><Link className="flex min-h-[44px] items-center hover:text-primary" to="/grievance">Privacy &amp; Grievance</Link></li>
              <li><Link className="flex min-h-[44px] items-center hover:text-primary" to="/data-rights">Data Rights</Link></li>
              <li><Link className="flex min-h-[44px] items-center hover:text-primary" to="/cookies">Cookies</Link></li>
            </ul>
            <p className="mt-4 text-xs text-muted-foreground">
              © 2026 {clinicName}. All rights reserved.
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Demo website — sample clinic data.</p>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <Link className="hover:text-primary" to="/intake">Intake Form</Link>
              <Link className="hover:text-primary" to="/admin-login">Staff Login</Link>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
