import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { Button, Card, Badge, Input, Textarea, Select, Modal, PageHeader, EmptyState, statusVariant, ErrorState,
  useToast,
  ConfirmModal,
} from '../../components/ui';
import { formatDate, todayISO } from '../../lib/utils';
import { getSession } from '../../lib/auth';
import AllergyBanner, { allergyConflict } from '../../components/AllergyBanner.jsx';
import { Plus, Pencil, Trash2, Printer, CheckCircle2 } from 'lucide-react';

export default function Prescriptions() {
  const [rows, setRows] = useState([]);
  const [patients, setPatients] = useState([]);
  const [dentists, setDentists] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const { showToast, toastEl } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [printRow, setPrintRow] = useState(null);
  const [editing, setEditing] = useState(null);
  const empty = { patientId: '', dentistId: '', date: todayISO(), diagnosis: '', medicines: '', advice: '', status: 'Draft' };
  const [form, setForm] = useState(empty);
  const role = getSession()?.staff?.role;
  // Medicolegal rule: only a dentist approves prescriptions (server enforces too).
  const canApprove = role === 'dentist';
  const [actionError, setActionError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);

  const fetchData = async () => {
    try {
      const [r, p, d] = await Promise.all([api.get('/prescriptions'), api.get('/patients'), api.get('/dentists')]);
      setRows(r || []); setPatients(p || []); setDentists(d || []);
    } catch (e) { setLoadError('Prescriptions load nahi hue.'); console.error(e); } finally { setLoading(false); }
  };
  useEffect(() => { fetchData(); }, []);
  const patientOf = (id) => patients.find((x) => String(x.id) === String(id));
  const dentistOf = (id) => dentists.find((x) => String(x.id) === String(id));

  const openAdd = () => { setEditing(null); setForm({ ...empty, patientId: patients[0] ? String(patients[0].id) : '', dentistId: dentists[0] ? String(dentists[0].id) : '' }); setModalOpen(true); };
  const openEdit = (r) => { setEditing(r); setForm({ ...empty, ...r, patientId: String(r.patientId), dentistId: String(r.dentistId || '') }); setModalOpen(true); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const payload = { ...form, patientId: Number(form.patientId), dentistId: form.dentistId ? Number(form.dentistId) : null, status: editing ? editing.status : 'Draft' };
    try {
      if (editing) await api.put(`/prescriptions/${editing.id}`, payload);
      else await api.post('/prescriptions', payload);
      setModalOpen(false); fetchData();
    } catch (err) { console.error(err); }
  };

  const approve = async (r) => {
    if (!canApprove) return;
    setActionError('');
    try {
      const staffName = getSession()?.staff?.name || 'Dentist';
      await api.put(`/prescriptions/${r.id}`, { status: 'Approved', approvedBy: staffName, approvedAt: todayISO() });
      fetchData();
    } catch (err) {
      setActionError(err.message || 'Could not approve this prescription.');
    }
  };
  const handleDelete = async (id) => {
    setActionError('');
    try {
      await api.del(`/prescriptions/${id}`);
      setConfirmDelete(null);
      fetchData();
    } catch (err) {
      setActionError(err.message || 'Could not delete this prescription.');
      setConfirmDelete(null);
    }
  };

  if (loading) return <div className="p-6 text-muted-foreground">Loading…</div>;
  const conflict = allergyConflict(patientOf(form.patientId), form.medicines);

  return (
    <div className="space-y-6">
      <PageHeader title="Prescriptions (e-Rx)" subtitle="Draft first — only a dentist can approve. Approved Rx can be printed / saved as PDF." actions={<Button onClick={openAdd}><Plus className="h-4 w-4" /> New Prescription</Button>} />
      {loadError && <ErrorState message={loadError} onRetry={fetchData} retryLabel="Dobara load karo" />}
      {actionError && (
        <p className="rounded-md bg-red-50 border border-red-200 p-3 text-sm text-red-600 font-medium">{actionError}</p>
      )}
      <Card>
        {rows.length === 0 ? <EmptyState title="No prescriptions" subtitle="Create a draft; a dentist approves before it is given to the patient." /> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="border-b text-left text-muted-foreground"><tr><th className="px-4 py-3 font-medium">Patient</th><th className="px-4 py-3 font-medium">Date</th><th className="px-4 py-3 font-medium">Diagnosis</th><th className="px-4 py-3 font-medium">Medicines</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium text-right">Actions</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="px-4 py-3 font-medium">{patientOf(r.patientId)?.name || 'Unknown'}{patientOf(r.patientId)?.allergies && <Badge variant="destructive" className="ml-2">Allergy</Badge>}</td>
                <td className="px-4 py-3">{formatDate(r.date)}</td><td className="px-4 py-3">{r.diagnosis || '—'}</td>
                <td className="max-w-xs truncate px-4 py-3 text-muted-foreground">{r.medicines || '—'}</td>
                <td className="px-4 py-3"><Badge variant={statusVariant(r.status)}>{r.status}</Badge>{r.status === 'Approved' && r.approvedBy && <span className="ml-2 text-xs text-muted-foreground">by {r.approvedBy}</span>}</td>
                <td className="px-4 py-3 text-right"><div className="flex justify-end gap-1">
                  {r.status === 'Draft' && canApprove && <Button variant="ghost" size="sm" onClick={() => approve(r)} title="Approve (dentist only)"><CheckCircle2 className="h-4 w-4 text-emerald-600" /></Button>}
                  {r.status === 'Approved' && <Button variant="ghost" size="sm" onClick={() => setPrintRow(r)} title="Print / Save PDF"><Printer className="h-4 w-4" /></Button>}
                  <Button variant="ghost" size="sm" onClick={() => openEdit(r)}><Pencil className="h-4 w-4" /></Button>
                  {r.status !== 'Approved' && <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setConfirmDelete(r)} title="Delete draft"><Trash2 className="h-4 w-4" /></Button>}
                </div></td>
              </tr>))}</tbody>
          </table></div>
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Prescription' : 'New Prescription (Draft)'}
        footer={<><Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button><Button onClick={handleSubmit}>Save Draft</Button></>}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div><label className="mb-1 block text-sm font-medium">Patient *</label><Select value={form.patientId} onChange={(e) => setForm({ ...form, patientId: e.target.value })} required>{patients.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.phone})</option>)}</Select></div>
          <AllergyBanner patient={patientOf(form.patientId)} />
          <div className="grid grid-cols-2 gap-4">
            <div><label className="mb-1 block text-sm font-medium">Dentist</label><Select value={form.dentistId} onChange={(e) => setForm({ ...form, dentistId: e.target.value })}><option value="">—</option>{dentists.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></div>
            <div><label className="mb-1 block text-sm font-medium">Date</label><Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
          </div>
          <div><label className="mb-1 block text-sm font-medium">Diagnosis</label><Input value={form.diagnosis} onChange={(e) => setForm({ ...form, diagnosis: e.target.value })} placeholder="e.g. Irreversible pulpitis, tooth 36" /></div>
          <div><label className="mb-1 block text-sm font-medium">Medicines (one per line: name, dose, duration)</label><Textarea rows={4} value={form.medicines} onChange={(e) => setForm({ ...form, medicines: e.target.value })} placeholder={'Paracetamol 650mg — 1 tablet twice daily after food for 3 days'} /></div>
          {conflict && <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"><strong>Allergy check:</strong> medicine text mentions “{conflict}”, which is in this patient’s allergy record. Advisory only — the treating dentist must decide.</div>}
          <div><label className="mb-1 block text-sm font-medium">Advice</label><Textarea rows={2} value={form.advice} onChange={(e) => setForm({ ...form, advice: e.target.value })} /></div>
          <p className="text-xs text-muted-foreground">Saved as Draft. It becomes valid only after a dentist approves it and signs the printed copy with name, qualification and registration number.</p>
        </form>
      </Modal>

      <Modal open={!!confirmDelete} onClose={() => setConfirmDelete(null)} title="Delete this prescription draft?"
        footer={<><Button variant="outline" onClick={() => setConfirmDelete(null)}>Cancel</Button><Button variant="destructive" onClick={() => handleDelete(confirmDelete.id)}>Delete</Button></>}>
        <p className="text-sm text-muted-foreground">This draft prescription will be removed permanently. Approved prescriptions cannot be deleted.</p>
      </Modal>

      <Modal open={!!printRow} onClose={() => setPrintRow(null)} title="Prescription — Print / Save as PDF"
        footer={<><Button variant="outline" onClick={() => setPrintRow(null)}>Close</Button><Button onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button></>}>
        {printRow && (
          <div className="space-y-3 text-sm">
            <p><strong>Patient:</strong> {patientOf(printRow.patientId)?.name} · <strong>Date:</strong> {formatDate(printRow.date)}</p>
            <p><strong>Diagnosis:</strong> {printRow.diagnosis || '—'}</p>
            <div><strong>Rx:</strong><pre className="mt-1 whitespace-pre-wrap rounded bg-muted p-3 font-sans">{printRow.medicines}</pre></div>
            {printRow.advice && <p><strong>Advice:</strong> {printRow.advice}</p>}
            <p className="pt-4"><strong>Dentist:</strong> {dentistOf(printRow.dentistId)?.name || printRow.approvedBy || '—'}<br />Qualification: ____________ &nbsp; Reg. No.: ____________<br />Signature: ____________</p>
            <p className="text-xs text-muted-foreground">Approved by {printRow.approvedBy || '—'} on {formatDate(printRow.approvedAt)}. Valid only with the dentist’s signature, qualification and registration number.</p>
          </div>
        )}
      </Modal>
      {toastEl}
    </div>
  );
}
