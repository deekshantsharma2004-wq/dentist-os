import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { Button, Card, Badge, Input, Textarea, Select, Modal, PageHeader, StatCard, EmptyState, statusVariant, ErrorState,
  useToast,
  ConfirmModal,
} from '../../components/ui';
import { formatDate } from '../../lib/utils';
import { Plus, Trash2, PenLine, Eye, EyeOff, FileText, Globe, ShieldAlert } from 'lucide-react';

const EMPTY = { title: '', slug: '', excerpt: '', body: '', author: 'SmileCraft Dental Team', serviceName: '', tags: '', status: 'draft', coverImage: '' };

function slugify(title) {
  return String(title || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

export default function BlogAdmin() {
  const [posts, setPosts] = useState([]);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const { showToast, toastEl } = useToast();
  const [confirmDel, setConfirmDel] = useState(null);
  const [filter, setFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null); // post being edited, null = new
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchData = async () => {
    try {
      setLoading(true); setLoadError('');
      const [data, settings] = await Promise.all([
        api.get('/blogPosts'),
        api.get('/settings/mine').catch(() => null)
      ]);
      setPosts(Array.isArray(data) ? data : []);
      if (settings?.services) setServices(settings.services);
    } catch (err) {
      console.error('Failed to load blog posts:', err);
      setError('Articles load nahi hue. Dobara try karo.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const openNew = () => { setEditing(null); setForm(EMPTY); setError(''); setModalOpen(true); };
  const openEdit = (post) => {
    setEditing(post);
    setForm({
      title: post.title || '', slug: post.slug || '', excerpt: post.excerpt || '', body: post.body || '',
      author: post.author || 'SmileCraft Dental Team', serviceName: post.serviceName || '',
      tags: (post.tags || []).join(', '), status: post.status || 'draft'
    });
    setError(''); setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    const payload = {
      title: form.title.trim(),
      slug: form.slug.trim() || slugify(form.title),
      excerpt: form.excerpt.trim(),
      body: form.body,
      author: form.author.trim() || 'Clinic Team',
      serviceName: form.serviceName,
      tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
      status: form.status
    };
    try {
      if (editing) await api.put(`/blogPosts/${editing.id}`, payload);
      else await api.post('/blogPosts', payload);
      setModalOpen(false); showToast(editing ? 'Article updated' : 'Article draft saved');
      fetchData();
    } catch (err) {
      setError(err.message || 'Article save nahi hua. Dobara try karein.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (post) => {
    try {
      await api.put(`/blogPosts/${post.id}`, { status: post.status === 'published' ? 'draft' : 'published' }); showToast(post.status === 'published' ? 'Article unpublished (draft)' : 'Article published');
      fetchData();
    } catch (err) {
      setError(err.message || 'Status change nahi hua.');
    }
  };

  const handleDelete = (item) => setConfirmDel(item);

  const doDelete = async () => {
    if (!confirmDel) return;
    try {
      await api.del(`/blogPosts/${confirmDel.id}`);
      showToast('Article deleted');
      setConfirmDel(null);
      fetchData();
    } catch (err) {
      setLoadError(err.message || 'Delete nahi hua.');
      setConfirmDel(null);
    }
  };

  const published = posts.filter((p) => p.status === 'published');
  const drafts = posts.filter((p) => p.status !== 'published');
  const filtered = posts.filter((p) => filter === 'All' || (filter === 'Published' ? p.status === 'published' : p.status !== 'published'));

  return (
    <div className="space-y-6">
      {error && <ErrorState message={error} onRetry={fetchData} retryLabel="Dobara load karo" />}
      <PageHeader
        title="Blog Articles"
        subtitle="SEO/GEO/AEO articles — pehle Draft, dentist/admin approve kare tabhi Published. Kuch bhi apne-aap publish nahi hota."
        actions={<Button onClick={openNew}><Plus className="h-4 w-4" /> New Article</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Published Articles" value={published.length} sub="Public website par live" icon={Globe} />
        <StatCard label="Drafts" value={drafts.length} sub="Approve ka wait kar rahe hain" icon={FileText} />
        <StatCard label="Total Articles" value={posts.length} sub="Sab mila kar" icon={PenLine} />
      </div>

      <div className="flex items-start gap-2 rounded-lg border bg-muted/30 p-4 text-sm text-muted-foreground">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <p>
          <strong className="text-foreground">Publish gate:</strong> Article tabhi public hoga jab aap yahan Published karenge.
          Discount, coupon, % off, guarantee, painless, 100%, best/cheapest jaise daave system khud rok deta hai (advertising rules).
          Har article ke neeche "ye jaankari hai, ilaaj dentist hi batayega" wala note apne-aap lagta hai.
        </p>
      </div>

      <div className="flex gap-2">
        {['All', 'Published', 'Draft'].map((f) => (
          <Button key={f} size="sm" variant={filter === f ? 'primary' : 'outline'} onClick={() => setFilter(f)}>{f}</Button>
        ))}
      </div>

      {error && <div className="rounded-md bg-red-50 border border-red-200 p-3 text-sm text-red-600 font-medium">{error}</div>}

      {loading ? (
        <div className="text-center py-10 text-sm text-muted-foreground">Loading articles...</div>
      ) : filtered.length === 0 ? (
        <EmptyState title="Koi article nahi" description="New Article dabakar pehla draft banayein. Draft public nahi dikhega." />
      ) : (
        <div className="space-y-3">
          {filtered.map((post) => (
            <Card key={post.id} className="p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold leading-snug">{post.title}</h3>
                    <Badge variant={statusVariant(post.status === 'published' ? 'Published' : 'Draft')}>
                      {post.status === 'published' ? 'Published' : 'Draft'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground line-clamp-2">{post.excerpt}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    /blog/{post.slug} · {post.author || 'Clinic Team'}
                    {post.publishedAt ? ` · Published ${formatDate(post.publishedAt)}` : ''}
                    {post.serviceName ? ` · Service: ${post.serviceName}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => openEdit(post)}><PenLine className="h-4 w-4" /> Edit</Button>
                  <Button size="sm" variant={post.status === 'published' ? 'outline' : 'primary'} onClick={() => handleTogglePublish(post)}>
                    {post.status === 'published' ? <><EyeOff className="h-4 w-4" /> Unpublish</> : <><Eye className="h-4 w-4" /> Publish</>}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => handleDelete(post)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Article' : 'New Article'}>
        <form onSubmit={handleSave} className="space-y-4">
          {error && <div className="rounded-md bg-red-50 border border-red-200 p-3 text-sm text-red-600 font-medium">{error}</div>}
          <div className="space-y-1">
            <label className="text-sm font-medium">Title *</label>
            <Input value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Root Canal Me Dard Hota Hai Kya?" required />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Slug (link) — khali chhoda to title se ban jayega</label>
            <Input value={form.slug} onChange={(e) => set('slug', e.target.value)} placeholder={slugify(form.title) || 'article-link'} />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Short summary (Google/AI ke liye)</label>
            <Textarea rows={2} value={form.excerpt} onChange={(e) => set('excerpt', e.target.value)} placeholder="1-2 line me article ka saar — pehli line me seedha jawab" />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Article body *</label>
            <Textarea rows={12} value={form.body} onChange={(e) => set('body', e.target.value)} placeholder={'Pehli line me seedha jawab likhein.\n\n## Heading is tarah\n- Bullet point is tarah\n\nAam paragraph aise hi likhein. Koi daava (guarantee/discount/best) mat likhein.'} required />
            <p className="text-xs text-muted-foreground">Format: "## " se heading, "- " se bullet. HTML nahi chalta — text hi safe hai.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-sm font-medium">Author</label>
              <Input value={form.author} onChange={(e) => set('author', e.target.value)} />
          <Input value={form.coverImage} onChange={(e) => set('coverImage', e.target.value)} placeholder="Cover photo URL (optional)" />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Related service (booking link)</label>
              <Select value={form.serviceName} onChange={(e) => set('serviceName', e.target.value)}>
                <option value="">— None —</option>
                {services.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
              </Select>
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Tags (comma se alag)</label>
            <Input value={form.tags} onChange={(e) => set('tags', e.target.value)} placeholder="root canal, dard, ilaaj" />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Status</label>
            <Select value={form.status} onChange={(e) => set('status', e.target.value)}>
              <option value="draft">Draft — public nahi dikhega</option>
              <option value="published">Published — website par live</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving...' : (editing ? 'Save Changes' : 'Create Article')}</Button>
          </div>
        </form>
      </Modal>
      <ConfirmModal open={!!confirmDel} onClose={() => setConfirmDel(null)} title="Delete article?"
        message="Ye article wapas nahi aayega."
        confirmLabel="Delete" onConfirm={doDelete} />
      {toastEl}
    </div>
  );
}
