import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../../lib/api';
import {
  Button, Card, Badge, Input, Textarea, Select, Modal, PageHeader, Avatar,
  EmptyState, LoadingSkeleton, ErrorState, statusVariant, useToast
} from '../../components/ui';
import { formatDate, formatINR, todayISO } from '../../lib/utils';
import { getSession } from '../../lib/auth';
import { fileToDataUrl } from '../../lib/imageUpload';
import AllergyBanner from '../../components/AllergyBanner.jsx';
import { ArrowLeft, Pencil, Plus, Upload, Lock } from 'lucide-react';

// Patient Profile (founder add-on 2026-11-30): one patient, everything in one
// place — details, appointments, plans, tooth chart, prescriptions, invoices,
// lab cases, consents, intake, X-rays, notes. Each section loads on its own:
// a role without access sees a locked note, never a broken page. Editing
// follows the same role rules as the modules (server enforces; UI mirrors).
const APPT_STATUS = ['Scheduled', 'Confirmed', 'In Progress', 'Completed', 'Cancelled', 'No-Show'];
const LAB_STATUS = ['Sent', 'In Production', 'Trial Fit', 'Delivered', 'Remake'];
const PLAN_STATUS = ['Proposed', 'In Progress', 'Completed', 'Cancelled'];
const TIME_SLOTS = ['09:00', '09:45', '10:30', '11:15', '12:00', '14:00', '14:45', '15:30', '16:15', '17:00', '17:45'];

function Section({ title, action, locked, children }) {
  return (
    <Card className="p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {action}
      </div>
      {locked ? (
        <p className="flex items-center gap-2 rounded-md bg-muted p-3 text-sm text-muted-foreground">
          <Lock className="h-4 w-4" /> Is role ko ye section nahi dikhta. Clinic admin se poochho.
        </p>
      ) : children}
    </Card>
  );
}

