import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import {
  Card, Input, PageHeader, StatCard,
  EmptyState, LoadingSkeleton, ErrorState
} from '../../components/ui';
import { formatINR, todayISO } from '../../lib/utils';
import { Wallet, Receipt, Users } from 'lucide-react';

// Consultant Payouts — per-dentist monthly collection × admin-set share %
// (big-rounds 2026-11-30). Calculation report only: the clinic pays outside
// the system. Invoices without a dentist stay "unattributed" — never guessed.
export default function Payouts() {
  const [month, setMonth] = useState(todayISO().slice(0, 7));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const fetchData = async (m) => {
    try {
      setLoading(true); setLoadError('');
      const res = await api.get(`/payouts?month=${m}`);
      setData(res);
    } catch (err) {
      setLoadError(err.message || 'Payouts load nahi hue.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(month); }, [month]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Consultant Payouts"
        subtitle="Har dentist ka mahina-bhar collection aur uska share — hisaab sirf, payment clinic khud karega"
        actions={
          <Input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="w-44"
            aria-label="Month"
          />
        }
      />

      {loadError && <ErrorState message={loadError} onRetry={() => fetchData(month)} retryLabel="Dobara load karo" />}

      {loading ? (
        <LoadingSkeleton rows={3} />
      ) : !data ? (
        <EmptyState title="Data nahi mila" subtitle="Mahina badal kar dekho." />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Total collected (paid)" value={formatINR(data.totalCollected)} sub={`Month ${data.month}`} icon={Receipt} />
            <StatCard label="Total payout (share)" value={formatINR(data.totalPayout)} sub="Jinka share % set hai, sirf unka" icon={Wallet} />
            <StatCard label="Unattributed" value={formatINR(data.unattributed.collected)} sub={`${data.unattributed.paidInvoices} paid invoices bina dentist ke`} icon={Users} />
          </div>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b text-left text-muted-foreground">
                  <tr>
                    <th className="p-4 font-medium">Dentist</th>
                    <th className="p-4 font-medium">Appointments</th>
                    <th className="p-4 font-medium">Completed</th>
                    <th className="p-4 font-medium">Paid invoices</th>
                    <th className="p-4 font-medium">Collected</th>
                    <th className="p-4 font-medium">Share %</th>
                    <th className="p-4 font-medium">Payout</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.dentistId} className="border-b last:border-0 hover:bg-muted/50">
                      <td className="p-4">
                        <p className="font-medium">{r.dentistName}</p>
                        {r.specialty && <p className="text-xs text-muted-foreground">{r.specialty}</p>}
                      </td>
                      <td className="p-4">{r.appointments}</td>
                      <td className="p-4">{r.completed}</td>
                      <td className="p-4">{r.paidInvoices}</td>
                      <td className="p-4 font-semibold">{formatINR(r.collected)}</td>
                      <td className="p-4">{r.sharePercent === null ? <span className="text-muted-foreground">Not set</span> : `${r.sharePercent}%`}</td>
                      <td className="p-4 font-semibold">{r.payout === null ? <span className="text-muted-foreground">—</span> : formatINR(r.payout)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <p className="text-xs text-muted-foreground">
            Kaise gina jata hai: Collected = is mahine ke Paid invoices jinke upar us dentist ka naam hai (invoice banate waqt Dentist chuno).
            Payout = Collected × Share % (Dentists page par admin set karta hai). Bina dentist wale paid invoices "Unattributed" me dikhte hain —
            system khud kisi ko assign nahi karta. Ye report hai, payment nahi — paisa clinic apne tareeke se dega.
          </p>
        </>
      )}
    </div>
  );
}
