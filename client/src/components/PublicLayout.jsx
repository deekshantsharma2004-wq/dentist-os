import { useState } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { HeartPulse, Phone, Mail, Clock, MapPin, Menu, X, CalendarCheck } from 'lucide-react';

const nav = [
  { to: '/', label: 'Home' },
  { to: '/services', label: 'Services' },
  { to: '/team', label: 'Our Team' },
  { to: '/reviews', label: 'Reviews' },
  { to: '/contact', label: 'Contact' },
  { to: '/intake', label: 'Intake Form' }
];

export default function PublicLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const onBookPage = pathname.startsWith('/book');

  const closeMenu = () => setMenuOpen(false);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur safe-top">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Link to="/" className="flex min-h-[44px] items-center gap-2" onClick={closeMenu}>
            <span className="rounded-full bg-primary/10 p-2">
              <HeartPulse className="h-5 w-5 text-primary" />
            </span>
            <span className="text-base font-bold sm:text-lg">SmileCraft Dental Clinic</span>
          </Link>
          <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
            {nav.map((n) => (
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
              to="/admin-login"
              className="hidden min-h-[44px] items-center rounded-md px-3 text-sm font-medium text-muted-foreground hover:text-primary lg:flex"
              title="Staff sign in"
            >
              Staff Login
            </Link>
            <Link
              to="/portal"
              className="hidden min-h-[44px] items-center rounded-md border border-input px-4 text-sm font-medium hover:bg-muted sm:flex"
            >
              Patient Portal
            </Link>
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
              {nav.map((n) => (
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
              <li>
                <Link to="/portal" onClick={closeMenu} className="flex min-h-[44px] items-center py-2 text-sm font-medium">
                  Patient Portal
                </Link>
              </li>
              <li>
                <Link to="/admin-login" onClick={closeMenu} className="flex min-h-[44px] items-center py-2 text-sm font-medium text-muted-foreground">
                  Staff Login
                </Link>
              </li>
            </ul>
          </nav>
        )}
      </header>

      <main className="flex-1 pb-20 md:pb-0">
        <Outlet />
      </main>

      {/* Phone sticky bottom bar — thumb zone, above Safari safe-area. Hidden on booking page (it has its own sticky Next). */}
      {!onBookPage && (
        <div className="safe-bar fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur md:hidden">
          <div className="mx-auto flex max-w-6xl items-stretch gap-2 px-3 pt-2.5">
            <a
              href="tel:+919876543210"
              className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-lg border border-input text-sm font-semibold"
            >
              <Phone className="h-4 w-4 text-primary" /> Call Clinic
            </a>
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
            <p className="flex items-center gap-2 font-semibold">
              <HeartPulse className="h-5 w-5 text-primary" /> SmileCraft Dental Clinic
            </p>
            <p className="mt-3 flex items-start gap-2 text-sm text-muted-foreground">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0" /> 12 MG Road, Bengaluru, Karnataka 560001
            </p>
            <a href="tel:+919876543210" className="mt-1 flex min-h-[44px] items-center gap-2 text-sm text-muted-foreground">
              <Phone className="h-4 w-4" /> +91 98765 43210
            </a>
            <a href="mailto:contact@smilecraftdental.com" className="flex min-h-[44px] items-center gap-2 text-sm text-muted-foreground">
              <Mail className="h-4 w-4" /> contact@smilecraftdental.com
            </a>
            <p className="mt-1.5 flex items-center gap-2 text-sm text-muted-foreground">
              <Clock className="h-4 w-4" /> 09:00 - 18:00, Mon – Sat
            </p>
          </div>
          <div>
            <p className="font-semibold">Quick Links</p>
            <ul className="mt-1 grid grid-cols-2 text-sm text-muted-foreground md:grid-cols-1">
              <li><Link className="flex min-h-[44px] items-center hover:text-primary" to="/book">Book Appointment</Link></li>
              <li><Link className="flex min-h-[44px] items-center hover:text-primary" to="/services">Services</Link></li>
              <li><Link className="flex min-h-[44px] items-center hover:text-primary" to="/team">Our Team</Link></li>
              <li><Link className="flex min-h-[44px] items-center hover:text-primary" to="/reviews">Reviews</Link></li>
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
              © 2026 SmileCraft Dental Clinic. All rights reserved.
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Demo website — sample clinic data.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
