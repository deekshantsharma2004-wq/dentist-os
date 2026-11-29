import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { formatINR } from '../../lib/utils';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  PageHeader,
  StatCard,
  EmptyState
} from '../../components/ui';
import { CalendarCheck, UserX, Receipt, BellRing, Target, Stethoscope, Users, Star } from 'lucide-react';

// Clinic Audit / Analyze — every number below is computed by the API from this
// clinic's own records (appointments, invoices, leads, recall). Nothing here
// is estimated or invented; a zero means the records really show zero.
export default function Audit() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activity, setActivity] = useState([]);

  useEffect(() => {
    let isMounted = true;
    api.get('/audit')
      .then((d) => { if (isMounted) setData(d); })
      .catch((err) => { if (isMounted) setError(err.message || 'Could not load audit numbers.'); })
      .finally(() => { if (isMounted) setLoading(false); });
    api.get('/auditLogs')
      .then((rows) => { if (isMounted) setActivity(Array.isArray(rows) ? rows.slice(0, 25) : []); })
      .catch(() => { /* activity log is supplementary — numbers above still show */ });
    return () => { isMounted = false; };
  }, []);

  if (loading) {
    return <div className="p-8 text-center text-muted-foreground">Loading clinic numbers...</div>;
  }
  if (error || !data) {
    return (
      <div className="space-y-6">
        <PageHeader title="Clinic Audit" subtitle="Your clinic's real numbers, in one place" />
        <EmptyState title="Numbers could not load" subtitle={error || 'Please try again in a moment.'} />
      </div>
    );
  }

  const { bookings, noShow, invoices, recall, leads, topServices, patients, reviews } = data;
  const bookingDelta = bookings.thisMonth - bookings.prevMonth;
  const collectedDelta = invoices.collectedThisMonth - invoices.collectedPrevMonth;
  const deltaText = (n, money) => {
    if (n === 0) return 'same as last month';
    const sign = n > 0 ? '+' : '−';
    const v = money ? formatINR(Math.abs(n)) : Math.abs(n);
    return `${sign}${v} vs last month`;
  };

  const statusRows = Object.entries(bookings.byStatus || {}).sort((a, b) => b[1] - a[1]);
  const leadStatusRows = Object.entries(leads.byStatus || {}).sort((a, b) => b[1] - a[1]);
  const leadSourceRows = Object.entries(leads.bySource || {}).sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-6 pb-12">
      <PageHeader
        title="Clinic Audit"
        subtitle={`Real numbers from your own records · Month: ${data.month} · Updated ${data.generatedAt}`}
      />

      {/* Headline numbers */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Bookings this month"
          value={bookings.thisMonth}
          sub={`${deltaText(bookingDelta, false)} · ${bookings.upcoming} upcoming`}
          icon={CalendarCheck}
        />
        <StatCard
          label="No-shows this month"
          value={noShow.count}
          sub={noShow.finishedThisMonth
            ? `${noShow.ratePct}% of ${noShow.finishedThisMonth} finished visits`
            : 'No finished visits yet this month'}
          icon={UserX}
        />
        <StatCard
          label="Pending invoices"
          value={invoices.pendingCount}
          sub={`${formatINR(invoices.pendingAmount)} waiting to be collected`}
          icon={Receipt}
        />
        <StatCard
          label="Recall due"
          value={recall.dueNow}
          sub={`${recall.dueNext7Days} more due in next 7 days · ${recall.totalOpen} open total`}
          icon={BellRing}
        />
        <StatCard
          label="Collected this month"
          value={formatINR(invoices.collectedThisMonth)}
          sub={deltaText(collectedDelta, true)}
          icon={Receipt}
        />
        <StatCard
          label="Lead conversion"
          value={`${leads.conversionPct}%`}
          sub={`${leads.converted} of ${leads.total} leads became patients`}
          icon={Target}
        />
        <StatCard
          label="Patients"
          value={patients.total}
          sub={`${patients.active} active`}
          icon={Users}
        />
        <StatCard
          label="Reviews"
          value={reviews.published}
          sub={`${reviews.pending} waiting for your approval`}
          icon={Star}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Top services */}
        <Card>
          <CardHeader>
            <CardTitle>Top Treatments This Month</CardTitle>
          </CardHeader>
          <CardContent>
            {topServices.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">No appointments recorded this month yet.</p>
            ) : (
              <ul className="divide-y divide-border/60">
                {topServices.map((s) => (
                  <li key={s.name} className="flex min-h-[44px] items-center justify-between gap-3 py-2 text-sm">
                    <span className="inline-flex items-center gap-2">
                      <Stethoscope className="h-4 w-4 text-primary" /> {s.name}
                    </span>
                    <span className="font-semibold">{s.count} visit{s.count === 1 ? '' : 's'}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              Counted from appointment records this month (cancelled and no-show visits excluded).
            </p>
          </CardContent>
        </Card>

        {/* Bookings by status */}
        <Card>
          <CardHeader>
            <CardTitle>Bookings by Status (This Month)</CardTitle>
          </CardHeader>
          <CardContent>
            {statusRows.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">No bookings this month yet.</p>
            ) : (
              <ul className="divide-y divide-border/60">
                {statusRows.map(([status, count]) => (
                  <li key={status} className="flex min-h-[44px] items-center justify-between gap-3 py-2 text-sm">
                    <span>{status}</span>
                    <span className="font-semibold">{count}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Leads breakdown */}
        <Card>
          <CardHeader>
            <CardTitle>Leads by Status</CardTitle>
          </CardHeader>
          <CardContent>
            {leadStatusRows.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">No leads recorded yet.</p>
            ) : (
              <ul className="divide-y divide-border/60">
                {leadStatusRows.map(([status, count]) => (
                  <li key={status} className="flex min-h-[44px] items-center justify-between gap-3 py-2 text-sm">
                    <span>{status}</span>
                    <span className="font-semibold">{count}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Leads by Source</CardTitle>
          </CardHeader>
          <CardContent>
            {leadSourceRows.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">No leads recorded yet.</p>
            ) : (
              <ul className="divide-y divide-border/60">
                {leadSourceRows.map(([source, count]) => (
                  <li key={source} className="flex min-h-[44px] items-center justify-between gap-3 py-2 text-sm">
                    <span>{source}</span>
                    <span className="font-semibold">{count}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              Conversion counts leads marked "Converted" in Lead CRM. Keep lead statuses updated for honest numbers.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Activity log — who changed what (from the audit trail) */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Activity — Who Changed What</CardTitle>
        </CardHeader>
        <CardContent>
          {activity.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">No activity recorded yet. Actions in this admin panel will appear here.</p>
          ) : (
            <ul className="divide-y divide-border/60">
              {activity.map((a) => (
                <li key={a.id} className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span>
                    <span className="font-medium">{a.actorName}</span>
                    <span className="text-muted-foreground"> ({a.actorRole}) · {a.summary}</span>
                  </span>
                  <span className="text-xs text-muted-foreground">{new Date(a.at).toLocaleString('en-IN')}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        How to read this page: bookings = appointments dated this month; no-show rate = no-shows ÷ finished visits
        (completed + no-show + cancelled) this month; pending invoices = invoices still marked Pending; recall due =
        recall entries marked Due with a date up to today. All figures come straight from your clinic records.
      </p>
    </div>
  );
}
