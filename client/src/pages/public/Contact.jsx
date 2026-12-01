import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { Card, Button, Input, Textarea } from '../../components/ui';
import { usePageMeta } from '../../lib/seo';
import { MapPin, Phone, Mail, Clock } from 'lucide-react';

export default function Contact() {
  usePageMeta({ title: 'Contact & Directions', description: 'Contact the clinic — call, WhatsApp or send a message. Address, phone numbers and working hours are on this page.', path: '#/contact' });
  const [settings, setSettings] = useState(null);
  const [form, setForm] = useState({ name: '', phone: '', message: '' });
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    let isMounted = true;
    api.get('/settings')
      .then((data) => {
        if (isMounted && data) setSettings(data);
      })
      .catch(() => {});
    return () => { isMounted = false; };
  }, []);

  // Owner can hide contact details in Admin → Website Mgr
  const showContact = settings?.showContact !== false;
  const address = settings?.address || '';
  const phone = settings?.phone || '';
  const phones = Array.isArray(settings?.phones) && settings.phones.length ? settings.phones : [phone];
  // WhatsApp link: digits only (wa.me breaks with + or hyphens — audit fix).
  const waDigits = String(settings?.whatsapp || phone).replace(/\D/g, '').replace(/^0+/, '').replace(/^(?!91)/, '91');
  const waHref = waDigits.length >= 12 ? `https://wa.me/${waDigits}?text=${encodeURIComponent('Hello, I want to book a dental appointment.')}` : null;
  const email = settings?.email || '';
  const hours = settings?.hours || '09:00 - 18:00';
  const daysOpen = settings?.daysOpen || 'Mon – Sat';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!form.name.trim()) {
      setFormError('Please enter your name.');
      return;
    }
    const digits = form.phone.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setFormError('Please enter a valid 10-digit mobile number.');
      return;
    }
    try {
      setSubmitting(true);
      // Creates a real Lead CRM entry at the clinic — the enquiry is recorded,
      // not just shown a thank-you message.
      await api.post('/contact', {
        name: form.name.trim(),
        phone: digits,
        message: form.message.trim()
      });
      setSubmitted(true);
      setForm({ name: '', phone: '', message: '' });
    } catch (err) {
      setFormError(err.message || 'Could not send your message. Please call the clinic instead.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-5 space-y-5">
      <div className="space-y-2">
        <h1 className="text-2xl md:text-3xl font-bold">Contact Us</h1>
        <p className="text-sm text-muted-foreground">
          Have questions or need assistance? Reach out to us or visit our clinic.
        </p>
      </div>

      {!showContact ? (
        <div className="text-center py-12 text-sm text-muted-foreground">
          Contact details are being updated. Please use Book Now to reach the clinic.
        </div>
      ) : (
      <div className="grid gap-6 md:grid-cols-2">
        {/* Left Card: Contact Information */}
        <Card className="p-6 space-y-6">
          <h2 className="text-xl font-bold">Clinic Details</h2>
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="rounded-full bg-primary/10 p-2 text-primary shrink-0 mt-0.5">
                <MapPin className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Address</p>
                <p className="text-sm font-semibold">{address}</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="rounded-full bg-primary/10 p-2 text-primary shrink-0 mt-0.5">
                <Phone className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Phone</p>
                {phones.map((p) => (
                  <a key={p} href={'tel:+' + String(p).replace(/\D/g, '').replace(/^0+/, '').replace(/^(?!91)/, '91')} className="block text-sm font-semibold hover:text-primary">{p}</a>
                ))}
                {waHref && (
                  <a href={waHref} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-primary">
                    Chat on WhatsApp
                  </a>
                )}
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="rounded-full bg-primary/10 p-2 text-primary shrink-0 mt-0.5">
                <Mail className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Email</p>
                {email ? <a href={`mailto:${email}`} className="text-sm font-semibold hover:text-primary">{email}</a> : <p className="text-sm font-semibold">—</p>}
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="rounded-full bg-primary/10 p-2 text-primary shrink-0 mt-0.5">
                <Clock className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Working Hours</p>
                <p className="text-sm font-semibold">{hours} ({daysOpen})</p>
              </div>
            </div>
          </div>
        </Card>

        {/* Right Card: Simple Contact Form */}
        <Card className="p-6 space-y-4">
          <h2 className="text-xl font-bold">Send Us a Message</h2>

          {submitted ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-6 text-center text-emerald-800 space-y-2">
              <p className="font-semibold text-base">Message received. The clinic will contact you during working hours.</p>
              <Button
                size="sm"
                variant="outline"
                className="mt-2 border-emerald-300 text-emerald-800 hover:bg-emerald-100"
                onClick={() => setSubmitted(false)}
              >
                Send Another Message
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className="text-sm font-medium" htmlFor="name">Name *</label>
                <Input
                  type="text"
                  placeholder="Your full name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                 id="name" autoComplete="name"/>
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium" htmlFor="phone-number">Phone Number *</label>
                <Input
                  type="tel"
                  placeholder="10-digit mobile number"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  required
                 id="phone-number" autoComplete="tel"/>
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium" htmlFor="message-optional">Message (Optional)</label>
                <Textarea
                  placeholder="How can we help you?"
                  rows={4}
                  value={form.message}
                  onChange={(e) => setForm({ ...form, message: e.target.value })}
                 id="message-optional"/>
              </div>

              {formError && (
                <p className="rounded-md bg-red-50 border border-red-200 p-3 text-sm text-red-600 font-medium">{formError}</p>
              )}

              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? 'Sending...' : 'Submit'}
              </Button>
            </form>
          )}
        </Card>
      </div>
      )}
    </div>
  );
}
