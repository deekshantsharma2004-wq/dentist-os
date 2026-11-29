import { HeartPulse } from 'lucide-react';

/**
 * Clinic logo (Anupama branded round, 2026-11-30).
 * Her real logo = red tooth outline with a woman's face in profile inside.
 * This is an original clean SVG redraw (tooth outline + profile curve),
 * NOT a copy of her image file. Colour comes from the tenant --primary
 * token (red for Anupama), so other tenants keep their own colour.
 * Falls back to the generic HeartPulse mark when settings carry no logo.
 */
export function ToothProfileIcon({ className = 'h-9 w-9' }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label="Clinic logo — tooth with face profile">
      {/* tooth outline */}
      <path
        d="M32 8c-3.4 0-5.1 1.4-8 1.4C15.6 9.4 10 15 10 23.2c0 5.8 2.5 9.6 3.9 14.9 1 3.9 1.7 11.5 5.3 11.5 3.9 0 3.4-7.4 5.3-12 .9-2.3 2.5-3.6 6.2-3.6s5.3 1.3 6.2 3.6c1.9 4.6 1.4 12 5.3 12 3.6 0 4.3-7.6 5.3-11.5 1.4-5.3 3.9-9.1 3.9-14.9C54 15 48.4 9.4 40 9.4 37.1 9.4 35.4 8 32 8z"
        fill="none" stroke="hsl(var(--primary))" strokeWidth="3.2" strokeLinejoin="round"
      />
      {/* woman face in profile: forehead-nose-lips-chin curve + flowing hair */}
      <path
        d="M36 18c-4.5 1.2-7 4.6-6.8 8.6.1 1.6.7 2.4 1.4 3.4-.9.7-1 1.6-.4 2.2.5.5 1.3.6 1.9 1.1-.5.8-.4 1.7.4 2.1.8.5 1.6.3 2.2.9.7.7 1 1.8 1.9 2.2"
        fill="none" stroke="hsl(var(--primary))" strokeWidth="2.4" strokeLinecap="round"
      />
      <path
        d="M38.5 16.5c3.2 2.4 4.6 6 4.2 10.2-.3 3.4-1.6 6-1.2 9.4.2 2.2 1.2 4 2.8 5.4"
        fill="none" stroke="hsl(var(--primary))" strokeWidth="2.4" strokeLinecap="round"
      />
      {/* closed eye */}
      <path d="M30.5 26.5c1.2.8 2.6.8 3.8 0" fill="none" stroke="hsl(var(--primary))" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export default function ClinicLogo({ settings, compact = false }) {
  const name = settings?.clinicName || 'SmileCraft Dental Clinic';
  if (settings?.logoIcon === 'tooth-profile') {
    return (
      <span className="flex min-w-0 items-center gap-2.5">
        <ToothProfileIcon className={compact ? 'h-8 w-8 shrink-0' : 'h-10 w-10 shrink-0'} />
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-base font-bold text-primary sm:text-lg">{settings.logoText1 || name}</span>
          {settings.logoText2 && (
            <span className="truncate text-[11px] font-medium tracking-wide text-muted-foreground">{settings.logoText2}</span>
          )}
        </span>
      </span>
    );
  }
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="shrink-0 rounded-full bg-primary/10 p-2">
        <HeartPulse className="h-5 w-5 text-primary" />
      </span>
      <span className="truncate text-base font-bold sm:text-lg">{name}</span>
    </span>
  );
}
