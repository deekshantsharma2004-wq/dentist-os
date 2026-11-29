import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { Button, Card, Badge, Input, Select, Modal, PageHeader, EmptyState, LoadingSkeleton, ErrorState, useToast, statusVariant } from '../../components/ui';
import { Plus } from 'lucide-react';

const ROLE_LABEL = { admin: 'Clinic Admin', dentist: 'Dentist', front: 'Front Desk' };

export default function Staff() {
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', role: 'front', password: '' });
  const [formError, setFormError] = useState('');
  const { showToast, toastEl } = useToast();

  const fetchData = async () => {
    try {
      setLoading(true); setError('');
      const data = await api.get('/staff');
      setStaff(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || 'Staff list load nahi hui.');
    } finally { setLoading(false); }
  };
  useEffect(() => { fetchData(); }, []);

  const openAdd = () => { setEditing(null); setForm({ name: '', email: '', role: 'front', password: '' }); setFormError(''); setModalOpen(true); };
  const openEdit = (u) => { setEditing(u); setForm({ name: u.name || '', email: u.email || '', role: u.role || 'front', password: '' }); setFormError(''); setModalOpen(true); };

  const handleSubmit = async (e) => {
    e.preventDefault(); setFormError('');
    try {
      if (editing) {
        const patch = { name: form.name, email: form.email, role: form.role };
        if (form.password) patch.password = form.password;
        await api.put(`/staff/${editing.id}`, patch);
        showToast('Staff member updated');
      } else {
        await api.post('/staff', { name: form.name, email: form.email, role: form.role, password: form.password || undefined });
        showToast('Staff member added — first login par password badalna hoga');
      }
      setModalOpen(false); fetchData();
    } catch (err) { setFormError(err.message || 'Save nahi hua.'); }
  };

  const toggleActive = async (u) => {
    try {
      await api.put(`/staff/${u.id}`, { active: u.active === false ? true : false });
      showToast(u.active === false ? 'Staff re-activated' : 'Staff deactivated — ab login nahi hoga');
      fetchData();
    } catch (err) { setError(err.message || 'Update nahi hua.'); }
  };

  return (
    <div>
      <PageHeader title="Staff & Logins" subtitle="Clinic team ke login accounts — role badlo, band karo, naya banao" actions={<Button onClick={openAdd}><Plus className="h-4 w-4" /> Add Staff</Button>} />
      {error && <ErrorState message={error} onRetry={fetchData} retryLabel="Reload staff" />}
      {loading ? <LoadingSkeleton rows={4} /> : !error && staff.length === 0 ? (
        <EmptyState title="No staff accounts yet" subtitle="Add your first team member to give them a login." action={<Button onClick={openAdd}>Add Staff</Button>} />
      ) : !error && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {staff.map((u) => (
            <Card key={u.id} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{u.name}</p>
                  <p className="text-sm text-muted-foreground">{u.email}</p>
                </div>
                <Badge variant={u.active === false ? 'destructive' : 'success'}>{u.active === false ? 'Deactivated' : 'Active'}</Badge>
              </div>
              <p className="mt-2 text-sm">Role: <Badge variant={statusVariant('Active')}>{ROLE_LABEL[u.role] || u.role}</Badge></p>
              <div className="mt-4 flex gap-2">
                <Button size="sm" variant="outline" onClick={() => openEdit(u)}>Edit / Role</Button>
                <Button size="sm" variant={u.active === false ? 'primary' : 'destructive'} onClick={() => toggleActive(u)}>{u.active === false ? 'Re-activate' : 'Deactivate'}</Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Staff Member' : 'Add Staff Member'}
        footer={<><Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button><Button onClick={handleSubmit}>{editing ? 'Save Changes' : 'Add Staff'}</Button></>}>
        <form onSubmit={handleSubmit} className="space-y-3">
          {formError && <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">{formError}</p>}
          <Input placeholder="Full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <Input placeholder="Email (login ID)" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="admin">Clinic Admin — sab control</option>
            <option value="dentist">Dentist — clinical</option>
            <option value="front">Front Desk — reception</option>
          </Select>
          <Input placeholder={editing ? 'New password (blank = same)' : 'Temporary password'} type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <p className="text-xs text-muted-foreground">First login par staff ko password badalna hoga. Password yahan chat me kabhi share mat karo.</p>
        </form>
      </Modal>
      {toastEl}
    </div>
  );
}
