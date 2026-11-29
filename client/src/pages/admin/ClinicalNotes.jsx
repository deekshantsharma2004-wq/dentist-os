import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { Button, Card, Badge, Input, Textarea, Select, Modal, PageHeader, EmptyState, ErrorState,
  useToast,
  ConfirmModal,
} from '../../components/ui';
import { formatDate, todayISO } from '../../lib/utils';
import AllergyBanner from '../../components/AllergyBanner.jsx';
import { Plus, Pencil, Printer } from 'lucide-react';

const TEMPLATES = {
  '': null,
  Cleaning: { subjective: 'Wants routine cleaning. No pain reported.', objective: 'Calculus present. Gums mildly inflamed.', assessment: 'Generalised gingivitis / calculus deposits.', plan: 'Scaling & polishing done. Oral hygiene instructions given. Review in 6 months.' },
  Filling: { subjective: 'Pain on cold / food lodgement.', objective: 'Caries noted on examination. No swelling.', assessment: 'Dental caries — restoration planned.', plan: 'Restoration done/planned. Post-op instructions given. Review as advised.' },
  RCT: { subjective: 'Spontaneous / lingering pain.', objective: 'Deep caries, tender to percussion.', assessment: 'Irreversible pulpitis — RCT planned.', plan: 'RCT sittings planned. Crown advised after RCT. Post-op sheet given.' },
  Extraction: { subjective: 'Pain / broken tooth.', objective: 'Tooth non-restorable on examination.', assessment: 'Extraction indicated.', plan: 'Extraction done/planned under local anaesthesia. Post-op sheet given. Review as advised.' },
  Implant: { subjective: 'Missing tooth, wants fixed replacement.', objective: 'Edentulous area examined. X-ray/CBCT advised.', assessment: 'Implant planning stage.', plan: 'Records and imaging advised. Estimate + consent before surgery.' }
};

const POST_OP = {
  Extraction: 'After tooth removal:\n• Bite on the gauze for 45 minutes.\n• Do not spit, rinse vigorously or use a straw for 24 hours.\n• Eat soft, cool food today. Avoid hot food and smoking.\n• Take medicines exactly as prescribed.\n• Mild swelling/pain for 2–3 days can be normal.\n• Call the clinic if bleeding does not stop, pain increases after 3 days, or fever develops.',
  RCT: 'After root canal sitting:\n• Mild soreness for 2–3 days can be normal.\n• Avoid chewing hard food on the treated side until the final filling/crown.\n• Take medicines exactly as prescribed.\n• Call the clinic if severe pain, swelling or fever develops.',
  Cleaning: 'After cleaning:\n• Mild sensitivity for a few days can be normal.\n• Brush twice daily with a soft brush. Use floss/interdental brushes as shown.\n• Avoid very hot/cold food for 24 hours if sensitive.\n• Next cleaning is usually due in 6 months.',
  Implant: 'After implant surgery:\n• Bite on gauze as instructed. Do not disturb the surgical area.\n• Soft diet. Avoid smoking and alcohol as advised.\n• Take medicines exactly as prescribed. Use cold pack if advised.\n• Call the clinic if bleeding continues, swelling increases, or fever develops.'
};

