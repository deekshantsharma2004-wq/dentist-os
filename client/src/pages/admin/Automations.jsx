import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import {
  Button,
  Card,
  CardContent,
  Input,
  Select,
  Modal,
  PageHeader,
  EmptyState,
  ErrorState,
  useToast,
  ConfirmModal,
} from '../../components/ui';
import { formatDate } from '../../lib/utils';
import { Zap, Plus, Trash2, Play, Check, X } from 'lucide-react';

export default function Automations() {
  const [automations, setAutomations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const { showToast, toastEl } = useToast();
  const [confirmDel, setConfirmDel] = useState(null);
  const [openModal, setOpenModal] = useState(false);

  // New automation state
  const [formData, setFormData] = useState({
    name: '',
    trigger: '',
    action: '',
    active: true
  });
  const [submitting, setSubmitting] = useState(false);
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState(null);
  const [runError, setRunError] = useState('');
  const [drafts, setDrafts] = useState([]);
  const [draftEdits, setDraftEdits] = useState({});
  const [draftError, setDraftError] = useState('');

  const fetchAutomations = async () => {
    try {
      setLoading(true); setLoadError('');
      const data = await api.get('/automations');
      setAutomations(data || []);
    } catch (err) {
      console.error('Error fetching automations:', err);
      setLoadError('Automations load nahi hue.');
    } finally {
      setLoading(false);
    }
  };

  const fetchDrafts = async () => {
    try {
      const data = await api.get('/bot/drafts?status=pending');
      setDrafts(data || []);
    } catch (err) {
      setDraftError(err.message || 'Could not load approval queue.');
    }
  };

  useEffect(() => {
    fetchAutomations();
    fetchDrafts();
  }, []);

  const handleRun = async (dryRun) => {
    try {
      setRunning(true);
      setRunError('');
      const data = await api.post('/jobs/run', { type: 'automations', dryRun, limit: 50 });
      setRunResult(data);
      fetchAutomations();
      fetchDrafts();
    } catch (err) {
      setRunError(err.message || 'Automation run failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleApprove = async (draft) => {
    try {
      setDraftError('');
      await api.post(`/bot/drafts/${draft.id}/approve`, { editedText: draftEdits[draft.id] || '' });
      fetchDrafts();
    } catch (err) {
      setDraftError(err.message || 'Approve failed — nothing was sent.');
      fetchDrafts();
    }
  };

  const handleReject = async (draft) => {
    try {
      setDraftError('');
      await api.post(`/bot/drafts/${draft.id}/reject`, {});
      fetchDrafts();
    } catch (err) {
      setDraftError(err.message || 'Reject failed.');
    }
  };

  const activeCount = automations.filter((a) => a.active).length;
  const totalCount = automations.length;

  const handleToggleActive = async (item) => {
    try {
      const updated = { ...item, active: !item.active };
      await api.put(`/automations/${item.id}`, updated);
      setAutomations((prev) =>
        prev.map((a) => (a.id === item.id ? { ...a, active: !a.active } : a))
      );
    } catch (err) {
      console.error('Error toggling automation:', err);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) return;
    try {
      setSubmitting(true);
      await api.post('/automations', {
        ...formData,
        executions: 0,
        lastRun: 'Never'
      });
      setOpenModal(false);
      setFormData({ name: '', trigger: '', action: '', active: true });
      fetchAutomations();
    } catch (err) {
      console.error('Error creating automation:', err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = (item) => setConfirmDel(item);

  const doDelete = async () => {
    if (!confirmDel) return;
    try {
      await api.del(`/automations/${confirmDel.id}`);
      showToast('Automation rule deleted');
      setConfirmDel(null);
      fetchAutomations();
    } catch (err) {
      setLoadError(err.message || 'Delete nahi hua.');
      setConfirmDel(null);
    }
  };

  return (
    <div className="space-y-6">
      {loadError && <ErrorState message={loadError} onRetry={fetchAutomations} retryLabel="Dobara load karo" />}
      <PageHeader
        title="Automations"
        subtitle={`${totalCount} rules • ${activeCount} active`}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => handleRun(true)} disabled={running}>
              {running ? 'Running...' : 'Preview (dry run)'}
            </Button>
            <Button onClick={() => handleRun(false)} disabled={running}>
              <Play className="h-4 w-4 mr-2" />
              Run now
            </Button>
            <Button onClick={() => setOpenModal(true)}>
              <Plus className="h-4 w-4 mr-2" />
              Add Automation
            </Button>
          </div>
        }
      />

      <Card>
        <CardContent className="p-4 space-y-2">
          <p className="text-sm text-muted-foreground">
            Rules are approval-gated: most rules only create a draft below — nothing goes to a patient until you approve it.
            Without Meta WhatsApp credentials, sends are honestly skipped (never faked).
          </p>
          {runError && <p className="text-sm text-destructive">{runError}</p>}
          {runResult && (
            <p className="text-sm">
              Run {runResult.job?.dryRun ? '(preview)' : ''}: planned {runResult.totals?.planned || 0}, sent {runResult.totals?.sent || 0},
              drafts {runResult.totals?.drafts || 0}, tasks {runResult.totals?.tasks || 0}, skipped {runResult.totals?.skipped || 0}, failed {runResult.totals?.failed || 0}
              {runResult.simulated ? ' (demo: simulated)' : ''}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4 space-y-3">
          <h3 className="font-semibold">Approval queue — bot drafts ({drafts.length} pending)</h3>
          {draftError && <p className="text-sm text-destructive">{draftError}</p>}
          {drafts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No drafts waiting. Run automations or wait for a patient message.</p>
          ) : drafts.map((d) => (
            <div key={d.id} className="border rounded-lg p-3 space-y-2">
              <div className="text-xs text-muted-foreground">
                {d.flow} · {d.phone}{d.escalate ? ' · ESCALATED to human (medical)' : ''} · via {d.source}
              </div>
              {d.inbound && <p className="text-sm">Patient: {d.inbound}</p>}
              <textarea
                className="w-full border rounded p-2 text-sm"
                rows={3}
                value={draftEdits[d.id] !== undefined ? draftEdits[d.id] : (d.draftText || '')}
                onChange={(e) => setDraftEdits((prev) => ({ ...prev, [d.id]: e.target.value }))}
              />
              <div className="flex gap-2">
                <Button size="sm" onClick={() => handleApprove(d)}><Check className="h-4 w-4 mr-1" />Approve &amp; send</Button>
                <Button size="sm" variant="outline" onClick={() => handleReject(d)}><X className="h-4 w-4 mr-1" />Reject</Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-center text-muted-foreground">Loading automations...</div>
          ) : automations.length === 0 ? (
            <EmptyState title="No automations configured" subtitle="Add rules to automate SMS, WhatsApp, and reminders." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground bg-muted/30">
                    <th className="p-4">Rule Name</th>
                    <th className="p-4">Trigger</th>
                    <th className="p-4">Action</th>
                    <th className="p-4">Status</th>
                    <th className="p-4">Executions</th>
                    <th className="p-4">Last Run</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {automations.map((item) => (
                    <tr key={item.id} className="hover:bg-muted/50 transition-colors">
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Zap className="h-4 w-4 text-amber-500 shrink-0" />
                          <span className="font-semibold text-foreground">{item.name}</span>
                        </div>
                      </td>
                      <td className="p-4 text-muted-foreground">{item.trigger}</td>
                      <td className="p-4 text-muted-foreground">{item.action}</td>
                      <td className="p-4">
                        <button
                          onClick={() => handleToggleActive(item)}
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                            item.active
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-muted text-muted-foreground hover:bg-muted/80'
                          }`}
                        >
                          {item.active ? 'Active' : 'Paused'}
                        </button>
                      </td>
                      <td className="p-4 font-semibold">
                        {(item.executions || 0).toLocaleString('en-IN')} runs
                      </td>
                      <td className="p-4 text-muted-foreground text-xs">
                        {formatDate(item.lastRun)}
                      </td>
                      <td className="p-4 text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 w-8 p-0 text-destructive hover:bg-destructive/10"
                          onClick={() => handleDelete(item)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Automation Modal */}
      <Modal
        open={openModal}
        onClose={() => setOpenModal(false)}
        title="Add Automation Rule"
        footer={
          <>
            <Button variant="outline" onClick={() => setOpenModal(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Automation'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">
              Rule Name
            </label>
            <Input
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="e.g. Appointment Reminder (SMS)"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">
              Trigger Event
            </label>
            <Input
              value={formData.trigger}
              onChange={(e) => setFormData({ ...formData, trigger: e.target.value })}
              placeholder="e.g. 24 hours before appointment"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">
              Action
            </label>
            <Input
              value={formData.action}
              onChange={(e) => setFormData({ ...formData, action: e.target.value })}
              placeholder="e.g. Send SMS reminder"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">
              Initial Status
            </label>
            <Select
              value={formData.active ? 'true' : 'false'}
              onChange={(e) =>
                setFormData({ ...formData, active: e.target.value === 'true' })
              }
            >
              <option value="true">Active</option>
              <option value="false">Paused</option>
            </Select>
          </div>
        </form>
      </Modal>
      <ConfirmModal open={!!confirmDel} onClose={() => setConfirmDel(null)} title="Delete automation rule?"
        message="Ye rule band ho jayegi aur dobara nahi chalegi."
        confirmLabel="Delete" onConfirm={doDelete} />
      {toastEl}
    </div>
  );
}