export default function PatientProfile() {
  const { id } = useParams();
  const role = getSession()?.staff?.role || 'admin';
  const { showToast, toastEl } = useToast();
  const [patient, setPatient] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [dentists, setDentists] = useState([]);
  const [sec, setSec] = useState({}); // key -> {rows, locked}
  const [editOpen, setEditOpen] = useState(false);
  const [form, setForm] = useState({});
  const [apptForm, setApptForm] = useState({ date: todayISO(), time: '09:00', dentistId: '', procedure: '', fee: '' });
  const [invForm, setInvForm] = useState({ items: '', amount: '', status: 'Pending', dentistId: '' });
  const [noteForm, setNoteForm] = useState({ subjective: '', objective: '', assessment: '', plan: '' });
  const [planForm, setPlanForm] = useState({ title: '', cost: '', status: 'Proposed' });
  const [xrayNote, setXrayNote] = useState('');
  const [actionError, setActionError] = useState('');

  const loadSection = useCallback(async (key, path, filterPatient = true) => {
    try {
      const rows = await api.get(path);
      const list = Array.isArray(rows) ? rows : [];
      setSec((s) => ({ ...s, [key]: { rows: filterPatient ? list.filter((r) => String(r.patientId) === String(id)) : list, locked: false } }));
    } catch (err) {
      setSec((s) => ({ ...s, [key]: { rows: [], locked: err.status === 403, error: err.message } }));
    }
  }, [id]);

  const loadAll = useCallback(async () => {
    setLoading(true); setLoadError('');
    try {
      const p = await api.get(`/patients/${id}`);
      setPatient(p);
      setForm({
        name: p.name || '', phone: p.phone || '', email: p.email || '', age: p.age ?? '',
        gender: p.gender || 'Male', status: p.status || 'Active', notes: p.notes || '',
        allergies: p.allergies || '', medicalHistory: p.medicalHistory || ''
      });
    } catch (err) {
      setLoadError(err.message || 'Patient load nahi hua.');
      setLoading(false);
      return;
    }
    api.get('/dentists').then((d) => setDentists(d || [])).catch(() => {});
    await Promise.all([
      loadSection('appointments', '/appointments'),
      loadSection('treatmentPlans', '/treatmentPlans'),
      loadSection('prescriptions', '/prescriptions'),
      loadSection('invoices', '/invoices'),
      loadSection('labCases', '/labCases'),
      loadSection('consents', '/consents'),
      loadSection('estimates', '/estimates'),
      loadSection('intakeSubmissions', '/intakeSubmissions'),
      loadSection('xrayImages', `/xrayImages?patientId=${id}`, false),
      loadSection('clinicalNotes', '/clinicalNotes'),
      loadSection('toothChart', `/tooth-chart?patientId=${id}`, false)
    ]);
    setLoading(false);
  }, [id, loadSection]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const act = async (fn, okMsg, reloadKey, reloadPath, filterPatient = true) => {
    setActionError('');
    try {
      await fn();
      if (okMsg) showToast(okMsg);
      if (reloadKey) await loadSection(reloadKey, reloadPath, filterPatient);
    } catch (err) {
      setActionError(err.message || 'Action nahi hua.');
    }
  };

  const savePatient = async () => {
    await act(async () => {
      const updated = await api.put(`/patients/${id}`, {
        ...form, age: form.age === '' ? null : Number(form.age)
      });
      setPatient(updated);
      setEditOpen(false);
    }, 'Patient updated');
  };

  const addAppointment = () => act(
    () => api.post('/appointments', {
      patientId: Number(id),
      dentistId: apptForm.dentistId ? Number(apptForm.dentistId) : null,
      date: apptForm.date, time: apptForm.time, type: 'checkup',
      procedure: apptForm.procedure || 'Consultation', fee: Number(apptForm.fee || 0), status: 'Scheduled'
    }),
    'Appointment booked', 'appointments', '/appointments'
  );

  const addInvoice = () => act(
    () => api.post('/invoices', {
      patientId: Number(id), items: invForm.items, amount: Number(invForm.amount) || 0,
      date: todayISO(), status: invForm.status,
      ...(invForm.dentistId ? { dentistId: Number(invForm.dentistId) } : {})
    }),
    'Invoice saved', 'invoices', '/invoices'
  );

  const addNote = () => act(
    () => api.post('/clinicalNotes', { patientId: Number(id), date: todayISO(), ...noteForm }),
    'Note saved', 'clinicalNotes', '/clinicalNotes'
  );

  const addPlan = () => act(
    () => api.post('/treatmentPlans', { patientId: Number(id), title: planForm.title, cost: Number(planForm.cost || 0), status: planForm.status }),
    'Plan saved', 'treatmentPlans', '/treatmentPlans'
  );

  const onXrayFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setActionError('');
    try {
      const dataUrl = await fileToDataUrl(file);
      await api.post('/xrayImages', { patientId: Number(id), date: todayISO(), note: xrayNote.trim(), imageData: dataUrl });
      showToast('X-ray saved');
      setXrayNote('');
      await loadSection('xrayImages', `/xrayImages?patientId=${id}`, false);
    } catch (err) {
      setActionError(err.message || 'X-ray save nahi hua.');
    }
  };

  if (loading) return <div className="p-6"><LoadingSkeleton rows={5} /></div>;
  if (loadError || !patient) {
    return (
      <div className="space-y-4">
        <Link to="/admin/patients" className="inline-flex items-center gap-1 text-sm text-primary hover:underline"><ArrowLeft className="h-4 w-4" /> Patients</Link>
        <ErrorState message={loadError || 'Patient nahi mila.'} onRetry={loadAll} retryLabel="Dobara load karo" />
      </div>
    );
  }

  const rows = (k) => sec[k]?.rows || [];
  const locked = (k) => !!sec[k]?.locked;
  const dentistName = (dId) => dentists.find((d) => String(d.id) === String(dId))?.name || '—';
  const paidTotal = rows('invoices').filter((i) => i.status === 'Paid').reduce((s, i) => s + (Number(i.totalAmount ?? i.amount) || 0), 0);
  const pendingTotal = rows('invoices').filter((i) => i.status !== 'Paid').reduce((s, i) => s + (Number(i.totalAmount ?? i.amount) || 0), 0);

  return (
    <div className="space-y-6 pb-12">
      <Link to="/admin/patients" className="inline-flex min-h-[44px] items-center gap-1 text-sm text-primary hover:underline"><ArrowLeft className="h-4 w-4" /> Saare patients</Link>

      <PageHeader
        title={patient.name}
        subtitle={`${patient.phone}${patient.email ? ` · ${patient.email}` : ''} · Last visit: ${formatDate(patient.lastVisit) || '—'}`}
        actions={<Button variant="outline" onClick={() => setEditOpen(true)}><Pencil className="h-4 w-4" /> Edit details</Button>}
      />

      <div className="flex items-center gap-3">
        <Avatar name={patient.name} className="h-14 w-14 text-lg" />
        <Badge variant={statusVariant(patient.status)}>{patient.status}</Badge>
        <span className="text-sm text-muted-foreground">{patient.gender || ''}{patient.age ? ` · Age ${patient.age}` : ''}</span>
      </div>

      <AllergyBanner patient={patient} />
      {patient.notes && <p className="rounded-md bg-muted p-3 text-sm">{patient.notes}</p>}
      {actionError && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{actionError}</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Appointments */}
        <Section title={`Appointments (${rows('appointments').length})`} locked={locked('appointments')}>
          {rows('appointments').length === 0 ? <EmptyState title="Koi appointment nahi" subtitle="Neeche se pehla appointment banao." /> : (
            <ul className="divide-y divide-border/60">
              {rows('appointments').slice().sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`)).map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span>{formatDate(a.date)} {a.time} · {a.procedure} · {dentistName(a.dentistId)} · {formatINR(a.fee)}</span>
                  <Select value={a.status} className="h-8 w-36 text-xs"
                    onChange={(e) => act(() => api.put(`/appointments/${a.id}`, { status: e.target.value }), `Appointment ${e.target.value}`, 'appointments', '/appointments')}>
                    {APPT_STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </Select>
                </li>
              ))}
            </ul>
          )}
          <div className="grid gap-2 border-t pt-3 sm:grid-cols-2">
            <Input type="date" value={apptForm.date} onChange={(e) => setApptForm({ ...apptForm, date: e.target.value })} />
            <Select value={apptForm.time} onChange={(e) => setApptForm({ ...apptForm, time: e.target.value })}>
              {TIME_SLOTS.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
            <Select value={apptForm.dentistId} onChange={(e) => setApptForm({ ...apptForm, dentistId: e.target.value })}>
              <option value="">Koi bhi dentist</option>
              {dentists.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
            <Input placeholder="Procedure" value={apptForm.procedure} onChange={(e) => setApptForm({ ...apptForm, procedure: e.target.value })} />
            <Input type="number" placeholder="Fee ₹" value={apptForm.fee} onChange={(e) => setApptForm({ ...apptForm, fee: e.target.value })} />
            <Button size="sm" onClick={addAppointment}><Plus className="h-4 w-4" /> Appointment add karo</Button>
          </div>
        </Section>

        {/* Invoices */}
        <Section title={`Invoices — Paid ${formatINR(paidTotal)} · Pending ${formatINR(pendingTotal)}`} locked={locked('invoices')}>
          {rows('invoices').length === 0 ? <EmptyState title="Koi invoice nahi" subtitle="Neeche se pehla invoice banao." /> : (
            <ul className="divide-y divide-border/60">
              {rows('invoices').map((inv) => (
                <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span>{inv.number || `INV-${inv.id}`} · {formatDate(inv.date)} · {inv.items} · <b>{formatINR(inv.totalAmount ?? inv.amount)}</b></span>
                  {inv.status === 'Paid' ? <Badge variant="success">Paid</Badge> : (
                    <Select value={inv.status} className="h-8 w-32 text-xs"
                      onChange={(e) => act(() => api.put(`/invoices/${inv.id}`, { status: e.target.value }), `Invoice ${e.target.value}`, 'invoices', '/invoices')}>
                      <option value="Pending">Pending</option><option value="Overdue">Overdue</option><option value="Paid">Paid</option>
                    </Select>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="grid gap-2 border-t pt-3 sm:grid-cols-2">
            <Input placeholder="Items / description" value={invForm.items} onChange={(e) => setInvForm({ ...invForm, items: e.target.value })} />
            <Input type="number" placeholder="Amount ₹" value={invForm.amount} onChange={(e) => setInvForm({ ...invForm, amount: e.target.value })} />
            <Select value={invForm.dentistId} onChange={(e) => setInvForm({ ...invForm, dentistId: e.target.value })}>
              <option value="">Dentist (payout ke liye, optional)</option>
              {dentists.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
            <Button size="sm" onClick={addInvoice}><Plus className="h-4 w-4" /> Invoice add karo</Button>
          </div>
        </Section>

        {/* Treatment plans */}
        <Section title={`Treatment Plans (${rows('treatmentPlans').length})`} locked={locked('treatmentPlans')}
          action={<Link to="/admin/treatment-plans" className="text-xs text-primary hover:underline">Poora module kholo</Link>}>
          {rows('treatmentPlans').length === 0 ? <EmptyState title="Koi plan nahi" /> : (
            <ul className="divide-y divide-border/60">
              {rows('treatmentPlans').map((tp) => (
                <li key={tp.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span>{tp.title} · {formatINR(tp.cost)}{Array.isArray(tp.teeth) && tp.teeth.length ? ` · Teeth ${tp.teeth.join(', ')}` : ''}</span>
                  <Select value={tp.status} className="h-8 w-36 text-xs"
                    onChange={(e) => act(() => api.put(`/treatmentPlans/${tp.id}`, { status: e.target.value }), `Plan ${e.target.value}`, 'treatmentPlans', '/treatmentPlans')}>
                    {PLAN_STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </Select>
                </li>
              ))}
            </ul>
          )}
          <div className="grid gap-2 border-t pt-3 sm:grid-cols-2">
            <Input placeholder="Plan title" value={planForm.title} onChange={(e) => setPlanForm({ ...planForm, title: e.target.value })} />
            <Input type="number" placeholder="Cost ₹" value={planForm.cost} onChange={(e) => setPlanForm({ ...planForm, cost: e.target.value })} />
            <Button size="sm" onClick={addPlan}><Plus className="h-4 w-4" /> Plan add karo</Button>
          </div>
          {rows('estimates').length > 0 && (
            <div className="border-t pt-3">
              <p className="text-xs font-semibold text-muted-foreground">ESTIMATES</p>
              <ul className="divide-y divide-border/60">
                {rows('estimates').map((e) => (
                  <li key={e.id} className="flex items-center justify-between py-2 text-sm">
                    <span>{e.title} · {formatINR(e.amount)}</span><Badge variant={statusVariant(e.status)}>{e.status}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Section>

        {/* Tooth chart summary */}
        <Section title="Tooth Chart" locked={locked('toothChart')}
          action={<Link to="/admin/tooth-chart" className="text-xs text-primary hover:underline">Poora chart kholo</Link>}>
          {rows('toothChart').length === 0 ? <EmptyState title="Chart khali hai" subtitle="Poora chart kholkar daant mark karo." /> : (
            <ul className="divide-y divide-border/60">
              {rows('toothChart').map((t) => (
                <li key={t.tooth} className="flex items-center justify-between py-2 text-sm">
                  <span>Tooth {t.tooth}</span><Badge>{t.state}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Section>

        {/* Prescriptions */}
        <Section title={`Prescriptions (${rows('prescriptions').length})`} locked={locked('prescriptions')}
          action={<Link to="/admin/prescriptions" className="text-xs text-primary hover:underline">Poora module kholo</Link>}>
          {rows('prescriptions').length === 0 ? <EmptyState title="Koi prescription nahi" /> : (
            <ul className="divide-y divide-border/60">
              {rows('prescriptions').map((rx) => (
                <li key={rx.id} className="space-y-1 py-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{formatDate(rx.date)} · {rx.diagnosis || '—'}</span>
                    <span className="flex items-center gap-2">
                      <Badge variant={statusVariant(rx.status)}>{rx.status}</Badge>
                      {String(rx.status).toLowerCase() === 'draft' && role === 'dentist' && (
                        <Button size="sm" onClick={() => act(() => api.put(`/prescriptions/${rx.id}`, { status: 'Approved' }), 'Prescription approved', 'prescriptions', '/prescriptions')}>Approve</Button>
                      )}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{rx.medicines}</p>
                  {rx.approvedBy && <p className="text-xs text-muted-foreground">Approved by {rx.approvedBy} · {formatDate(rx.approvedAt)}</p>}
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">Approve sirf dentist kar sakta hai — system rokta hai.</p>
        </Section>

        {/* Lab cases */}
        <Section title={`Lab Cases (${rows('labCases').length})`} locked={locked('labCases')}
          action={<Link to="/admin/lab-tracker" className="text-xs text-primary hover:underline">Poora module kholo</Link>}>
          {rows('labCases').length === 0 ? <EmptyState title="Koi lab case nahi" /> : (
            <ul className="divide-y divide-border/60">
              {rows('labCases').map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span>{c.workType} · Tooth {c.tooth} · {c.labName} · Expected {formatDate(c.expectedDate) || '—'}</span>
                  <Select value={c.status} className="h-8 w-36 text-xs"
                    onChange={(e) => act(() => api.put(`/labCases/${c.id}`, { status: e.target.value }), `Lab case ${e.target.value}`, 'labCases', '/labCases')}>
                    {LAB_STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </Select>
                </li>
              ))}
            </ul>
          )}
        </Section>

        {/* Consents + Intake */}
        <Section title="Consents & Intake" locked={locked('consents') && locked('intakeSubmissions')}>
          <p className="text-xs font-semibold text-muted-foreground">CONSENTS ({rows('consents').length})</p>
          {rows('consents').length === 0 ? <p className="text-sm text-muted-foreground">Koi consent nahi.</p> : (
            <ul className="divide-y divide-border/60">
              {rows('consents').map((c) => (
                <li key={c.id} className="flex items-center justify-between py-2 text-sm">
                  <span>{c.procedure}{c.tooth ? ` · Tooth ${c.tooth}` : ''} · {c.language}</span>
                  <Badge variant={statusVariant(c.status)}>{c.status}</Badge>
                </li>
              ))}
            </ul>
          )}
          <p className="pt-2 text-xs font-semibold text-muted-foreground">INTAKE FORMS ({rows('intakeSubmissions').length})</p>
          {rows('intakeSubmissions').length === 0 ? <p className="text-sm text-muted-foreground">Koi intake form nahi.</p> : (
            <ul className="divide-y divide-border/60">
              {rows('intakeSubmissions').map((f) => (
                <li key={f.id} className="py-2 text-sm">
                  <span className="font-medium">{f.chiefComplaint || 'Intake form'}</span>
                  <span className="text-muted-foreground"> · {formatDate(f.created_date)} · {f.status || ''}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        {/* X-rays */}
        <Section title={`X-Rays (${rows('xrayImages').length})`} locked={locked('xrayImages')}
          action={<Link to="/admin/xray-vault" className="text-xs text-primary hover:underline">X-Ray Vault kholo</Link>}>
          {rows('xrayImages').length === 0 ? <EmptyState title="Koi X-ray nahi" subtitle="Neeche se upload karo." /> : (
            <div className="grid grid-cols-3 gap-2">
              {rows('xrayImages').map((img) => (
                <a key={img.id} href={/^data:image\/(png|jpe?g|webp);base64,/i.test(img.imageData || '') ? img.imageData : (/^https:\/\//i.test(img.imageUrl || '') ? img.imageUrl : '#')} target="_blank" rel="noreferrer" title={`${formatDate(img.date)}${img.tooth ? ` · Tooth ${img.tooth}` : ''}`}>
                  <img src={img.imageData || img.imageUrl} alt={`X-ray ${formatDate(img.date)}`} className="aspect-square w-full rounded-md border object-cover" loading="lazy" />
                </a>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            <Input className="w-52" placeholder="Note (optional)" value={xrayNote} onChange={(e) => setXrayNote(e.target.value)} />
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md border border-input bg-card px-4 text-sm font-medium hover:bg-muted">
              <Upload className="h-4 w-4" /> X-Ray upload
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onXrayFile} />
            </label>
          </div>
          <p className="text-xs text-muted-foreground">Sirf storage hai — diagnosis dentist karega, system nahi.</p>
        </Section>

        {/* Clinical notes */}
        <Section title={`Clinical Notes (${rows('clinicalNotes').length})`} locked={locked('clinicalNotes')}>
          {rows('clinicalNotes').length === 0 ? <EmptyState title="Koi note nahi" /> : (
            <ul className="divide-y divide-border/60">
              {rows('clinicalNotes').map((n) => (
                <li key={n.id} className="space-y-1 py-2 text-sm">
                  <p className="font-medium">{formatDate(n.date)} · {dentistName(n.dentistId)}</p>
                  {n.subjective && <p className="text-xs text-muted-foreground">S: {n.subjective}</p>}
                  {n.objective && <p className="text-xs text-muted-foreground">O: {n.objective}</p>}
                  {n.assessment && <p className="text-xs text-muted-foreground">A: {n.assessment}</p>}
                  {n.plan && <p className="text-xs text-muted-foreground">P: {n.plan}</p>}
                </li>
              ))}
            </ul>
          )}
          <div className="grid gap-2 border-t pt-3">
            <Input placeholder="Subjective (mareez ne kya kaha)" value={noteForm.subjective} onChange={(e) => setNoteForm({ ...noteForm, subjective: e.target.value })} />
            <Input placeholder="Objective (jaanch me kya mila)" value={noteForm.objective} onChange={(e) => setNoteForm({ ...noteForm, objective: e.target.value })} />
            <Input placeholder="Assessment (dentist ki raay)" value={noteForm.assessment} onChange={(e) => setNoteForm({ ...noteForm, assessment: e.target.value })} />
            <Input placeholder="Plan (aage kya hoga)" value={noteForm.plan} onChange={(e) => setNoteForm({ ...noteForm, plan: e.target.value })} />
            <Button size="sm" onClick={addNote}><Plus className="h-4 w-4" /> Note add karo</Button>
          </div>
        </Section>
      </div>

      {/* Edit patient modal */}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Patient"
        footer={<><Button variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button><Button onClick={savePatient}>Save Changes</Button></>}>
        <div className="space-y-4">
          <div><label className="block text-sm font-medium mb-1">Full Name *</label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className="block text-sm font-medium mb-1">Phone *</label>
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91 98765 43210" /></div>
          <div><label className="block text-sm font-medium mb-1">Email</label>
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-4">
            <div><label className="block text-sm font-medium mb-1">Age</label>
              <Input type="number" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} /></div>
            <div><label className="block text-sm font-medium mb-1">Gender</label>
              <Select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option value="Male">Male</option><option value="Female">Female</option><option value="Other">Other</option>
              </Select></div>
          </div>
          <div><label className="block text-sm font-medium mb-1">Status</label>
            <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="Active">Active</option><option value="Inactive">Inactive</option>
            </Select></div>
          <div><label className="block text-sm font-medium mb-1">Allergies</label>
            <Input value={form.allergies} onChange={(e) => setForm({ ...form, allergies: e.target.value })} placeholder="Leave blank if none known" /></div>
          <div><label className="block text-sm font-medium mb-1">Medical History</label>
            <Input value={form.medicalHistory} onChange={(e) => setForm({ ...form, medicalHistory: e.target.value })} placeholder="Leave blank if none known" /></div>
          <div><label className="block text-sm font-medium mb-1">Notes</label>
            <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
        </div>
      </Modal>
      {toastEl}
    </div>
  );
}
