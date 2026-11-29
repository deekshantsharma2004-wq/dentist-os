import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { Button, Card, Badge, Input, Select, Modal, PageHeader, StatCard, EmptyState, statusVariant, ErrorState,
  useToast,
  ConfirmModal,
} from '../../components/ui';
import { formatDate, formatINR, todayISO } from '../../lib/utils';
import { Plus, Trash2, Wallet, AlertTriangle, Receipt } from 'lucide-react';

const CATEGORIES = ['Rent', 'Salary', 'Lab', 'Materials', 'Utilities', 'Marketing', 'Equipment', 'Other'];

export default function Expenses() {
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const { showToast, toastEl } = useToast();
  const [filter, setFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [category, setCategory] = useState('Lab');
  const [vendor, setVendor] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState('');
  const [status, setStatus] = useState('Pending');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const fetchData = async () => {
    try {
      setLoading(true);
      const data = await api.get('/expenses');
      setExpenses(data || []);
    } catch (err) {
      console.error('Failed to load expenses:', err);
      setLoadError('Expenses load nahi hue.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/expenses', {
        category, vendor: vendor.trim(), amount: Number(amount) || 0,
        date, dueDate: dueDate || date, status, note: note.trim()
      });
      setModalOpen(false);
      setVendor(''); setAmount(''); setNote(''); setDueDate('');
      fetchData();
    } catch (err) {
      setError(err.message || 'Could not save this expense.');
    }
  };

  const handleMarkPaid = async (id) => {
    try { await api.put(`/expenses/${id}`, { status: 'Paid' }); fetchData(); }
    catch (err) { console.error('Failed to mark paid:', err); }
  };

  const handleDelete = async (id) => {
    try { await api.del(`/expenses/${id}`); fetchData(); }
    catch (err) { console.error('Failed to delete:', err); }
  };

  const month = todayISO().slice(0, 7);
  const thisMonth = expenses.filter((x) => String(x.date || '').startsWith(month));
  const thisMonthTotal = thisMonth.reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const pending = expenses.filter((x) => x.status === 'Pending');
  const pendingSum = pending.reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const overdue = pending.filter((x) => x.dueDate && x.dueDate < todayISO());
  const overdueSum = overdue.reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const filtered = expenses.filter((x) => filter === 'All' || x.status === filter);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses & Payables"
        subtitle="Clinic kharcha aur lab/vendor dues — profit ka sach yahin dikhega"
        actions={<Button onClick={() => setModalOpen(true)}><Plus className="h-4 w-4" /> New Expense</Button>}
      />
      {loadError && <ErrorState message={loadError} onRetry={fetchData} retryLabel="Dobara load karo" />}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Expenses This Month" value={formatINR(thisMonthTotal)} sub={`${thisMonth.length} entries`} icon={Receipt} />
        <StatCard label="Payables Pending" value={formatINR(pendingSum)} sub={`${pending.length} bills to pay`} icon={Wallet} />
        <StatCard label="Overdue Payables" value={`${overdue.length} overdue`} sub={`Total overdue: ${formatINR(overdueSum)}`} icon={AlertTriangle} />
      </div>
      <div className="flex gap-2 border-b pb-3">
        {['All', 'Paid', 'Pending'].map((tab) => (
          <button key={tab} type="button" onClick={() => setFilter(tab)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${filter === tab ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}>
            {tab}
          </button>
        ))}
      </div>
      {loading ? (
        <div className="py-8 text-center text-muted-foreground">Loading…</div>
      ) : filtered.length === 0 ? (
        <EmptyState title="No expenses found" subtitle="Add rent, lab bills, materials — sab yahan track hoga." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className="p-4 font-medium">Category</th>
                  <th className="p-4 font-medium">Vendor</th>
                  <th className="p-4 font-medium">Date</th>
                  <th className="p-4 font-medium">Due</th>
                  <th className="p-4 font-medium">Amount</th>
                  <th className="p-4 font-medium">Status</th>
                  <th className="p-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((x) => (
                  <tr key={x.id} className="border-b last:border-0 hover:bg-muted/50">
                    <td className="p-4 font-medium">{x.category}</td>
                    <td className="p-4">{x.vendor || '—'}{x.note ? <div className="text-xs text-muted-foreground">{x.note}</div> : null}</td>
                    <td className="p-4 text-muted-foreground">{formatDate(x.date)}</td>
                    <td className="p-4 text-muted-foreground">{formatDate(x.dueDate || x.date)}</td>
                    <td className="p-4 font-semibold">{formatINR(x.amount)}</td>
                    <td className="p-4"><Badge variant={statusVariant(x.status)}>{x.status}</Badge></td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {x.status !== 'Paid' && <Button size="sm" onClick={() => handleMarkPaid(x.id)}>Mark Paid</Button>}
                        <Button variant="ghost" size="sm" onClick={() => handleDelete(x.id)} className="text-destructive hover:text-destructive"><Trash2 className="h-4 w-4" /></Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Expense / Payable"
        footer={<><Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button><Button onClick={handleCreate}>Save</Button></>}>
        <form onSubmit={handleCreate} className="space-y-4">
          {error && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
          <div>
            <label className="block text-sm font-medium mb-1">Category</label>
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Vendor / Payee</label>
            <Input value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="e.g. Precision Dental Lab" required />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Amount (₹)</label>
            <Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="8500" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Date</label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Due date</label>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Status</label>
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="Pending">Pending (to pay)</option>
              <option value="Paid">Paid</option>
            </Select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Note</label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
          </div>
        </form>
      </Modal>
      {toastEl}
    </div>
  );
}