export default function ClinicalNotes() {
  const [rows, setRows] = useState([]);
  const [patients, setPatients] = useState([]);
  const [dentists, setDentists] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const { showToast, toastEl } = useToast();
  const [tab, setTab] = useState('notes');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [sheet, setSheet] = useState('Extraction');
  const empty = { patientId: '', dentistId: '', date: todayISO(), template: '', subjective: '', objective: '', assessment: '', plan: '' };
  const [form, setForm] = useState(empty);

  const fetchData = async () => {
    try {
      const [r, p, d] = await Promise.all([api.get('/clinicalNotes'), api.get('/patients'), api.get('/dentists')]);
      setRows(r || []); setPatients(p || []); setDentists(d || []);
    } catch (e) { setLoadError('Clinical notes load nahi hue.'); console.error(e); } finally { setLoading(false); }
  };
  useEffect(() => { fetchData(); }, []);
  const patientOf = (id) => patients.find((x) => String(x.id) === String(id));

  const applyTemplate = (key) => {
    const t = TEMPLATES[key];
    setForm((f) => ({ ...f, template: key, ...(t || {}) }));
  };
  const openAdd = () => { setEditing(null); setForm({ ...empty, patientId: patients[0] ? String(patients[0].id) : '' }); setModalOpen(true); };
  const openEdit = (r) => { setEditing(r); setForm({ ...empty, ...r, patientId: String(r.patientId), dentistId: String(r.dentistId || '') }); setModalOpen(true); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const payload = { ...form, patientId: Number(form.patientId), dentistId: form.dentistId ? Number(form.dentistId) : null, updatedAt: todayISO() };
    try {
      if (editing) await api.put(`/clinicalNotes/${editing.id}`, payload);
      else await api.post('/clinicalNotes', payload);
      setModalOpen(false); fetchData();
    } catch (err) { console.error(err); }
  };

  if (loading) return <div className="p-6 text-muted-foreground">Loading…</div>;

  return (
    <div className="space-y-6">
      <PageHeader title="Clinical Notes (SOAP)" subtitle="Structured visit notes + printable post-op sheets. Notes can be amended (edit) — they are the medicolegal record, so there is no delete button."
        actions={tab === 'notes' ? <Button onClick={openAdd}><Plus className="h-4 w-4" /> New Note</Button> : null} />
      {loadError && <ErrorState message={loadError} onRetry={fetchData} retryLabel="Dobara load karo" />}
      <div className="flex border-b">
        {[['notes', 'SOAP Notes'], ['sheets', 'Post-op Sheets']].map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === k ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'}`}>{label}</button>
        ))}
      </div>

      {tab === 'notes' ? (
        <Card>
          {rows.length === 0 ? <EmptyState title="No clinical notes" subtitle="Add a SOAP note for a visit." /> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground"><tr><th className="px-4 py-3 font-medium">Patient</th><th className="px-4 py-3 font-medium">Date</th><th className="px-4 py-3 font-medium">Assessment</th><th className="px-4 py-3 font-medium">Plan</th><th className="px-4 py-3 font-medium text-right">Actions</th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="px-4 py-3 font-medium">{patientOf(r.patientId)?.name || 'Unknown'}{patientOf(r.patientId)?.allergies && <Badge variant="destructive" className="ml-2">Allergy</Badge>}</td>
                  <td className="px-4 py-3">{formatDate(r.date)}</td>
                  <td className="max-w-xs truncate px-4 py-3">{r.assessment || '—'}</td>
                  <td className="max-w-xs truncate px-4 py-3 text-muted-foreground">{r.plan || '—'}</td>
                  <td className="px-4 py-3 text-right"><Button variant="ghost" size="sm" onClick={() => openEdit(r)}><Pencil className="h-4 w-4" /></Button></td>
                </tr>))}</tbody>
            </table></div>
          )}
        </Card>
      ) : (
        <Card className="space-y-4 p-6">
          <div className="flex flex-wrap items-center gap-3">
            <Select className="w-56" value={sheet} onChange={(e) => setSheet(e.target.value)}>{Object.keys(POST_OP).map((k) => <option key={k} value={k}>{k}</option>)}</Select>
            <Button variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print Sheet</Button>
          </div>
          <pre className="whitespace-pre-wrap rounded bg-muted p-4 font-sans text-sm">{POST_OP[sheet]}</pre>
          <p className="text-xs text-muted-foreground">General education only — not a substitute for the treating dentist’s advice. In an emergency (uncontrolled bleeding, swelling affecting breathing/swallowing, high fever), seek urgent care immediately.</p>
        </Card>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Amend Clinical Note' : 'New SOAP Note'}
        footer={<><Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button><Button onClick={handleSubmit}>{editing ? 'Save Amendment' : 'Save Note'}</Button></>}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div><label className="mb-1 block text-sm font-medium">Patient *</label><Select value={form.patientId} onChange={(e) => setForm({ ...form, patientId: e.target.value })} required>{patients.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.phone})</option>)}</Select></div>
          <AllergyBanner patient={patientOf(form.patientId)} />
          <div className="grid grid-cols-2 gap-4">
            <div><label className="mb-1 block text-sm font-medium">Template</label><Select value={form.template} onChange={(e) => applyTemplate(e.target.value)}><option value="">Blank</option>{Object.keys(TEMPLATES).filter(Boolean).map((k) => <option key={k} value={k}>{k}</option>)}</Select></div>
            <div><label className="mb-1 block text-sm font-medium">Date</label><Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
            <div><label className="mb-1 block text-sm font-medium">Dentist</label><Select value={form.dentistId} onChange={(e) => setForm({ ...form, dentistId: e.target.value })}><option value="">—</option>{dentists.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></div>
          </div>
          {[['subjective', 'S — Subjective (what the patient reports)'], ['objective', 'O — Objective (examination findings)'], ['assessment', 'A — Assessment (diagnosis)'], ['plan', 'P — Plan (treatment + advice)']].map(([k, label]) => (
            <div key={k}><label className="mb-1 block text-sm font-medium">{label}</label><Textarea rows={2} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></div>
          ))}
          <p className="text-xs text-muted-foreground">Templates are starting points only — edit to match the actual visit before saving.</p>
        </form>
      </Modal>
      {toastEl}
    </div>
  );
}
