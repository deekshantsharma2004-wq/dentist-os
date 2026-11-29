import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { Button, Card, Badge, Input, Select, Modal, PageHeader, EmptyState, statusVariant, ErrorState,
  useToast,
  ConfirmModal,
} from '../../components/ui';
import { formatDate } from '../../lib/utils';
import { Plus, Trash2, RefreshCw, Check, X } from 'lucide-react';

export default function Waitlist() {
  const [entries, setEntries] = useState([]);
  const [offers, setOffers] = useState([]);
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const { showToast, toastEl } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [patientId, setPatientId] = useState('');
  const [service, setService] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const fetchData = async () => {
    try {
      setLoading(true);
      const [w, o, p] = await Promise.all([
        api.get('/waitlist'), api.get('/waitlistOffers'), api.get('/patients')
      ]);
      setEntries(w || []); setOffers(o || []); setPatients(p || []);
    } catch (err) {
      console.error('Failed to load waitlist:', err);
      setLoadError('Waitlist load nahi hui.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    const patient = patients.find((p) => String(p.id) === String(patientId));
    if (!patient) { setError('Pick a patient first.'); return; }
    try {
      await api.post('/waitlist', {
        patientId: patient.id, name: patient.name, phone: patient.phone,
        service: service.trim(), preferredDate: preferredDate || '', status: 'Waiting'
      });
      setModalOpen(false); setService(''); setPreferredDate('');
      fetchData();
    } catch (err) {
      setError(err.message || 'Could not add to waitlist.');
    }
  };

  const handleGenerate = async () => {
    setMessage(''); setError('');
    try {
      const res = await api.post('/waitlist/offers/generate', {});
      setMessage(res.offers && res.offers.length
        ? `${res.offers.length} offer(s) ready for your approval below. Nothing was sent to any patient.`
        : 'No new matches. Cancelled slots aur waiting patients match nahi hue.');
      fetchData();
    } catch (err) {
      setError(err.message || 'Could not generate offers.');
    }
  };

  const handleApprove = async (id) => {
    setMessage(''); setError('');
    try {
      const res = await api.post(`/waitlist/offers/${id}/approve`, {});
      setMessage(`Booked: ${res.appointment.date} at ${res.appointment.time}. Patient ko inform karna staff ka kaam hai — system ne koi message nahi bheja.`);
      fetchData();
    } catch (err) {
      setError(err.message || 'Could not approve this offer.');
      fetchData();
    }
  };

  const handleReject = async (id) => {
    try { await api.post(`/waitlist/offers/${id}/reject`, {}); fetchData(); }
    catch (err) { setError(err.message || 'Could not reject.'); }
  };

  const handleDelete = async (id) => {
    try { await api.del(`/waitlist/${id}`); fetchData(); }
    catch (err) { console.error('Failed to delete:', err); }
  };

  const pendingOffers = offers.filter((o) => o.status === 'PendingApproval');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Waitlist"
        subtitle="Slot cancel ho to waitlist walo ko offer — pehle aap approve karenge, message system nahi bhejta"
        actions={<>
          <Button variant="outline" onClick={handleGenerate}><RefreshCw className="h-4 w-4" /> Match Cancelled Slots</Button>
          <Button onClick={() => { setPatientId(patients[0] ? String(patients[0].id) : ''); setModalOpen(true); }}><Plus className="h-4 w-4" /> Add to Waitlist</Button>
        </>}
      />
      {loadError && <ErrorState message={loadError} onRetry={fetchData} retryLabel="Dobara load karo" />}
      {message && <div className="rounded-lg bg-muted p-3 text-sm">{message}</div>}
      {error && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}

      {pendingOffers.length > 0 && (
        <Card className="overflow-hidden">
          <div className="border-b p-4 font-semibold">Offers waiting for your approval ({pendingOffers.length})</div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground">
                <tr><th className="p-4 font-medium">Patient</th><th className="p-4 font-medium">Service</th><th className="p-4 font-medium">Slot</th><th className="p-4 font-medium text-right">Decision</th></tr>
              </thead>
              <tbody>
                {pendingOffers.map((o) => (
                  <tr key={o.id} className="border-b last:border-0 hover:bg-muted/50">
                    <td className="p-4 font-medium">{o.name}<div className="text-xs text-muted-foreground">{o.phone}</div></td>
                    <td className="p-4">{o.service || '—'}</td>
                    <td className="p-4">{formatDate(o.date)} · {o.time}</td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button size="sm" onClick={() => handleApprove(o.id)}><Check className="h-4 w-4" /> Approve & Book</Button>
                        <Button variant="outline" size="sm" onClick={() => handleReject(o.id)}><X className="h-4 w-4" /> Reject</Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {loading ? (
        <div className="py-8 text-center text-muted-foreground">Loading…</div>
      ) : entries.length === 0 ? (
        <EmptyState title="Waitlist khaali hai" subtitle="Jo patient slot ka wait kar raha hai, use yahan add karein." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground">
                <tr><th className="p-4 font-medium">Patient</th><th className="p-4 font-medium">Service</th><th className="p-4 font-medium">Preferred date</th><th className="p-4 font-medium">Status</th><th className="p-4 font-medium text-right">Actions</th></tr>
              </thead>
              <tbody>
                {entries.map((w) => (
                  <tr key={w.id} className="border-b last:border-0 hover:bg-muted/50">
                    <td className="p-4 font-medium">{w.name}<div className="text-xs text-muted-foreground">{w.phone}</div></td>
                    <td className="p-4">{w.service || '—'}</td>
                    <td className="p-4 text-muted-foreground">{w.preferredDate ? formatDate(w.preferredDate) : 'Any'}</td>
                    <td className="p-4"><Badge variant={statusVariant(w.status)}>{w.status || 'Waiting'}</Badge></td>
                    <td className="p-4 text-right">
                      <Button variant="ghost" size="sm" onClick={() => handleDelete(w.id)} className="text-destructive hover:text-destructive"><Trash2 className="h-4 w-4" /></Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add to Waitlist"
        footer={<><Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button><Button onClick={handleCreate}>Save</Button></>}>
        <form onSubmit={handleCreate} className="space-y-4">
          {error && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
          <div>
            <label className="block text-sm font-medium mb-1">Patient</label>
            <Select value={patientId} onChange={(e) => setPatientId(e.target.value)} required>
              {patients.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.phone})</option>)}
            </Select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Service</label>
            <Input value={service} onChange={(e) => setService(e.target.value)} placeholder="e.g. Cleaning" required />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Preferred date (optional)</label>
            <Input type="date" value={preferredDate} onChange={(e) => setPreferredDate(e.target.value)} />
          </div>
        </form>
      </Modal>
      {toastEl}
    </div>
  );
}
