import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { Button, Card, Badge, Input, Textarea, Select, Modal, PageHeader, EmptyState, statusVariant, ErrorState,
  useToast,
  ConfirmModal,
} from '../../components/ui';
import { formatDate, todayISO } from '../../lib/utils';
import AllergyBanner from '../../components/AllergyBanner.jsx';
import { Plus, Pencil, Trash2, AlertTriangle } from 'lucide-react';

const STATUSES = ['Sent', 'In Production', 'Trial Fit', 'Delivered', 'Remake'];

export default function LabTracker() {
  const [cases, setCases] = useState([]);
  const [patients, setPatients] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const { showToast, toastEl } = useToast();
  const [confirmDel, setConfirmDel] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const empty = { patientId: '', tooth: '', workType: 'Crown', material: '', shade: '', labName: '', sentDate: todayISO(), expectedDate: '', trialDate: '', status: 'Sent', notes: '' };
  const [form, setForm] = useState(empty);

  const fetchData = async () => {
    try {
      const [c, p, a] = await Promise.all([api.get('/labCases'), api.get('/patients'), api.get('/appointments')]);
      setCases(c || []); setPatients(p || []); setAppointments(a || []);
    } catch (e) { setLoadError('Lab cases load nahi hue.'); console.error(e); } finally { setLoading(false); }
  };
  useEffect(() => { fetchData(); }, []);

  const patientOf = (id) => patients.find((x) => String(x.id) === String(id));
  const nextAppt = (pid) => appointments
    .filter((a) => String(a.patientId) === String(pid) && a.date >= todayISO() && !['cancelled', 'no-show'].includes(String(a.status || '').toLowerCase()))
    .sort((x, y) => String(x.date).localeCompare(String(y.date)))[0];

  const alertFor = (c) => {
    if (c.status === 'Delivered') return null;
    const today = todayISO();
    if (c.expectedDate && c.expectedDate < today) return 'Overdue — expected date passed, work not delivered.';
    const appt = nextAppt(c.patientId);
    if (appt && c.expectedDate && appt.date < c.expectedDate) return `Next sitting ${formatDate(appt.date)} is BEFORE expected delivery ${formatDate(c.expectedDate)}.`;
    return null;
  };

  const openAdd = () => { setEditing(null); setForm({ ...empty, patientId: patients[0] ? String(patients[0].id) : '' }); setModalOpen(true); };
  const openEdit = (c) => { setEditing(c); setForm({ ...empty, ...c, patientId: String(c.patientId), tooth: c.tooth ?? '' }); setModalOpen(true); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const payload = { ...form, patientId: Number(form.patientId), tooth: form.tooth ? Number(form.tooth) : null };
    try {
      if (editing) await api.put(`/labCases/${editing.id}`, payload);
      else await api.post('/labCases', payload);
      setModalOpen(false); fetchData();
    } catch (err) { console.error(err); }
  };

  const handleDelete = (item) => setConfirmDel(item);

  const doDelete = async () => {
    if (!confirmDel) return;
    try {
      await api.del(`/labCases/${confirmDel.id}`);
      showToast('Lab case deleted');
      setConfirmDel(null);
      fetchData();
    } catch (err) {
      setLoadError(err.message || 'Delete nahi hua.');
      setConfirmDel(null);
    }
  };
  const changeStatus = async (id, status) => { await api.put(`/labCases/${id}`, { status }); fetchData(); };

  if (loading) return <div className="p-6 text-muted-foreground">Loading…</div>;
  const alerts = cases.filter((c) => alertFor(c));

  return (
    <div className="space-y-6">
      <PageHeader title="Lab Tracker" subtitle={`${cases.length} cases · ${alerts.length} need attention`} actions={<Button onClick={openAdd}><Plus className="h-4 w-4" /> New Lab Case</Button>} />
      {loadError && <ErrorState message={loadError} onRetry={fetchData} retryLabel="Dobara load karo" />}
      {alerts.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4" /> {alerts.length} case(s) need attention</p>
          <ul className="mt-1 list-disc pl-6">{alerts.map((c) => <li key={c.id}>{patientOf(c.patientId)?.name || 'Patient'} — {alertFor(c)}</li>)}</ul>
        </div>
      )}
      <Card>
        {cases.length === 0 ? <EmptyState title="No lab cases" subtitle="Add a crown/bridge/denture case sent to an outside lab." /> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="border-b text-left text-muted-foreground"><tr>
              <th className="px-4 py-3 font-medium">Patient</th><th className="px-4 py-3 font-medium">Work</th><th className="px-4 py-3 font-medium">Shade</th><th className="px-4 py-3 font-medium">Lab</th><th className="px-4 py-3 font-medium">Sent</th><th className="px-4 py-3 font-medium">Expected</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr></thead>
            <tbody>{cases.map((c) => { const al = alertFor(c); return (
              <tr key={c.id} className={`border-b last:border-0 ${al ? 'bg-amber-50/60' : ''}`}>
                <td className="px-4 py-3 font-medium">{patientOf(c.patientId)?.name || 'Unknown'}{patientOf(c.patientId)?.allergies && <Badge variant="destructive" className="ml-2">Allergy</Badge>}</td>
                <td className="px-4 py-3">{c.workType}{c.tooth ? ` · #${c.tooth}` : ''}{c.material ? ` · ${c.material}` : ''}</td>
                <td className="px-4 py-3">{c.shade || '—'}</td><td className="px-4 py-3">{c.labName || '—'}</td>
                <td className="px-4 py-3">{formatDate(c.sentDate)}</td><td className="px-4 py-3">{formatDate(c.expectedDate)}{al && <span className="ml-1 text-amber-700" title={al}>⚠</span>}</td>
                <td className="px-4 py-3"><div className="flex items-center gap-2"><Badge variant={statusVariant(c.status)}>{c.status}</Badge>
                  <Select className="h-8 w-36 text-xs" value={c.status} onChange={(e) => changeStatus(c.id, e.target.value)}>{STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</Select></div></td>
                <td className="px-4 py-3 text-right"><div className="flex justify-end gap-1">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(c)}><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="sm" className="text-destructive" onClick={() => handleDelete(c)}><Trash2 className="h-4 w-4" /></Button>
                </div></td>
              </tr>); })}</tbody>
          </table></div>
        )}
      </Card>
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Lab Case' : 'New Lab Case'}
        footer={<><Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button><Button onClick={handleSubmit}>{editing ? 'Save Changes' : 'Create Case'}</Button></>}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div><label className="mb-1 block text-sm font-medium">Patient *</label>
            <Select value={form.patientId} onChange={(e) => setForm({ ...form, patientId: e.target.value })} required>{patients.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.phone})</option>)}</Select></div>
          <AllergyBanner patient={patientOf(form.patientId)} />
          <div className="grid grid-cols-2 gap-4">
            <div><label className="mb-1 block text-sm font-medium">Work Type</label><Select value={form.workType} onChange={(e) => setForm({ ...form, workType: e.target.value })}><option>Crown</option><option>Bridge</option><option>Denture</option><option>Aligner</option><option>Other</option></Select></div>
            <div><label className="mb-1 block text-sm font-medium">Tooth (FDI)</label><Input type="number" value={form.tooth} onChange={(e) => setForm({ ...form, tooth: e.target.value })} placeholder="26" /></div>
            <div><label className="mb-1 block text-sm font-medium">Material</label><Input value={form.material} onChange={(e) => setForm({ ...form, material: e.target.value })} placeholder="Zirconia / PFM" /></div>
            <div><label className="mb-1 block text-sm font-medium">Shade</label><Input value={form.shade} onChange={(e) => setForm({ ...form, shade: e.target.value })} placeholder="A2" /></div>
            <div><label className="mb-1 block text-sm font-medium">Lab Name</label><Input value={form.labName} onChange={(e) => setForm({ ...form, labName: e.target.value })} /></div>
            <div><label className="mb-1 block text-sm font-medium">Status</label><Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>{STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</Select></div>
            <div><label className="mb-1 block text-sm font-medium">Sent Date</label><Input type="date" value={form.sentDate} onChange={(e) => setForm({ ...form, sentDate: e.target.value })} /></div>
            <div><label className="mb-1 block text-sm font-medium">Expected Date</label><Input type="date" value={form.expectedDate} onChange={(e) => setForm({ ...form, expectedDate: e.target.value })} /></div>
            <div><label className="mb-1 block text-sm font-medium">Trial Fit Date</label><Input type="date" value={form.trialDate} onChange={(e) => setForm({ ...form, trialDate: e.target.value })} /></div>
          </div>
          <div><label className="mb-1 block text-sm font-medium">Notes</label><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          <p className="text-xs text-muted-foreground">Share only a patient code with the lab — never the patient name or phone (DPDP).</p>
        </form>
      </Modal>
      <ConfirmModal open={!!confirmDel} onClose={() => setConfirmDel(null)} title="Delete lab case?"
        message="Ye lab case hat jayega."
        confirmLabel="Delete" onConfirm={doDelete} />
      {toastEl}
    </div>
  );
}
