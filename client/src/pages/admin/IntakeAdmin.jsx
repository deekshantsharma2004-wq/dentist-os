import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { Card, Badge, PageHeader, EmptyState } from '../../components/ui';
import { formatDate } from '../../lib/utils';
import { AlertTriangle } from 'lucide-react';

export default function IntakeAdmin() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const data = await api.get('/intakeSubmissions');
        setItems([...(data || [])].reverse());
      } catch (err) {
        console.error('Failed to load intake submissions:', err);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader title="Intake Forms" subtitle="Visit se pehle patient ne online jo details bhari hain" />
      {loading ? (
        <div className="py-8 text-center text-muted-foreground">Loading…</div>
      ) : items.length === 0 ? (
        <EmptyState title="Abhi koi intake form nahi aaya" subtitle="Patient public site ke Intake page se form bharega to yahan dikhega." />
      ) : (
        <div className="space-y-4">
          {items.map((x) => (
            <Card key={x.id} className="p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{x.name}</span>
                <span className="text-sm text-muted-foreground">{x.phone}</span>
                {x.age ? <span className="text-sm text-muted-foreground">Age {x.age}</span> : null}
                {x.gender ? <span className="text-sm text-muted-foreground">{x.gender}</span> : null}
                <Badge>{x.status || 'New'}</Badge>
                <span className="ml-auto text-xs text-muted-foreground">{x.createdAt ? formatDate(String(x.createdAt).slice(0, 10)) : ''}</span>
              </div>
              {x.allergies && (
                <div className="mt-3 flex items-start gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span><strong>Allergies:</strong> {x.allergies}</span>
                </div>
              )}
              {x.chiefComplaint && <p className="mt-3 text-sm"><strong>Problem:</strong> {x.chiefComplaint}</p>}
              {x.medicalHistory && <p className="mt-2 text-sm"><strong>Medical history:</strong> {x.medicalHistory}</p>}
              {x.email && <p className="mt-2 text-sm text-muted-foreground">{x.email}</p>}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
