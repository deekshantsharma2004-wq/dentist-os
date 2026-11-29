import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { Button, Card, Badge, Input, Select, Modal, PageHeader, EmptyState, statusVariant, ErrorState,
  useToast,
  ConfirmModal,
} from '../../components/ui';
import { Plus, Trash2, PhoneCall, Info } from 'lucide-react';

export default function MissedCalls() {
  const [calls, setCalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const { showToast, toastEl } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [calledAt, setCalledAt] = useState('');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const fetchData = async () => {
    try {
      setLoading(true);
      const data = await api.get('/missedCalls');
      setCalls(data || []);
    } catch (err) {
      console.error('Failed to load missed calls:', err);
      setLoadError('Missed calls load nahi hue.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    const digits = phone.replace(/[^0-9]/g, '').slice(-10);
    if (!/^[6-9][0-9]{9}$/.test(digits)) { setError('Valid 10-digit mobile number daalein.'); return; }
    try {
      await api.post('/missedCalls', {
        name: name.trim() || 'Unknown caller', phone: digits,
        calledAt: calledAt.trim(), status: 'New', note: note.trim()
      });
      setModalOpen(false); setName(''); setPhone(''); setCalledAt(''); setNote('');
      fetchData();
    } catch (err) {
      setError(err.message || 'Could not save this entry.');
    }
  };

  const handleCallbackTask = async (id) => {
    setMessage(''); setError('');
    try {
      await api.post(`/missed-calls/${id}/callback-task`, {});
      setMessage('Callback task ban gaya hai — Tasks page me dikhega. Call staff karega, system call nahi karta.');
      fetchData();
    } catch (err) {
      setError(err.message || 'Could not create callback task.');
    }
  };

  const handleStatus = async (id, status) => {
    try { await api.put(`/missedCalls/${id}`, { status }); fetchData(); }
    catch (err) { console.error('Failed to update:', err); }
  };

  const handleDelete = async (id) => {
    try { await api.del(`/missedCalls/${id}`); fetchData(); }
    catch (err) { console.error('Failed to delete:', err); }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Missed-Call Rescue Log"
        subtitle="Clinic phone par aayi missed calls ka manual log — koi call chhootne na paye"
        actions={<Button onClick={() => setModalOpen(true)}><Plus className="h-4 w-4" /> Log a Missed Call</Button>}
      />
      {loadError && <ErrorState message={loadError} onRetry={fetchData} retryLabel="Dobara load karo" />}
      <div className="flex items-start gap-2 rounded-lg bg-muted p-3 text-sm">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <span><strong>Manual log hai.</strong> Koi phone system connected nahi hai — staff clinic phone dekhkar entry haath se daalta hai. "Callback Task" sirf Tasks page me kaam banata hai; call ya WhatsApp system nahi bhejta.</span>
      </div>
      {message && <div className="rounded-lg bg-muted p-3 text-sm">{message}</div>}
      {error && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
      {loading ? (
        <div className="py-8 text-center text-muted-foreground">Loading…</div>
      ) : calls.length === 0 ? (
        <EmptyState title="Koi missed call log nahi hai" subtitle="Clinic phone ki missed call yahan haath se add karein." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground">
                <tr><th className="p-4 font-medium">Caller</th><th className="p-4 font-medium">When</th><th className="p-4 font-medium">Note</th><th className="p-4 font-medium">Status</th><th className="p-4 font-medium text-right">Actions</th></tr>
              </thead>
              <tbody>
                {calls.map((c) => (
                  <tr key={c.id} className="border-b last:border-0 hover:bg-muted/50">
                    <td className="p-4 font-medium">{c.name}<div className="text-xs text-muted-foreground">{c.phone}</div></td>
                    <td className="p-4 text-muted-foreground">{c.calledAt || '—'}</td>
                    <td className="p-4 text-muted-foreground">{c.note || '—'}</td>
                    <td className="p-4">
                      <Select value={c.status || 'New'} onChange={(e) => handleStatus(c.id, e.target.value)}>
                        <option value="New">New</option>
                        <option value="CallbackScheduled">Callback scheduled</option>
                        <option value="CallbackDone">Callback done</option>
                        <option value="Booked">Booked</option>
                        <option value="NoAnswer">No answer</option>
                      </Select>
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {!c.taskId && <Button size="sm" onClick={() => handleCallbackTask(c.id)}><PhoneCall className="h-4 w-4" /> Callback Task</Button>}
                        <Button variant="ghost" size="sm" onClick={() => handleDelete(c.id)} className="text-destructive hover:text-destructive"><Trash2 className="h-4 w-4" /></Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Log a Missed Call (manual entry)"
        footer={<><Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button><Button onClick={handleCreate}>Save</Button></>}>
        <form onSubmit={handleCreate} className="space-y-4">
          {error && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
          <div>
            <label className="block text-sm font-medium mb-1">Caller name (if known)</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Meena Gupta" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Mobile number (10-digit)</label>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="9876543210" required />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">When did they call?</label>
            <Input value={calledAt} onChange={(e) => setCalledAt(e.target.value)} placeholder="e.g. 2026-11-29 09:12" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Note</label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Braces cost poochha tha" />
          </div>
        </form>
      </Modal>
      {toastEl}
    </div>
  );
}
