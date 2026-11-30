import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { Card, Badge, PageHeader, Button, EmptyState,
  ErrorState,
  useToast,
  ConfirmModal,
} from '../../components/ui';
import { formatDate } from '../../lib/utils';
import { AlertTriangle, Trash2 } from 'lucide-react';

export default function IntakeAdmin() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const { showToast, toastEl } = useToast();

  useEffect(() => {
    (async () => {
      try {
        const data = await api.get('/intakeSubmissions');
        setItems([...(data || [])].reverse());
      } catch (err) {
        console.error('Failed to load intake submissions:', err);
      setLoadError('Intake forms load nahi hue.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const deleteSubmission = async (x) => {
    try {
      await api.del(`/intakeSubmissions/${x.id}`);
      setItems((prev) => prev.filter((i) => i.id !== x.id));
      showToast('Intake form delete ho gaya');
    } catch (err) { setLoadError(err.message || 'Delete nahi hua.'); }
  };

  const convertToPatient = async (x) => {
    try {
      await api.post('/patients', { name: x.name, phone: x.phone, email: x.email || '', age: x.age || null, gender: x.gender || '', allergies: x.allergies || '', medicalHistory: x.medicalHistory || '', notes: x.chiefComplaint ? `Intake: ${x.chiefComplaint}` : '', status: 'Active' });
      await api.put(`/intakeSubmissions/${x.id}`, { status: 'Converted to patient' });
      showToast('Patient record ban gaya');
      const data = await api.get('/intakeSubmissions');
      setItems([...(data || [])].reverse());
    } catch (err) { setLoadError(err.message || 'Convert nahi hua.'); }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Intake Forms" subtitle="Visit se pehle patient ne online jo details bhari hain" />
      {loadError && <ErrorState message={loadError} onRetry={() => window.location.reload()} retryLabel="Dobara load karo" />}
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
              <div className="mt-3 flex gap-2">
                {x.status !== 'Converted to patient' && <Button size="sm" onClick={() => convertToPatient(x)}>Convert to Patient</Button>}
                <Button size="sm" variant="outline" aria-label="Delete intake form" onClick={() => deleteSubmission(x)}><Trash2 className="h-3.5 w-3.5" /></Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      {toastEl}
    </div>
  );
}
