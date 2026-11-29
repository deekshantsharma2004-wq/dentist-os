import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import {
  Button, Card, Input, Select, Modal, PageHeader,
  EmptyState, LoadingSkeleton, ErrorState, useToast, ConfirmModal
} from '../../components/ui';
import { formatDate, todayISO } from '../../lib/utils';
import { fileToDataUrl } from '../../lib/imageUpload';
import { getSession } from '../../lib/auth';
import { Upload, Trash2, ScanLine } from 'lucide-react';

// X-Ray Vault — patient-wise X-ray/photo STORAGE only (big-rounds 2026-11-30).
// The system never reads or diagnoses an image. Diagnosis is the dentist's job.
export default function XrayVault() {
  const role = getSession()?.staff?.role || 'admin';
  const canDelete = role === 'admin' || role === 'super';
  const [patients, setPatients] = useState([]);
  const [patientId, setPatientId] = useState('');
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const { showToast, toastEl } = useToast();
  const [viewing, setViewing] = useState(null);
  const [confirmDel, setConfirmDel] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({ date: todayISO(), tooth: '', note: '', imageUrl: '' });
  const [fileName, setFileName] = useState('');
  const [pendingData, setPendingData] = useState('');

  const fetchImages = async (pid) => {
    if (!pid) { setImages([]); setLoading(false); return; }
    try {
      setLoading(true); setLoadError('');
      const rows = await api.get(`/xrayImages?patientId=${pid}`);
      setImages(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setLoadError(err.message || 'X-rays load nahi hue.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    api.get('/patients')
      .then((data) => {
        const list = data || [];
        setPatients(list);
        if (list.length) setPatientId(String(list[0].id));
        else setLoading(false);
      })
      .catch((err) => { setLoadError(err.message || 'Patients load nahi hue.'); setLoading(false); });
  }, []);

  useEffect(() => { if (patientId) fetchImages(patientId); }, [patientId]);

  const onFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setFormError('');
    try {
      const dataUrl = await fileToDataUrl(file);
      setPendingData(dataUrl);
      setFileName(file.name);
    } catch (err) {
      setFormError(err.message || 'Image process nahi hui.');
    }
  };

  const handleSave = async () => {
    setFormError('');
    if (!pendingData && !form.imageUrl.trim()) {
      setFormError('Pehle image file select karo ya image URL do.');
      return;
    }
    try {
      setUploading(true);
      await api.post('/xrayImages', {
        patientId: Number(patientId),
        date: form.date || todayISO(),
        tooth: form.tooth.trim(),
        note: form.note.trim(),
        ...(pendingData ? { imageData: pendingData } : { imageUrl: form.imageUrl.trim() })
      });
      showToast('X-ray saved');
      setPendingData(''); setFileName('');
      setForm({ date: todayISO(), tooth: '', note: '', imageUrl: '' });
      fetchImages(patientId);
    } catch (err) {
      setFormError(err.message || 'Save nahi hua.');
    } finally {
      setUploading(false);
    }
  };

  const doDelete = async () => {
    if (!confirmDel) return;
    try {
      await api.del(`/xrayImages/${confirmDel.id}`);
      showToast('X-ray removed (record audit me rahega)');
      setConfirmDel(null);
      fetchImages(patientId);
    } catch (err) {
      setLoadError(err.message || 'Delete nahi hua.');
      setConfirmDel(null);
    }
  };

  const patient = patients.find((p) => String(p.id) === String(patientId));

  return (
    <div className="space-y-6">
      <PageHeader
        title="X-Ray Vault"
        subtitle="Patient-wise X-ray aur photo storage — sirf store, koi diagnosis nahi"
      />

      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
        Ye sirf photo/X-ray store hai. System image ko padhta ya diagnose nahi karta — ilaaj ka faisla hamesha dentist karega.
      </div>

      {loadError && <ErrorState message={loadError} onRetry={() => fetchImages(patientId)} retryLabel="Dobara load karo" />}

      <Card className="p-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium mb-1">Patient</label>
            <Select value={patientId} onChange={(e) => setPatientId(e.target.value)}>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({p.phone})</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Date</label>
            <Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium mb-1">Tooth (optional, FDI number)</label>
            <Input value={form.tooth} onChange={(e) => setForm({ ...form, tooth: e.target.value })} placeholder="e.g. 36" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Note (optional)</label>
            <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="e.g. IOPA, left lower molar" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md border border-input bg-card px-4 text-sm font-medium hover:bg-muted">
            <Upload className="h-4 w-4" /> {fileName || 'Image file select karo'}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onFile} />
          </label>
          <span className="text-xs text-muted-foreground">ya</span>
          <Input
            className="w-64"
            value={form.imageUrl}
            onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
            placeholder="Image URL (https://…)"
          />
          <Button onClick={handleSave} disabled={uploading || !patientId}>
            {uploading ? 'Saving…' : 'Save X-Ray'}
          </Button>
        </div>
        {pendingData && (
          <div className="flex items-center gap-3">
            <img src={pendingData} alt="Selected X-ray preview" className="h-20 w-20 rounded-md border object-cover" />
            <p className="text-xs text-muted-foreground">Preview — Save dabane par {patient ? patient.name : 'patient'} ke record me judega.</p>
          </div>
        )}
        {formError && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{formError}</p>}
      </Card>

      {loading ? (
        <LoadingSkeleton rows={2} />
      ) : images.length === 0 ? (
        <EmptyState
          title="Is patient ka koi X-ray nahi hai"
          subtitle="Upar se pehli image upload karo — wo isi patient ke record me rahegi."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {images.map((img) => (
            <Card key={img.id} className="overflow-hidden">
              <button type="button" className="block w-full" onClick={() => setViewing(img)} title="Bada dekhein">
                <img
                  src={img.imageData || img.imageUrl}
                  alt={`X-ray ${formatDate(img.date)}${img.tooth ? ` tooth ${img.tooth}` : ''}`}
                  className="aspect-[4/3] w-full object-cover"
                  loading="lazy"
                />
              </button>
              <div className="flex items-start justify-between gap-2 p-3">
                <div className="text-sm">
                  <p className="font-medium">{formatDate(img.date)}{img.tooth ? ` · Tooth ${img.tooth}` : ''}</p>
                  {img.note && <p className="text-xs text-muted-foreground">{img.note}</p>}
                </div>
                {canDelete && (
                  <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setConfirmDel(img)} title="Delete X-ray">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing ? `X-Ray — ${formatDate(viewing.date)}${viewing.tooth ? ` · Tooth ${viewing.tooth}` : ''}` : ''}
        footer={<Button variant="outline" onClick={() => setViewing(null)}>Close</Button>}>
        {viewing && (
          <div className="space-y-3">
            <img src={viewing.imageData || viewing.imageUrl} alt="X-ray full view" className="w-full rounded-md border" />
            {viewing.note && <p className="text-sm text-muted-foreground">{viewing.note}</p>}
            <p className="flex items-center gap-2 text-xs text-muted-foreground"><ScanLine className="h-4 w-4" /> Sirf storage hai — reading/diagnosis dentist karega.</p>
          </div>
        )}
      </Modal>

      <ConfirmModal open={!!confirmDel} onClose={() => setConfirmDel(null)} title="Delete X-ray?"
        message="Ye clinical record soft-delete hoga — list se hatega, audit me rahega."
        confirmLabel="Delete" onConfirm={doDelete} />
      {toastEl}
    </div>
  );
}
