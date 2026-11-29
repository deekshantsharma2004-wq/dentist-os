import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { Button, Card, Badge, Input, Textarea, Select, Modal, PageHeader, EmptyState, statusVariant, ErrorState,
  useToast,
  ConfirmModal,
} from '../../components/ui';
import { formatDate, formatINR, todayISO } from '../../lib/utils';
import AllergyBanner from '../../components/AllergyBanner.jsx';
import { Plus, Pencil, Trash2, Eye } from 'lucide-react';

const CONSENT_TEXT = {
  Extraction: {
    EN: 'I understand that my dentist has advised removal of the tooth mentioned above. The procedure, its benefits, risks (including pain, swelling, bleeding, infection, dry socket, injury to nearby structures, and possible need for further treatment), and alternatives have been explained to me. No result is guaranteed. I have disclosed my medical history and allergies. I consent to the procedure under local anaesthesia.',
    HI: 'मुझे समझाया गया है कि ऊपर बताए गए दांत को निकालने की सलाह दी गई है। प्रक्रिया, इसके लाभ, जोखिम (दर्द, सूजन, रक्तस्राव, संक्रमण, ड्राई सॉकेट, आस-पास की संरचनाओं को चोट, आगे के इलाज की संभावित आवश्यकता सहित) और विकल्प मुझे समझाए गए हैं। किसी परिणाम की गारंटी नहीं है। मैंने अपना चिकित्सा इतिहास और एलर्जी बताई है। मैं स्थानीय एनेस्थीसिया के तहत प्रक्रिया के लिए सहमति देता/देती हूं।'
  },
  RCT: {
    EN: 'I understand that root canal treatment has been advised for the tooth mentioned above. The steps, benefits, risks (including pain, swelling, file separation, perforation, failure requiring re-treatment, surgery or extraction), and alternatives have been explained to me. No result is guaranteed. A crown may be advised after treatment. I have disclosed my medical history and allergies. I consent to the treatment.',
    HI: 'मुझे समझाया गया है कि ऊपर बताए गए दांत के लिए रूट कैनाल उपचार की सलाह दी गई है। चरण, लाभ, जोखिम (दर्द, सूजन, फाइल टूटना, छिद्र, असफलता पर पुनः उपचार/सर्जरी/निकालना सहित) और विकल्प मुझे समझाए गए हैं। किसी परिणाम की गारंटी नहीं है। उपचार के बाद क्राउन की सलाह दी जा सकती है। मैंने अपना चिकित्सा इतिहास और एलर्जी बताई है। मैं उपचार के लिए सहमति देता/देती हूं।'
  },
  Implant: {
    EN: 'I understand that dental implant treatment has been advised. The surgical steps, healing period, benefits, risks (including pain, swelling, infection, implant failure, nerve/sinus involvement, and need for additional procedures), and alternatives have been explained to me. No result is guaranteed. I have disclosed my medical history, allergies and habits (including smoking). I consent to the treatment plan.',
    HI: 'मुझे समझाया गया है कि डेंटल इम्प्लांट उपचार की सलाह दी गई है। सर्जरी के चरण, भरने की अवधि, लाभ, जोखिम (दर्द, सूजन, संक्रमण, इम्प्लांट असफलता, नस/साइनस प्रभावित होना, अतिरिक्त प्रक्रियाओं की आवश्यकता सहित) और विकल्प मुझे समझाए गए हैं। किसी परिणाम की गारंटी नहीं है। मैंने अपना चिकित्सा इतिहास, एलर्जी और आदतें (धूम्रपान सहित) बताई हैं। मैं उपचार योजना के लिए सहमति देता/देती हूं।'
  },
  Surgery: {
    EN: 'I understand that the surgical procedure mentioned above has been advised. Its benefits, risks (including pain, swelling, bleeding, infection, and possible need for further treatment), and alternatives have been explained to me. No result is guaranteed. I have disclosed my medical history and allergies. I consent to the procedure under local anaesthesia.',
    HI: 'मुझे समझाया गया है कि ऊपर बताई गई सर्जिकल प्रक्रिया की सलाह दी गई है। इसके लाभ, जोखिम (दर्द, सूजन, रक्तस्राव, संक्रमण, आगे के इलाज की संभावित आवश्यकता सहित) और विकल्प मुझे समझाए गए हैं। किसी परिणाम की गारंटी नहीं है। मैंने अपना चिकित्सा इतिहास और एलर्जी बताई है। मैं स्थानीय एनेस्थीसिया के तहत प्रक्रिया के लिए सहमति देता/देती हूं।'
  }
};

