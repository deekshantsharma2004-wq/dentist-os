import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Textarea,
  PageHeader,
  ErrorState,
  useToast,
  ConfirmModal,
} from '../../components/ui';
import { CheckCircle2, Globe, Sparkles, Plus, Trash2, ArrowUp, ArrowDown } from 'lucide-react';

export default function WebsiteMgr() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const { showToast, toastEl } = useToast();
  const [publishing, setPublishing] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);

  const [settings, setSettings] = useState({
    heroTitle: 'Dental care, explained clearly before you book',
    heroSubtitle: 'Expert dentistry in Bengaluru with state-of-the-art technology and compassionate care.',
    tagline: 'SmileCraft Dental Clinic — Indiranagar, Bengaluru',
    showServices: true,
    showTeam: true,
    showTestimonials: true,
    showContact: true,
    showGallery: true,
    showWhyChoose: true,
    showFaq: true,
    showStats: true,
    showOfferBanner: false,
    faqs: []
  });

  useEffect(() => {
    async function loadSettings() {
      try {
        setLoading(true); setLoadError('');
        const data = await api.get('/settings/mine');
        if (data) {
          setSettings({
            heroTitle: data.heroTitle || 'Dental care, explained clearly before you book',
            heroSubtitle: data.heroSubtitle || 'Expert dentistry in Bengaluru with state-of-the-art technology and compassionate care.',
            tagline: data.tagline || 'SmileCraft Dental Clinic — Indiranagar, Bengaluru',
            showServices: data.showServices ?? true,
            showTeam: data.showTeam ?? true,
            showTestimonials: data.showTestimonials ?? true,
            showContact: data.showContact ?? true,
            showGallery: data.showGallery ?? true,
            showWhyChoose: data.showWhyChoose ?? true,
            showFaq: data.showFaq ?? true,
            showStats: data.showStats ?? true,
            showOfferBanner: data.showOfferBanner ?? false,
            faqs: Array.isArray(data.faqs) ? data.faqs : [],
            ...data
          });
        }
      } catch (err) {
        console.error('Error loading settings for website manager:', err);
      setLoadError('Website settings load nahi hue.');
      } finally {
        setLoading(false);
      }
    }
    loadSettings();
  }, []);

  const handlePublish = async (e) => {
    e?.preventDefault();
    try {
      setPublishing(true);
      await api.put('/settings', settings);
      setShowSuccess(true); showToast('Website settings published');
      setTimeout(() => setShowSuccess(false), 3000);
    } catch (err) {
      console.error('Error publishing website settings:', err);
    } finally {
      setPublishing(false);
    }
  };

  const toggleSection = (key) => {
    setSettings((prev) => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const handleFaqChange = (index, field, value) => {
    setSettings((prev) => {
      const faqs = [...(prev.faqs || [])];
      faqs[index] = { ...faqs[index], [field]: value };
      return { ...prev, faqs };
    });
  };

  const handleAddFaq = () => {
    setSettings((prev) => ({ ...prev, faqs: [...(prev.faqs || []), { q: '', a: '' }] }));
  };

  const handleRemoveFaq = (index) => {
    setSettings((prev) => ({ ...prev, faqs: (prev.faqs || []).filter((_, i) => i !== index) }));
  };

  const handleMoveFaq = (index, dir) => {
    setSettings((prev) => {
      const faqs = [...(prev.faqs || [])];
      const j = index + dir;
      if (j < 0 || j >= faqs.length) return prev;
      [faqs[index], faqs[j]] = [faqs[j], faqs[index]];
      return { ...prev, faqs };
    });
  };

  if (loading) {
    return <div className="p-8 text-center text-muted-foreground">Loading website content...</div>;
  }

  return (
    <form onSubmit={handlePublish} className="space-y-6 max-w-4xl mx-auto pb-12">
      <PageHeader
        title="Website Mgr"
        subtitle="Edit your public site content"
        actions={
          <Button type="submit" disabled={publishing}>
            <Globe className="h-4 w-4 mr-2" />
      {loadError && <ErrorState message={loadError} onRetry={() => window.location.reload()} retryLabel="Dobara load karo" />}
            {publishing ? 'Publishing...' : 'Publish Changes'}
          </Button>
        }
      />

      {showSuccess && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-4 text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <p className="text-sm font-medium">Website updated.</p>
        </div>
      )}

      {/* Hero Section Card */}
      <Card>
        <CardHeader>
          <CardTitle>Hero Header</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                Hero Title
              </label>
              <Input
                value={settings.heroTitle}
                onChange={(e) => setSettings({ ...settings, heroTitle: e.target.value })}
                placeholder="Main headline on public homepage"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                Hero Subtitle
              </label>
              <Textarea
                value={settings.heroSubtitle}
                onChange={(e) => setSettings({ ...settings, heroSubtitle: e.target.value })}
                placeholder="Supporting description under the main headline"
                rows={3}
              />
            </div>
          </div>

          {/* Live Preview Box */}
          <div className="rounded-lg border bg-gradient-to-br from-primary/5 via-background to-muted p-6 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-primary mb-2">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Live Banner Preview</span>
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-foreground">
              {settings.heroTitle || 'Your Hero Title'}
            </h2>
            <p className="text-sm text-muted-foreground max-w-2xl">
              {settings.heroSubtitle || 'Your hero subtitle description will render here on the landing page.'}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Tagline Card */}
      <Card>
        <CardHeader>
          <CardTitle>Tagline & Branding</CardTitle>
        </CardHeader>
        <CardContent>
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">
              Clinic Tagline
            </label>
            <Input
              value={settings.tagline}
              onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
              placeholder="e.g. Premium Dental Care in Bengaluru"
            />
          </div>
        </CardContent>
      </Card>

      {/* Section Visibility Toggles Card */}
      <Card>
        <CardHeader>
          <CardTitle>Public Page Sections</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { key: 'showServices', label: 'Services & Pricing' },
              { key: 'showTeam', label: 'Our Dental Team' },
              { key: 'showTestimonials', label: 'Patient Testimonials' },
              { key: 'showContact', label: 'Contact & Location' },
              { key: 'showGallery', label: 'Clinic Photo Gallery' },
              { key: 'showWhyChoose', label: 'Why Choose Us' },
              { key: 'showFaq', label: 'Questions (FAQ)' },
              { key: 'showStats', label: 'Numbers Bar (counts)' },
              { key: 'showOfferBanner', label: 'Announcement Banner' }
            ].map(({ key, label }) => {
              const isEnabled = settings[key] !== false;
              return (
                <div
                  key={key}
                  onClick={() => toggleSection(key)}
                  className={`flex items-center justify-between p-4 rounded-lg border cursor-pointer transition-colors ${
                    isEnabled ? 'bg-primary/5 border-primary/30' : 'bg-card hover:bg-muted'
                  }`}
                >
                  <span className="text-sm font-medium">{label}</span>
                  <button
                    type="button"
                    className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                      isEnabled
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {isEnabled ? 'Visible' : 'Hidden'}
                  </button>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* FAQ Editor Card */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Questions & Answers (FAQ)</CardTitle>
          <Button type="button" variant="ghost" onClick={handleAddFaq}>
            <Plus className="h-4 w-4 mr-1.5" />
            Add Question
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Shown on the homepage "Common Questions" section, in this order. Empty questions are removed on publish.
          </p>
          {(settings.faqs || []).length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">
              No questions yet. Click "Add Question" — the website shows its built-in questions until you add your own.
            </p>
          ) : (
            (settings.faqs || []).map((f, idx) => (
              <div key={idx} className="space-y-2 rounded-lg border bg-muted/20 p-3">
                <div className="flex items-center gap-2">
                  <Input
                    value={f.q}
                    onChange={(e) => handleFaqChange(idx, 'q', e.target.value)}
                    placeholder="Question patients ask"
                    className="flex-1"
                  />
                  <Button type="button" variant="ghost" size="sm" onClick={() => handleMoveFaq(idx, -1)} title="Move up">
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => handleMoveFaq(idx, 1)} title="Move down">
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:bg-destructive/10"
                    onClick={() => handleRemoveFaq(idx)}
                    title="Remove question"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <Textarea
                  value={f.a}
                  onChange={(e) => handleFaqChange(idx, 'a', e.target.value)}
                  placeholder="Simple, honest answer"
                  rows={2}
                />
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <div className="flex justify-end pt-2">
        <Button type="submit" size="lg" disabled={publishing}>
          <Globe className="h-4 w-4 mr-2" />
          {publishing ? 'Publishing...' : 'Publish Changes'}
        </Button>
      </div>
          {toastEl}
    </form>
  );
}
