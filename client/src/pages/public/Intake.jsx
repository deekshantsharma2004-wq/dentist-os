import React, { useState } from 'react';
import { usePageMeta } from '../../lib/seo';
import { api } from '../../lib/api';
import { Button, Card, Input, Select, Textarea } from '../../components/ui';

export default function Intake() {
  usePageMeta({ title: 'Patient Intake Form', description: 'Fill your details before your visit so the clinic is ready for you.', path: '#/intake' });
  const [form, setForm] = useState({
    name: '', phone: '', email: '', age: '', gender: '',
    chiefComplaint: '', allergies: '', medicalHistory: '', consentGiven: false
  });
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const digits = form.phone.replace(/[^0-9]/g, '').slice(-10);
    if (!/^[6-9][0-9]{9}$/.test(digits)) { setError('Please enter a valid 10-digit Indian mobile number.'); return; }
    if (!form.consentGiven) { setError('Please accept the privacy notice to continue.'); return; }
    setSaving(true);
    try {
      await api.post('/intake', { ...form, phone: digits });
      setDone(true);
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (done) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <Card className="p-8 text-center">
          <h1 className="text-2xl font-bold">Thank you!</h1>
          <p className="mt-3 text-muted-foreground">Clinic ko aapki details mil gayi hain. Visit par ye form dobara nahi bharna padega.</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <h1 className="text-3xl font-bold">Patient Intake Form</h1>
      <p className="mt-2 text-muted-foreground">Visit se pehle ye chhota form bhar dein — clinic par time bachega.</p>
      <Card className="mt-6 p-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <div role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
          <div>
            <label className="block text-sm font-medium mb-1" htmlFor="full-name">Full name *</label>
            <Input value={form.name} onChange={(e) => set('name', e.target.value)} required  id="full-name" autoComplete="name"/>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1" htmlFor="mobile-number-10-digit">Mobile number (10-digit) *</label>
            <Input value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="9876543210" required  id="mobile-number-10-digit" autoComplete="tel"/>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1" htmlFor="age">Age</label>
              <Input type="number" value={form.age} onChange={(e) => set('age', e.target.value)}  id="age"/>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1" htmlFor="gender">Gender</label>
              <Select value={form.gender} onChange={(e) => set('gender', e.target.value)} id="gender">
                <option value="">Select</option>
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </Select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1" htmlFor="email">Email</label>
            <Input type="email" value={form.email} onChange={(e) => set('email', e.target.value)}  id="email" autoComplete="email"/>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1" htmlFor="aapki-problem-kya-hai">Aapki problem kya hai?</label>
            <Textarea value={form.chiefComplaint} onChange={(e) => set('chiefComplaint', e.target.value)} placeholder="e.g. Right side ke daant me dard, 3 din se" rows={3}  id="aapki-problem-kya-hai"/>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1" htmlFor="kisi-dawa-se-allergy-hai">Kisi dawa se allergy hai?</label>
            <Input value={form.allergies} onChange={(e) => set('allergies', e.target.value)} placeholder="e.g. Penicillin — nahi hai to khaali chhodein"  id="kisi-dawa-se-allergy-hai"/>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1" htmlFor="medical-history-sugar-bp-heart-koi-dawa-">Medical history (sugar, BP, heart, koi dawa chal rahi ho)</label>
            <Textarea value={form.medicalHistory} onChange={(e) => set('medicalHistory', e.target.value)} rows={3}  id="medical-history-sugar-bp-heart-koi-dawa-"/>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={form.consentGiven} onChange={(e) => set('consentGiven', e.target.checked)} className="mt-1" />
            <span>Main privacy notice se sehmat hoon. Meri details sirf mere ilaaj ke liye clinic ke paas rahengi.</span>
          </label>
          <Button type="submit" disabled={saving} className="w-full min-h-[44px]">{saving ? 'Bhej rahe hain…' : 'Submit'}</Button>
        </form>
      </Card>
    </div>
  );
}