export default function Consents() {
  const [tab, setTab] = useState('consents');
  const [consents, setConsents] = useState([]);
  const [estimates, setEstimates] = useState([]);
  const [patients, setPatients] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const { showToast, toastEl } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [viewRow, setViewRow] = useState(null);
  const [editing, setEditing] = useState(null);
  const [actionError, setActionError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);
  const emptyConsent = { patientId: '', procedure: 'Extraction', tooth: '', language: 'EN', templateVersion: 'v1-draft', status: 'Pending', guardianName: '' };
  const emptyEst = { patientId: '', treatmentPlanId: '', title: '', amount: '', status: 'Sent', notes: '' };
  const [form, setForm] = useState(emptyConsent);

  const fetchData = async () => {
    try {
      const [c, e, p, tp] = await Promise.all([api.get('/consents'), api.get('/estimates'), api.get('/patients'), api.get('/treatmentPlans')]);
      setConsents(c || []); setEstimates(e || []); setPatients(p || []); setPlans(tp || []);
    } catch (err) { setLoadError('Consents load nahi hue.'); console.error(err); } finally { setLoading(false); }
  };
  useEffect(() => { fetchData(); }, []);
  const patientOf = (id) => patients.find((x) => String(x.id) === String(id));
  const isMinor = (p) => p && p.age != null && Number(p.age) < 18;

  const openAdd = () => {
    setEditing(null);
    setForm(tab === 'consents' ? { ...emptyConsent, patientId: patients[0] ? String(patients[0].id) : '' } : { ...emptyEst, patientId: patients[0] ? String(patients[0].id) : '' });
    setModalOpen(true);
  };
  const openEdit = (r) => { setEditing(r); setForm({ ...(tab === 'consents' ? emptyConsent : emptyEst), ...r, patientId: String(r.patientId), tooth: r.tooth ?? '', treatmentPlanId: r.treatmentPlanId ? String(r.treatmentPlanId) : '' }); setModalOpen(true); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const table = tab === 'consents' ? 'consents' : 'estimates';
    const payload = tab === 'consents'
      ? { ...form, patientId: Number(form.patientId), tooth: form.tooth ? Number(form.tooth) : null, acceptedAt: form.status === 'Accepted' ? (editing?.acceptedAt || todayISO()) : (editing?.acceptedAt || '') }
      : { ...form, patientId: Number(form.patientId), treatmentPlanId: form.treatmentPlanId ? Number(form.treatmentPlanId) : null, amount: Number(form.amount) || 0, approvedAt: form.status === 'Approved' ? (editing?.approvedAt || todayISO()) : (editing?.approvedAt || '') };
    try {
      if (editing) await api.put(`/${table}/${editing.id}`, payload);
      else await api.post(`/${table}`, payload);
      setModalOpen(false); fetchData();
    } catch (err) { console.error(err); }
  };
  const handleDelete = async (id) => {
    setActionError('');
    try {
      await api.del(`/${tab === 'consents' ? 'consents' : 'estimates'}/${id}`);
      setConfirmDelete(null);
      fetchData();
    } catch (err) {
      setActionError(err.message || 'Could not delete this record.');
      setConfirmDelete(null);
    }
  };
  const setStatus = async (r, status) => {
    const table = tab === 'consents' ? 'consents' : 'estimates';
    const patch = tab === 'consents'
      ? { status, acceptedAt: status === 'Accepted' ? todayISO() : r.acceptedAt || '' }
      : { status, approvedAt: status === 'Approved' ? todayISO() : r.approvedAt || '' };
    await api.put(`/${table}/${r.id}`, patch); fetchData();
  };

  if (loading) return <div className="p-6 text-muted-foreground">Loading…</div>;

  return (
    <div className="space-y-6">
      <PageHeader title="Consent & Estimates" subtitle="Procedure consent (EN/HI) + treatment estimate approval. Fees are factual only — no discounts, no guarantees."
        actions={<Button onClick={openAdd}><Plus className="h-4 w-4" /> {tab === 'consents' ? 'New Consent' : 'New Estimate'}</Button>} />
      {loadError && <ErrorState message={loadError} onRetry={fetchData} retryLabel="Dobara load karo" />}
      {actionError && (
        <p className="rounded-md bg-red-50 border border-red-200 p-3 text-sm text-red-600 font-medium">{actionError}</p>
      )}
      <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        Consent wording below is a <strong>draft (v1-draft)</strong> — get it approved by the clinic’s lawyer before using it with real patients. For minors, a parent/guardian must consent.
      </div>
      <div className="flex border-b">
        {[['consents', 'E-Consent'], ['estimates', 'Estimate Approvals']].map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === k ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'}`}>{label}</button>
        ))}
      </div>

      <Card>
        {tab === 'consents' ? (
          consents.length === 0 ? <EmptyState title="No consents" subtitle="Create a procedure consent for a patient to review and accept." /> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground"><tr><th className="px-4 py-3 font-medium">Patient</th><th className="px-4 py-3 font-medium">Procedure</th><th className="px-4 py-3 font-medium">Language</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium">Accepted</th><th className="px-4 py-3 font-medium text-right">Actions</th></tr></thead>
              <tbody>{consents.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="px-4 py-3 font-medium">{patientOf(r.patientId)?.name || 'Unknown'}{isMinor(patientOf(r.patientId)) && <Badge variant="warning" className="ml-2">Minor — guardian</Badge>}</td>
                  <td className="px-4 py-3">{r.procedure}{r.tooth ? ` · #${r.tooth}` : ''}</td><td className="px-4 py-3">{r.language}</td>
                  <td className="px-4 py-3"><div className="flex items-center gap-2"><Badge variant={statusVariant(r.status)}>{r.status}</Badge>
                    <Select className="h-8 w-32 text-xs" value={r.status} onChange={(e) => setStatus(r, e.target.value)}><option>Pending</option><option>Accepted</option><option>Declined</option></Select></div></td>
                  <td className="px-4 py-3">{formatDate(r.acceptedAt) || '—'}</td>
                  <td className="px-4 py-3 text-right"><div className="flex justify-end gap-1">
                    <Button variant="ghost" size="sm" onClick={() => setViewRow(r)}><Eye className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="sm" onClick={() => openEdit(r)}><Pencil className="h-4 w-4" /></Button>
                    {r.status !== 'Accepted' && <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setConfirmDelete(r)} title="Delete"><Trash2 className="h-4 w-4" /></Button>}
                  </div></td>
                </tr>))}</tbody>
            </table></div>
          )
        ) : (
          estimates.length === 0 ? <EmptyState title="No estimates" subtitle="Send a treatment estimate for the patient to approve." /> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground"><tr><th className="px-4 py-3 font-medium">Patient</th><th className="px-4 py-3 font-medium">Estimate</th><th className="px-4 py-3 font-medium">Amount</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium">Approved</th><th className="px-4 py-3 font-medium text-right">Actions</th></tr></thead>
              <tbody>{estimates.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="px-4 py-3 font-medium">{patientOf(r.patientId)?.name || 'Unknown'}</td>
                  <td className="px-4 py-3">{r.title || '—'}</td><td className="px-4 py-3 font-semibold">{formatINR(r.amount)}</td>
                  <td className="px-4 py-3"><div className="flex items-center gap-2"><Badge variant={statusVariant(r.status)}>{r.status}</Badge>
                    <Select className="h-8 w-32 text-xs" value={r.status} onChange={(e) => setStatus(r, e.target.value)}><option>Sent</option><option>Approved</option><option>Declined</option></Select></div></td>
                  <td className="px-4 py-3">{formatDate(r.approvedAt) || '—'}</td>
                  <td className="px-4 py-3 text-right"><div className="flex justify-end gap-1">
                    <Button variant="ghost" size="sm" onClick={() => openEdit(r)}><Pencil className="h-4 w-4" /></Button>
                    {r.status !== 'Approved' && <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setConfirmDelete(r)} title="Delete"><Trash2 className="h-4 w-4" /></Button>}
                  </div></td>
                </tr>))}</tbody>
            </table></div>
          )
        )}
      </Card>

      <Modal open={!!confirmDelete} onClose={() => setConfirmDelete(null)} title="Delete this record?"
        footer={<><Button variant="outline" onClick={() => setConfirmDelete(null)}>Cancel</Button><Button variant="destructive" onClick={() => handleDelete(confirmDelete.id)}>Delete</Button></>}>
        <p className="text-sm text-muted-foreground">This record will be removed permanently. Accepted consents and approved estimates cannot be deleted.</p>
      </Modal>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit' : tab === 'consents' ? 'New Consent' : 'New Estimate'}
        footer={<><Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button><Button onClick={handleSubmit}>Save</Button></>}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div><label className="mb-1 block text-sm font-medium">Patient *</label><Select value={form.patientId} onChange={(e) => setForm({ ...form, patientId: e.target.value })} required>{patients.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.phone})</option>)}</Select></div>
          <AllergyBanner patient={patientOf(form.patientId)} />
          {tab === 'consents' ? (
            <>
              <div className="grid grid-cols-2 gap-4">
                <div><label className="mb-1 block text-sm font-medium">Procedure</label><Select value={form.procedure} onChange={(e) => setForm({ ...form, procedure: e.target.value })}>{Object.keys(CONSENT_TEXT).map((k) => <option key={k} value={k}>{k}</option>)}</Select></div>
                <div><label className="mb-1 block text-sm font-medium">Tooth (FDI)</label><Input type="number" value={form.tooth} onChange={(e) => setForm({ ...form, tooth: e.target.value })} placeholder="48" /></div>
                <div><label className="mb-1 block text-sm font-medium">Language</label><Select value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}><option value="EN">English</option><option value="HI">Hindi</option></Select></div>
                <div><label className="mb-1 block text-sm font-medium">Status</label><Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option>Pending</option><option>Accepted</option><option>Declined</option></Select></div>
              </div>
              {isMinor(patientOf(form.patientId)) && <div><label className="mb-1 block text-sm font-medium">Guardian Name (minor patient) *</label><Input value={form.guardianName} onChange={(e) => setForm({ ...form, guardianName: e.target.value })} required /></div>}
              <div className="rounded bg-muted p-3 text-sm"><p className="mb-1 font-medium">Consent text ({form.templateVersion})</p><p>{CONSENT_TEXT[form.procedure]?.[form.language]}</p></div>
            </>
          ) : (
            <>
              <div><label className="mb-1 block text-sm font-medium">Linked Treatment Plan (optional)</label><Select value={form.treatmentPlanId} onChange={(e) => { const tp = plans.find((x) => String(x.id) === e.target.value); setForm({ ...form, treatmentPlanId: e.target.value, ...(tp ? { title: tp.title, amount: tp.cost, patientId: String(tp.patientId) } : {}) }); }}><option value="">—</option>{plans.map((tp) => <option key={tp.id} value={tp.id}>{tp.title} — {formatINR(tp.cost)}</option>)}</Select></div>
              <div><label className="mb-1 block text-sm font-medium">Title</label><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></div>
              <div className="grid grid-cols-2 gap-4">
                <div><label className="mb-1 block text-sm font-medium">Amount (₹)</label><Input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required /></div>
                <div><label className="mb-1 block text-sm font-medium">Status</label><Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option>Sent</option><option>Approved</option><option>Declined</option></Select></div>
              </div>
              <div><label className="mb-1 block text-sm font-medium">Notes</label><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Factual fees only — no discount/offer language." /></div>
            </>
          )}
        </form>
      </Modal>

      <Modal open={!!viewRow} onClose={() => setViewRow(null)} title="Consent Text" footer={<Button variant="outline" onClick={() => setViewRow(null)}>Close</Button>}>
        {viewRow && <div className="space-y-3 text-sm">
          <p><strong>Patient:</strong> {patientOf(viewRow.patientId)?.name} · <strong>Procedure:</strong> {viewRow.procedure}{viewRow.tooth ? ` · Tooth #${viewRow.tooth}` : ''}</p>
          <p>{CONSENT_TEXT[viewRow.procedure]?.[viewRow.language] || CONSENT_TEXT[viewRow.procedure]?.EN}</p>
          <p><strong>Status:</strong> {viewRow.status}{viewRow.acceptedAt ? ` · Accepted ${formatDate(viewRow.acceptedAt)}` : ''}{viewRow.guardianName ? ` · Guardian: ${viewRow.guardianName}` : ''}</p>
          <p className="text-xs text-muted-foreground">Template {viewRow.templateVersion} — draft wording, lawyer approval required before live use.</p>
        </div>}
      </Modal>
      {toastEl}
    </div>
  );
}
