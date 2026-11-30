import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import {
  Button,
  Card,
  Badge,
  Input,
  Select,
  Modal,
  PageHeader,
  StatCard,
  EmptyState,
  LoadingSkeleton,
  statusVariant,
  ErrorState,
  useToast,
  ConfirmModal,
  usePagination,
  Pagination,
} from '../../components/ui';
import { formatDate, formatINR, todayISO } from '../../lib/utils';
import { downloadCsv } from '../../lib/csv';
import { Plus, Trash2, Wallet, AlertTriangle, Link2, CalendarClock, Search } from 'lucide-react';

export default function Invoices() {
  const [invoices, setInvoices] = useState([]);
  const [patients, setPatients] = useState([]);
  const [dentists, setDentists] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const { showToast, toastEl } = useToast();
  const [filter, setFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  // Form state
  const [patientId, setPatientId] = useState('');
  const [dentistId, setDentistId] = useState('');
  const [items, setItems] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [status, setStatus] = useState('Pending');
  const [paymentPlan, setPaymentPlan] = useState('Full');
  const [emiMonths, setEmiMonths] = useState(3);
  const [linkMsg, setLinkMsg] = useState('');
  const [linkErr, setLinkErr] = useState('');
  const [scheduleFor, setScheduleFor] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const fetchData = async () => {
    try {
      setLoading(true); setLoadError('');
      const [invData, patData, dentData] = await Promise.all([
        api.get('/invoices'),
        api.get('/patients'),
        api.get('/dentists').catch(() => [])
      ]);
      setInvoices(invData || []);
      setPatients(patData || []);
      setDentists(dentData || []);
    } catch (err) {
      console.error('Failed to load invoices:', err);
      setLoadError('Invoices load nahi hue.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const openModal = () => {
    if (patients.length > 0) {
      setPatientId(String(patients[0].id));
    } else {
      setPatientId('');
    }
    setItems('');
    setAmount('');
    setDate(todayISO());
    setStatus('Pending');
    setPaymentPlan('Full');
    setEmiMonths(3);
    setModalOpen(true);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!patientId || !items || !amount) return;

    // Invoice number is assigned by the server (sequential, prefix from clinic
    // billing settings) — the client no longer computes it (audit A5).
    try {
      await api.post('/invoices', {
        patientId: Number(patientId),
        ...(dentistId ? { dentistId: Number(dentistId) } : {}),
        items,
        amount: Number(amount) || 0,
        date,
        status,
        paymentPlan,
        ...(paymentPlan === 'EMI' ? { emiMonths: Number(emiMonths) } : {})
      });
      setModalOpen(false); showToast('Invoice saved');
      fetchData();
    } catch (err) {
      setLinkErr(err.message || 'Invoice could not be created.');
    }
  };

  const handleMarkPaid = async (id) => {
    try {
      await api.put(`/invoices/${id}`, { status: 'Paid' }); showToast('Invoice marked paid');
      fetchData();
    } catch (err) {
      console.error('Failed to mark invoice as paid:', err);
    }
  };

  const handlePaymentLink = async (inv) => {
    setLinkMsg(''); setLinkErr('');
    try {
      const res = await api.post(`/invoices/${inv.id}/payment-link`, {});
      setLinkMsg(`Payment link ready for ${inv.number || inv.id}: ${res.paymentLink.shortUrl} — patient ko ye link aap khud bhejenge (WhatsApp/call). Paid tabhi hoga jab Razorpay confirm karega.`);
      fetchData();
    } catch (err) {
      setLinkErr(err.message || 'Payment link nahi ban paya.');
    }
  };

  const handleDelete = async (id) => {
    setLinkErr('');
    try {
      await api.del(`/invoices/${id}`);
      setConfirmDelete(null);
      fetchData();
    } catch (err) {
      setLinkErr(err.message || 'Could not delete this invoice.');
      setConfirmDelete(null);
    }
  };

  const getPatientName = (pId) => {
    const p = patients.find((x) => x.id === Number(pId));
    return p ? p.name : 'Unknown Patient';
  };

  // Calculations
  const totalCollected = invoices
    .filter((i) => i.status === 'Paid')
    .reduce((s, i) => s + (Number(i.amount) || 0), 0);

  const pendingInvoices = invoices.filter((i) => i.status === 'Pending');
  const pendingSum = pendingInvoices.reduce((s, i) => s + (Number(i.amount) || 0), 0);

  const overdueInvoices = invoices.filter((i) => i.status === 'Overdue');
  const overdueSum = overdueInvoices.reduce((s, i) => s + (Number(i.amount) || 0), 0);

  const filteredInvoices = invoices.filter((inv) => {
    if (filter !== 'All' && inv.status !== filter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return String(inv.number || '').toLowerCase().includes(q)
      || getPatientName(inv.patientId).toLowerCase().includes(q)
      || String(inv.patientName || '').toLowerCase().includes(q);
  });

  const pg = usePagination(filteredInvoices, 10);
  useEffect(() => { pg.setPage(1); }, [filter, search]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tally-import CSV (big-rounds 2026-11-30): Sales vouchers with GST split
  // (CGST/SGST halves). Tally versions differ — CA se column mapping confirm
  // karna hoga; ye file usi ke liye ready-format hai, guarantee nahi.
  const exportTally = () => {
    const toTallyDate = (iso) => {
      const [y, m, d] = String(iso || '').slice(0, 10).split('-');
      return y && m && d ? `${d}-${m}-${y}` : '';
    };
    downloadCsv(
      'tally-invoices.csv',
      ['Date', 'Voucher Type', 'Voucher No.', 'Party Name', 'Description', 'Amount', 'GST Rate %', 'CGST', 'SGST', 'Total Amount', 'Narration'],
      filteredInvoices.map((inv) => {
        const gst = Number(inv.taxAmount) || 0;
        const half = Math.round((gst / 2) * 100) / 100;
        return [
          toTallyDate(inv.date), 'Sales', inv.number || `INV-${inv.id}`, getPatientName(inv.patientId),
          inv.items, inv.amount, inv.taxRate ?? 0, half, gst - half,
          inv.totalAmount ?? inv.amount, `Dental invoice ${inv.number || inv.id} (${inv.status})`
        ];
      })
    );
  };

  return (
    <div className="space-y-6">
      {loadError && <ErrorState message={loadError} onRetry={fetchData} retryLabel="Dobara load karo" />}
      <PageHeader
        title="Invoices"
        subtitle={`${invoices.length} invoices generated`}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={() => downloadCsv(
                'invoices.csv',
                ['Invoice #', 'Patient', 'Date', 'Items', 'Amount (₹)', 'GST Rate %', 'GST (₹)', 'Total (₹)', 'Status'],
                filteredInvoices.map((inv) => [inv.number || `INV-${inv.id}`, getPatientName(inv.patientId), inv.date, inv.items, inv.amount, inv.taxRate ?? 0, inv.taxAmount ?? 0, inv.totalAmount ?? inv.amount, inv.status])
              )}
            >
              Export CSV
            </Button>
            <Button variant="outline" onClick={exportTally} title="Tally me import ke liye — CA se format confirm karein">
              Tally CSV
            </Button>
            <Button onClick={openModal}>
              <Plus className="h-4 w-4" />
              New Invoice
            </Button>
          </div>
        }
      />

      {linkMsg && <div className="rounded-lg bg-muted p-3 text-sm break-all">{linkMsg}</div>}
      {linkErr && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{linkErr}</div>}

      {/* 3 StatCards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          label="Total Collected"
          value={formatINR(totalCollected)}
          sub="Paid in full"
          icon={Wallet}
        />
        <StatCard
          label="Pending"
          value={formatINR(pendingSum)}
          sub={`${pendingInvoices.length} invoices pending`}
          icon={AlertTriangle}
        />
        <StatCard
          label="Overdue"
          value={`${overdueInvoices.length} overdue`}
          sub={`Total overdue: ${formatINR(overdueSum)}`}
          icon={AlertTriangle}
        />
      </div>

      {/* Filter tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b pb-3">
        <div className="relative mr-2">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search number or patient…" className="w-64 pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {['All', 'Paid', 'Pending', 'Overdue'].map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
              filter === tab
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:bg-muted/80'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingSkeleton rows={3} />
      ) : filteredInvoices.length === 0 ? (
        <EmptyState title="No invoices found" subtitle="No invoices match the selected filter." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className="p-4 font-medium">Invoice #</th>
                  <th className="p-4 font-medium">Patient</th>
                  <th className="p-4 font-medium">Date</th>
                  <th className="p-4 font-medium">Items</th>
                  <th className="p-4 font-medium">Amount</th>
                  <th className="p-4 font-medium">Status</th>
                  <th className="p-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pg.pageItems.map((inv) => (
                  <tr key={inv.id} className="border-b last:border-0 hover:bg-muted/50">
                    <td className="p-4 font-medium">{inv.number || `INV-${inv.id}`}</td>
                    <td className="p-4 font-medium">{getPatientName(inv.patientId)}</td>
                    <td className="p-4 text-muted-foreground">{formatDate(inv.date)}</td>
                    <td className="p-4 text-muted-foreground">{inv.items}</td>
                    <td className="p-4 font-semibold">
                      {formatINR(inv.amount)}
                      {Number(inv.taxAmount) > 0 && (
                        <div className="text-xs font-normal text-muted-foreground">
                          + GST {inv.taxRate}% {formatINR(inv.taxAmount)} = {formatINR(inv.totalAmount ?? inv.amount)}
                        </div>
                      )}
                    </td>
                    <td className="p-4">
                      {inv.status === 'Paid' ? (
                        <Badge variant={statusVariant(inv.status)}>{inv.status}</Badge>
                      ) : (
                        <Select value={inv.status} className="h-8 w-32 text-xs"
                          onChange={async (e) => { try { await api.put(`/invoices/${inv.id}`, { status: e.target.value }); showToast(`Invoice ${e.target.value}`); fetchData(); } catch (err) { setLoadError(err.message || 'Status update nahi hua.'); } }}>
                          <option value="Pending">Pending</option>
                          <option value="Overdue">Overdue</option>
                          <option value="Paid">Paid</option>
                        </Select>
                      )}
                      {inv.paymentPlan === 'EMI' && (
                        <button type="button" onClick={() => setScheduleFor(inv)} className="mt-1 flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                          <CalendarClock className="h-3 w-3" /> EMI {inv.emiMonths}× — schedule dekhein
                        </button>
                      )}
                      {inv.paidVia && <div className="mt-1 text-xs text-muted-foreground">via {inv.paidVia}</div>}
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {inv.status !== 'Paid' && (
                          <Button size="sm" onClick={() => handleMarkPaid(inv.id)}>
                            Mark Paid
                          </Button>
                        )}
                        {inv.status !== 'Paid' && (
                          <Button variant="outline" size="sm" onClick={() => handlePaymentLink(inv)}>
                            <Link2 className="h-4 w-4" /> Payment Link
                          </Button>
                        )}
                        {inv.status !== 'Paid' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmDelete(inv)}
                            className="text-destructive hover:text-destructive"
                            title="Delete invoice"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="px-4 pb-4"><Pagination {...pg} /></div>
          </div>
        </Card>
      )}

      {/* Delete confirm */}
      <Modal
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title="Delete this invoice?"
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmDelete(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => handleDelete(confirmDelete.id)}>
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">
          This invoice will be removed permanently. Paid invoices cannot be deleted — they are financial records.
        </p>
      </Modal>

      {/* New Invoice Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create Invoice"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreate}>Save Invoice</Button>
          </>
        }
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Patient</label>
            <Select value={patientId} onChange={(e) => setPatientId(e.target.value)} required>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.phone})
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Dentist (payout ke liye, optional)</label>
            <Select value={dentistId} onChange={(e) => setDentistId(e.target.value)}>
              <option value="">Koi dentist nahi (unattributed)</option>
              {dentists.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </Select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Items / Description</label>
            <Input
              value={items}
              onChange={(e) => setItems(e.target.value)}
              placeholder="e.g. Fillings (2) + consultation"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Amount (₹)</label>
            <Input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="2940"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Date</label>
            <Input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Status</label>
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="Pending">Pending</option>
              <option value="Paid">Paid</option>
              <option value="Overdue">Overdue</option>
            </Select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Payment plan</label>
            <Select value={paymentPlan} onChange={(e) => setPaymentPlan(e.target.value)}>
              <option value="Full">Full payment</option>
              <option value="EMI">EMI / staged (kishton me)</option>
            </Select>
          </div>

          {paymentPlan === 'EMI' && (
            <div>
              <label className="block text-sm font-medium mb-1">Kitni kishten?</label>
              <Select value={emiMonths} onChange={(e) => setEmiMonths(e.target.value)}>
                {[2, 3, 4, 6, 9, 12].map((m) => <option key={m} value={m}>{m} kishten</option>)}
              </Select>
              <p className="mt-1 text-xs text-muted-foreground">Schedule sirf amount ko barabar baantta hai — koi charge system nahi jodta. Terms clinic khud tay karega.</p>
            </div>
          )}
        </form>
      </Modal>

      {/* EMI schedule modal */}
      <Modal open={!!scheduleFor} onClose={() => setScheduleFor(null)} title={`EMI Schedule — ${scheduleFor ? (scheduleFor.number || scheduleFor.id) : ''}`}
        footer={<Button variant="outline" onClick={() => setScheduleFor(null)}>Close</Button>}>
        {scheduleFor && (
          <div className="space-y-2">
            {(scheduleFor.emiSchedule || []).map((s) => (
              <div key={s.n} className="flex items-center justify-between rounded-lg bg-muted p-3 text-sm">
                <span>Kisht {s.n} · {formatDate(s.dueDate)}</span>
                <span className="font-semibold">{formatINR(s.amount)}</span>
                <Badge variant={statusVariant(s.status)}>{s.status}</Badge>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">Ye sirf plan hai — har kisht ka payment clinic alag se record karega.</p>
          </div>
        )}
      </Modal>
      {toastEl}
    </div>
  );
}
