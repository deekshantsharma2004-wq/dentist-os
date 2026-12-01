import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { formatDate, formatINR, formatServicePrice, hasPrice, todayISO, next7Days } from '../../lib/utils';
import { Button, Card, Avatar, Input, Textarea, Badge, LoadingSkeleton } from '../../components/ui';
import { CheckCircle2, Calendar, Clock, User, UserCheck, Stethoscope, ChevronRight, ChevronLeft } from 'lucide-react';
import { getServicePhoto } from '../../lib/servicePhotos';
import { usePageMeta } from '../../lib/seo';
import { tenantPreset } from '../../lib/tenant';
import { SafeImg, asset } from '../../lib/motion';

const BOOKING_CONSENT_VERSION = '2026-09-06';

// 3-step wizard (merged from 6 for conversion): Treatment → Date & Time → Details & Confirm
const STEPS = [
  { id: 1, name: 'Treatment' },
  { id: 2, name: 'Date & Time' },
  { id: 3, name: 'Details & Confirm' }
];

export default function Book() {
  usePageMeta({ title: 'Book an Appointment', description: 'Book a dental appointment online at SmileCraft Dental Clinic, Bengaluru — see the price first, pick a free slot, confirm in 3 steps.', path: '#/book' });
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [services, setServices] = useState([]);
  const [clinicName, setClinicName] = useState(() => tenantPreset()?.clinicName || 'SmileCraft Dental Clinic');
  const [dentists, setDentists] = useState([]);
  const [slots, setSlots] = useState([]);
  const [slotsError, setSlotsError] = useState(false);
  const [slotsRetry, setSlotsRetry] = useState(0);

  const [selectedServices, setSelectedServices] = useState([]); // [{ name, price, desc }] — multi-select
  const [selectedDentist, setSelectedDentist] = useState(null); // { id, name } or null (No Preference)
  const [dentistChoiceMade, setDentistChoiceMade] = useState(true); // No Preference pre-selected (dentist is optional)
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedTime, setSelectedTime] = useState('');

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);
  const [marketingConsentGiven, setMarketingConsentGiven] = useState(false);

  const [stepError, setStepError] = useState('');
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [bookingConfirmed, setBookingConfirmed] = useState(null); // holds returned appointment data

  // Load Settings & Dentists
  useEffect(() => {
    let isMounted = true;
    Promise.all([
      api.get('/settings').catch(() => null),
      api.get('/dentists').catch(() => [])
    ]).then(([settingsData, dentistsData]) => {
      if (!isMounted) return;
      if (settingsData?.clinicName) setClinicName(settingsData.clinicName);
      if (settingsData?.services) {
        setServices(settingsData.services);
        // Check for ?service= param
        const paramService = searchParams.get('service');
        if (paramService) {
          const matched = settingsData.services.find(
            (s) => s.name.toLowerCase() === paramService.toLowerCase()
          );
          if (matched) setSelectedServices([matched]);
        }
      }
      if (Array.isArray(dentistsData)) {
        setDentists(dentistsData);
      }
    });
    return () => { isMounted = false; };
  }, [searchParams]);

  // Keep the wizard in view when moving between steps
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [step]);

  // Load Time Slots when Date changes (Step 2)
  useEffect(() => {
    if (!selectedDate) {
      setSlots([]);
      return;
    }
    let isMounted = true;
    setLoadingSlots(true);
    setSlotsError(false);
    const query = `/slots?date=${selectedDate}${selectedDentist?.id ? `&dentistId=${selectedDentist.id}` : ''}`;
    api.get(query)
      .then((data) => {
        if (isMounted && Array.isArray(data)) {
          setSlots(data);
        }
      })
      .catch(() => {
        // Network failure must NOT look like a fully-booked day.
        if (isMounted) { setSlots([]); setSlotsError(true); }
      })
      .finally(() => {
        if (isMounted) setLoadingSlots(false);
      });
    return () => { isMounted = false; };
  }, [selectedDate, selectedDentist, slotsRetry]);

  // Handlers for Step Next / Back
  const handleNext = () => {
    setStepError('');

    if (step === 1) {
      if (selectedServices.length === 0) {
        setStepError('Please select at least one service to continue.');
        return;
      }
      // Dentist is optional — No Preference is pre-selected, no separate check needed
      setStep(2);
    } else if (step === 2) {
      if (!selectedDate) {
        setStepError('Please select a date to continue');
        return;
      }
      if (!selectedTime) {
        setStepError('Please select an available time slot.');
        return;
      }
      setStep(3);
    }
  };

  const handleBack = () => {
    setStepError('');
    if (step > 1) {
      setStep(step - 1);
    }
  };

  const handleConfirmBooking = async () => {
    setStepError('');
    if (!name.trim()) {
      setStepError('Please enter your full name.');
      return;
    }
    // +91 normalize (big-rounds 2026-11-30): "+91 98765 43210" bhi chalega —
    // aakhri 10 digit liye jate hain, server bhi wahi karta hai.
    const digits = phone.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setStepError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (!consentGiven) {
      setStepError('Please accept the privacy notice before confirming your booking.');
      return;
    }
    try {
      setSubmitting(true);
      const res = await api.post('/bookings', {
        service: selectedServices.map((x) => x.name).join(' + '),
        dentistId: selectedDentist?.id || null,
        date: selectedDate,
        time: selectedTime,
        name: name.trim(),
        phone: digits,
        email: email.trim() || undefined,
        notes: notes.trim() || undefined,
        consentGiven,
        marketingConsentGiven,
        consentVersion: BOOKING_CONSENT_VERSION
      });
      setBookingConfirmed(res);
    } catch (err) {
      setStepError(err.message || 'Failed to submit booking. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setSelectedServices([]);
    setSelectedDentist(null);
    setDentistChoiceMade(true); // back to No Preference default
    setSelectedDate('');
    setSelectedTime('');
    setName('');
    setPhone('');
    setEmail('');
    setNotes('');
    setConsentGiven(false);
    setMarketingConsentGiven(false);
    setStepError('');
    setBookingConfirmed(null);
  };

  // SUCCESS SCREEN
  if (bookingConfirmed) {
    const dentistDisplayName = selectedDentist?.name || 'No Preference';
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center space-y-6">
        <Card className="p-8 space-y-6 flex flex-col items-center shadow-lg">
          <div className="rounded-full bg-primary/10 p-4 text-primary">
            <CheckCircle2 className="h-16 w-16" />
          </div>

          <div className="space-y-2">
            <h1 className="text-3xl font-bold">Booking Request Received!</h1>
            <p className="text-sm text-muted-foreground">
              The clinic will confirm your appointment on call or WhatsApp. Your slot is requested, not yet confirmed.
            </p>
          </div>

          <div className="w-full rounded-lg bg-muted/40 p-6 text-left space-y-3 text-sm">
            <div className="py-1 border-b border-border/60">
              <span className="text-muted-foreground">Service(s)</span>
              <span className="font-semibold block mt-1 text-right">
                {selectedServices.map((srv, i) => <span key={i} className="block">{srv.name}</span>)}
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-border/60">
              <span className="text-muted-foreground">Payment</span>
              <span className="font-semibold">Pay at clinic</span>
            </div>
            <div className="flex justify-between py-1 border-b border-border/60">
              <span className="text-muted-foreground">Dentist</span>
              <span className="font-semibold">{dentistDisplayName}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-border/60">
              <span className="text-muted-foreground">Date</span>
              <span className="font-semibold">{formatDate(selectedDate)}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-border/60">
              <span className="text-muted-foreground">Time</span>
              <span className="font-semibold">{selectedTime}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-border/60">
              <span className="text-muted-foreground">Patient</span>
              <span className="font-semibold">{name}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-muted-foreground">Phone</span>
              <span className="font-semibold">{phone}</span>
            </div>
          </div>

          <div className="w-full space-y-3">
            <p className="text-sm font-medium">Save time at the clinic — fill your details before you visit:</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button size="lg" className="flex-1" onClick={() => navigate('/intake')}>
                Fill Intake Form
              </Button>
              <Button size="lg" variant="outline" className="flex-1" onClick={() => navigate('/portal')}>
                Patient Portal
              </Button>
            </div>
            <Button size="lg" variant="ghost" className="w-full" onClick={handleReset}>
              Book Another Appointment
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-3 py-4 space-y-4 pb-28 sm:px-4 sm:py-6 sm:space-y-5 md:pb-8">
      <div className="text-center space-y-2">
        <h1 className="text-2xl md:text-3xl font-bold">Book an Appointment</h1>
        <p className="text-sm text-muted-foreground">
          Follow the simple steps below to schedule your visit with {clinicName}.
        </p>
      </div>

      {/* Progress Dots / Steps Header */}
      <div className="flex items-center justify-between px-2 max-w-2xl mx-auto">
        {STEPS.map((s, idx) => {
          const isCompleted = step > s.id;
          const isCurrent = step === s.id;
          return (
            <React.Fragment key={s.id}>
              <div className="flex flex-col items-center space-y-1">
                <div
                  className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                    isCompleted || isCurrent
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {s.id}
                </div>
                <span
                  className={`text-[11px] sm:text-xs font-medium text-center leading-tight ${
                    isCurrent ? 'text-foreground font-semibold' : 'text-muted-foreground'
                  }`}
                >
                  {s.name}
                </span>
              </div>
              {idx < STEPS.length - 1 && (
                <div
                  className={`flex-1 h-1 mx-1 rounded transition-colors ${
                    step > s.id ? 'bg-primary' : 'bg-muted'
                  }`}
                />
              )}
            </React.Fragment>
          );
        })}
      </div>

      {/* Error Notice */}
      {stepError && (
        <div role="alert" className="rounded-md bg-red-50 border border-red-200 p-3 text-sm text-red-700 text-center font-medium">
          {stepError}
        </div>
      )}

      {/* STEP CONTENTS */}
      <Card className="p-4 sm:p-6">
        {/* STEP 1: SERVICE + DENTIST */}
        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold">Step 1: Select Services (you can pick more than one)</h2>
            <p className="text-xs text-muted-foreground">
              Tap to add or remove services — e.g. Cleaning + Filling in a single visit.
            </p>
            {/* Compact rows (UX fix 2026-11-30): small thumb + name/price in
                one row — the old big photo cards forced long scrolling,
                especially with 17 services on personalized demos. */}
            <div className="grid gap-2.5 sm:grid-cols-2">
              {services.map((srv, idx) => {
                const isSelected = selectedServices.some((x) => x.name === srv.name);
                const photo = getServicePhoto(srv.name);
                return (
                  <button
                    key={idx}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedServices((prev) =>
                        prev.some((x) => x.name === srv.name)
                          ? prev.filter((x) => x.name !== srv.name)
                          : [...prev, srv]
                      );
                      setStepError('');
                    }}
                    className={`flex min-h-[64px] w-full items-center gap-3 rounded-lg border p-2 text-left transition-all hover:border-primary/50 ${
                      isSelected ? 'ring-2 ring-primary border-primary bg-primary/5' : 'bg-card'
                    }`}
                  >
                    <span className="relative shrink-0">
                      <SafeImg
                        src={asset(photo.src)}
                        alt={photo.alt}
                        className="h-12 w-16 rounded-md object-cover"
                        width="128" height="96"
                      />
                      <span className="absolute bottom-0.5 left-0.5 rounded-full bg-black/55 px-1 py-px text-[7px] font-bold text-white">DEMO</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold text-sm leading-snug">{srv.name}</span>
                      <span className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                        <span className="font-semibold text-primary">{formatServicePrice(srv.price)}</span>
                        {srv.duration && (
                          <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3 text-primary" /> {srv.duration}</span>
                        )}
                      </span>
                    </span>
                    {isSelected && (
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <CheckCircle2 className="h-4 w-4" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {selectedServices.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
                <span className="font-semibold text-primary">
                  {selectedServices.length} service{selectedServices.length > 1 ? 's' : ''} selected
                </span>
                <span className="font-bold">
                  {selectedServices.some((x) => !hasPrice(x.price))
                    ? 'Price confirmed at consultation'
                    : `Estimated total: ${formatINR(selectedServices.reduce((sum, x) => sum + Number(x.price || 0), 0))}`}
                </span>
              </div>
            )}
          </div>
        )}

        {/* STEP 1 (continued): DENTIST — optional, No Preference pre-selected */}
        {step === 1 && (
          <div className="mt-6 space-y-3 border-t border-border/60 pt-5">
            <h2 className="text-lg font-bold">Choose a Dentist <span className="text-sm font-medium text-muted-foreground">(optional)</span></h2>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {/* No Preference Option */}
              <button
                type="button"
                aria-pressed={dentistChoiceMade && selectedDentist === null}
                onClick={() => {
                  setSelectedDentist(null);
                  setDentistChoiceMade(true);
                  setStepError('');
                }}
                className={`flex min-h-[56px] w-full items-center gap-3 rounded-lg border p-2.5 text-left transition-all hover:border-primary/50 ${
                  dentistChoiceMade && selectedDentist === null
                    ? 'ring-2 ring-primary border-primary bg-primary/5'
                    : 'bg-card'
                }`}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <UserCheck className="h-5 w-5" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-bold text-sm">No Preference</span>
                  <span className="block text-xs text-muted-foreground">Any available doctor for your slot</span>
                </span>
              </button>

              {/* Dentist Cards */}
              {dentists.map((d) => {
                const isSelected = selectedDentist?.id === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedDentist(d);
                      setDentistChoiceMade(true);
                      setStepError('');
                    }}
                    className={`flex min-h-[56px] w-full items-center gap-3 rounded-lg border p-2.5 text-left transition-all hover:border-primary/50 ${
                      isSelected ? 'ring-2 ring-primary border-primary bg-primary/5' : 'bg-card'
                    }`}
                  >
                    <Avatar name={d.name} className="h-10 w-10 shrink-0 text-sm" />
                    <span className="min-w-0">
                      <span className="block truncate font-bold text-sm">{d.name}</span>
                      <span className="block truncate text-xs text-primary font-medium">{d.specialty}{d.days ? ` · ${d.days}` : ''}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 2: DATE + TIME */}
        {step === 2 && (
          <div className="space-y-4 max-w-md mx-auto py-2">
            <h2 className="text-lg font-bold text-center">Step 2: Pick a Date &amp; Time</h2>
            <div className="space-y-2">
              <label className="text-sm font-medium">Quick Pick</label>
              <div className="grid grid-cols-4 gap-2">
                {next7Days().map((d) => {
                  const isSelected = selectedDate === d.iso;
                  return (
                    <button
                      key={d.iso}
                      type="button"
                      onClick={() => {
                        setSelectedDate(d.iso);
                        setSelectedTime('');
                        setStepError('');
                      }}
                      className={`min-h-[52px] rounded-lg border px-2 py-2 text-center transition-all hover:border-primary/50 ${
                        isSelected ? 'ring-2 ring-primary border-primary bg-primary/5' : 'bg-card'
                      }`}
                    >
                      <span className="block text-[11px] font-medium text-muted-foreground">
                        {d.dayName}
                      </span>
                      <span className="block text-sm font-bold">{d.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="or-pick-from-the-calendar">Or pick from the calendar</label>
              <Input
                type="date"
                min={todayISO()}
                value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value);
                  setSelectedTime('');
                  setStepError('');
                }}
               id="or-pick-from-the-calendar"/>
            </div>
            {selectedDate && (
              <p className="text-center text-sm font-semibold text-primary">
                Selected: {formatDate(selectedDate)}
              </p>
            )}
          </div>
        )}

        {/* STEP 2 (continued): TIME SLOTS — load automatically when a date is picked above */}
        {step === 2 && (
          <div className="mt-8 space-y-4 border-t border-border/60 pt-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Available Time Slots</h2>
              {selectedDate && <span className="text-xs text-muted-foreground">{formatDate(selectedDate)}</span>}
            </div>

            {!selectedDate ? (
              <div className="text-center py-8 text-sm text-muted-foreground">
                Pick a date above to see available time slots.
              </div>
            ) : loadingSlots ? (
              <LoadingSkeleton rows={2} />
            ) : slots.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground">
                {slotsError ? (
                  <>Slots could not be loaded. Please check your connection and <button type="button" className="underline font-semibold" onClick={() => setSlotsRetry((n) => n + 1)}>tap to retry</button>.</>
                ) : (
                  <>No slots available for this date. Please choose another date above.</>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {slots.map((s, idx) => {
                  const isSelected = selectedTime === s.time;
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={!s.available}
                      onClick={() => {
                        setSelectedTime(s.time);
                        setStepError('');
                      }}
                      className={`min-h-[48px] py-2 px-3 rounded-md border text-sm font-medium transition-all ${
                        !s.available
                          ? 'opacity-50 border-muted bg-muted/30 cursor-not-allowed text-muted-foreground line-through'
                          : isSelected
                          ? 'ring-2 ring-primary border-primary bg-primary text-primary-foreground font-bold'
                          : 'hover:border-primary/60 bg-card text-foreground'
                      }`}
                    >
                      {s.time}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* STEP 3: DETAILS + CONFIRM */}
        {step === 3 && (
          <div className="space-y-4 max-w-md mx-auto">
            <h2 className="text-lg font-bold text-center">Step 3: Your Details</h2>

            <div className="space-y-1">
              <label className="text-sm font-medium" htmlFor="full-name">Full Name *</label>
              <Input
                type="text"
                placeholder="Enter your name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setStepError('');
                }}
                required
               id="full-name" autoComplete="name"/>
            </div>

            <div className="space-y-1">
              <label className="text-sm font-medium" htmlFor="phone-number-10-digits">Phone Number (10 digits) *</label>
              <Input
                type="tel"
                placeholder="9876543210"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setStepError('');
                }}
                required
               id="phone-number-10-digits" autoComplete="tel"/>
            </div>

            <div className="space-y-1">
              <label className="text-sm font-medium" htmlFor="email-address-optional">Email Address (Optional)</label>
              <Input
                type="email"
                placeholder="patient@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
               id="email-address-optional" autoComplete="email"/>
            </div>

            <div className="space-y-1">
              <label className="text-sm font-medium" htmlFor="notes-symptoms-optional">Notes / Symptoms (Optional)</label>
              <Textarea
                placeholder="Any current symptoms or special requests..."
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
               id="notes-symptoms-optional"/>
            </div>
          </div>
        )}

        {/* STEP 3 (continued): REVIEW + CONSENT */}
        {step === 3 && (
          <div className="mt-8 space-y-6 max-w-lg mx-auto border-t border-border/60 pt-6">
            <h2 className="text-lg font-bold text-center">Review &amp; Confirm</h2>

            <div className="rounded-lg border bg-muted/20 p-5 space-y-3 text-sm">
              <div className="py-1 border-b border-border/60">
                <span className="text-muted-foreground">Services</span>
                <div className="mt-1 space-y-1 text-right">
                  {selectedServices.map((srv, i) => (
                    <p key={i} className="font-semibold">{srv.name} ({formatServicePrice(srv.price)})</p>
                  ))}
                  <p className="font-bold text-primary">
                    {selectedServices.some((x) => !hasPrice(x.price))
                      ? 'Total: confirmed at consultation'
                      : `Total: ${formatINR(selectedServices.reduce((sum, x) => sum + Number(x.price || 0), 0))}`}
                  </p>
                </div>
              </div>
              <div className="flex justify-between py-1 border-b border-border/60">
                <span className="text-muted-foreground">Payment</span>
                <span className="font-semibold">Pay at the clinic — nothing to pay online now</span>
              </div>
              <div className="flex justify-between py-1 border-b border-border/60">
                <span className="text-muted-foreground">Dentist</span>
                <span className="font-semibold">{selectedDentist?.name || 'No Preference'}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-border/60">
                <span className="text-muted-foreground">Date</span>
                <span className="font-semibold">{formatDate(selectedDate)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-border/60">
                <span className="text-muted-foreground">Time Slot</span>
                <span className="font-semibold">{selectedTime}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-border/60">
                <span className="text-muted-foreground">Patient Name</span>
                <span className="font-semibold">{name}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-border/60">
                <span className="text-muted-foreground">Phone</span>
                <span className="font-semibold">{phone}</span>
              </div>
              {email && (
                <div className="flex justify-between py-1 border-b border-border/60">
                  <span className="text-muted-foreground">Email</span>
                  <span className="font-semibold">{email}</span>
                </div>
              )}
              {notes && (
                <div className="py-1">
                  <span className="text-muted-foreground block text-xs">Notes:</span>
                  <span className="font-medium text-xs">{notes}</span>
                </div>
              )}
            </div>
            <label className="flex items-start gap-3 rounded-lg border bg-muted/20 p-4 text-left text-sm cursor-pointer" htmlFor="i-agree-to-collecting-and-using-my-detai">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-primary"
                checked={consentGiven}
                onChange={(e) => { setConsentGiven(e.target.checked); setStepError(''); }}
              />
              <span>
                I agree to {clinicName} collecting and using my details
                to schedule this appointment and send service-related updates. I
                have read the <Link to="/privacy" className="font-medium underline">privacy notice</Link>.
              </span>
            </label>
            <label className="flex items-start gap-3 rounded-lg border p-4 text-left text-sm cursor-pointer">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-primary"
                checked={marketingConsentGiven}
                onChange={(e) => setMarketingConsentGiven(e.target.checked)}
               id="i-agree-to-collecting-and-using-my-detai" autoComplete="name"/>
              <span className="text-muted-foreground">
                I would like to receive optional appointment reminders, offers and
                checkup nudges on WhatsApp. This is optional and can be withdrawn later.
              </span>
            </label>
          </div>
        )}

        {/* Wizard Navigation — sticky bottom on phone (thumb + safe-area), inline on desktop */}
        <div className="safe-bar fixed inset-x-0 bottom-0 z-40 mt-8 flex items-center justify-between gap-3 border-t border-border/60 bg-card/95 px-4 pt-3 backdrop-blur md:static md:border-t md:bg-transparent md:px-0 md:pt-4 md:backdrop-blur-0 md:pb-0">
          {step > 1 ? (
            <Button variant="outline" onClick={handleBack} disabled={submitting}>
              <ChevronLeft className="h-4 w-4" /> Back
            </Button>
          ) : (
            <div />
          )}

          {step < 3 ? (
            <Button onClick={handleNext}>
              Next <ChevronRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button onClick={handleConfirmBooking} disabled={submitting}>
              {submitting ? 'Confirming...' : 'Confirm Booking'}
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
