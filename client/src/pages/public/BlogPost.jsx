import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/utils';
import { Button, Badge, LoadingSkeleton } from '../../components/ui';
import { usePageMeta } from '../../lib/seo';
import { CalendarDays, User, ArrowLeft, Info } from 'lucide-react';

// Safe plain-text renderer: paragraphs, "## " headings, "- " bullets.
// No HTML is ever injected — article text renders as React text only.
// Inline links: [text](/blog/slug) or [text](#/book) render as React <Link>/a — never raw HTML.
function renderInline(text) {
  const parts = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0, m, k = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const href = m[2];
    // Scheme allowlist: only http(s)/mailto/tel external links render as
    // anchors; anything else (javascript:, data:, vbscript:, //host) is text.
    if (!/^(https?:|mailto:|tel:)/i.test(href) && !href.startsWith('/') && !href.startsWith('#/')) parts.push(m[1]);
    else if (href.startsWith('/')) parts.push(<Link key={k++} to={href} className="font-medium text-primary underline">{m[1]}</Link>);
    else if (href.startsWith('#/')) parts.push(<Link key={k++} to={href.slice(1)} className="font-medium text-primary underline">{m[1]}</Link>);
    else parts.push(<a key={k++} href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline">{m[1]}</a>);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts.length ? parts : text;
}
function renderBody(body) {
  const blocks = [];
  let list = null;
  const flushList = () => { if (list) { blocks.push({ type: 'list', items: list }); list = null; } };
  String(body || '').split('\n').forEach((raw) => {
    const line = raw.trim();
    if (!line) { flushList(); return; }
    if (line.startsWith('## ')) { flushList(); blocks.push({ type: 'h2', text: line.slice(3) }); return; }
    if (line.startsWith('- ')) { (list = list || []).push(line.slice(2)); return; }
    flushList();
    blocks.push({ type: 'p', text: line });
  });
  flushList();
  return blocks;
}

export default function BlogPost() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [post, setPost] = useState(null);
  const [state, setState] = useState('loading'); // loading | ok | notfound

  usePageMeta({
    title: post?.title || 'Article',
    description: post?.excerpt || 'Dental health article from SmileCraft Dental Clinic, Bengaluru.',
    path: `#/blog/${slug || ''}`
  });

  useEffect(() => {
    let isMounted = true;
    setState('loading');
    api.get(`/blogPosts/${slug}`)
      .then((data) => { if (isMounted) { setPost(data); setState('ok'); } })
      .catch(() => { if (isMounted) setState('notfound'); });
    return () => { isMounted = false; };
  }, [slug]);

  // Article JSON-LD (GEO/AEO) — injected only for a real published article
  useEffect(() => {
    if (!post) return;
    const el = document.createElement('script');
    el.type = 'application/ld+json';
    el.dataset.blogArticle = '1';
    el.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: post.title,
      description: post.excerpt,
      author: { '@type': 'Organization', name: post.author || 'SmileCraft Dental Clinic' },
      publisher: { '@type': 'Organization', name: 'SmileCraft Dental Clinic' },
      datePublished: post.publishedAt || post.createdAt,
      dateModified: post.updatedAt || post.publishedAt || post.createdAt,
      mainEntityOfPage: `https://deekshantsharma2004-wq.github.io/dentist-os/#/blog/${post.slug}`
    });
    document.head.appendChild(el);
    return () => { el.remove(); };
  }, [post]);

  if (state === 'loading') {
    return <div className="mx-auto max-w-3xl px-4 py-8"><LoadingSkeleton rows={4} /></div>;
  }
  if (state === 'notfound' || !post) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold">Article nahi mila</h1>
        <p className="text-sm text-muted-foreground">Ye article ya to publish nahi hua hai, ya link galat hai.</p>
        <Button onClick={() => navigate('/blog')}>Saare articles dekhein</Button>
      </div>
    );
  }

  const blocks = renderBody(post.body);
  return (
    <article className="mx-auto max-w-3xl px-4 py-6 space-y-5">
      <Link to="/blog" className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-primary">
        <ArrowLeft className="h-4 w-4" /> Saare articles
      </Link>

      <header className="space-y-3">
        <h1 className="text-2xl md:text-3xl font-bold leading-tight">{post.title}</h1>
        {post.coverImage && <img src={post.coverImage} alt={post.title} className="mt-4 w-full rounded-lg object-cover" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1"><User className="h-3.5 w-3.5" /> {post.author || 'Clinic Team'}</span>
          {post.publishedAt && (
            <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" /> {formatDate(post.publishedAt)}</span>
          )}
          {Array.isArray(post.tags) && post.tags.map((t) => <Badge key={t} variant="secondary">{t}</Badge>)}
        </div>
        {post.excerpt && <p className="text-base text-muted-foreground">{post.excerpt}</p>}
      </header>

      <div className="space-y-4 text-[15px] leading-relaxed">
        {blocks.map((b, i) => {
          if (b.type === 'h2') return <h2 key={i} className="pt-2 text-lg font-bold">{renderInline(b.text)}</h2>;
          if (b.type === 'list') return (
            <ul key={i} className="list-disc space-y-1.5 pl-5">
              {b.items.map((item, j) => <li key={j}>{renderInline(item)}</li>)}
            </ul>
          );
          return <p key={i}>{renderInline(b.text)}</p>;
        })}
      </div>

      <div className="flex items-start gap-2 rounded-lg border bg-muted/30 p-4 text-sm text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <p>
          <strong className="text-foreground">Dhyaan dein:</strong> Ye article sirf aam jaankari ke liye hai — ye kisi ilaaj ki salah nahi hai.
          Aapke daanton ke liye sahi ilaaj kya hoga, ye jaanch ke baad dentist hi bata sakta hai. Koi bhi ilaaj ka result pehle se pakka nahi kaha ja sakta.
        </p>
      </div>

      <div className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm">
          {post.serviceName
            ? <>Is topic se juda ilaaj: <strong>{post.serviceName}</strong> — price pehle se saaf dikhaya jata hai.</>
            : 'Apne daanton ki jaanch ke liye appointment book karein — price pehle se saaf dikhaya jata hai.'}
        </p>
        <div className="flex gap-2">
          {post.serviceName && (
            <Button variant="outline" onClick={() => navigate(`/book?service=${encodeURIComponent(post.serviceName)}`)}>
              {post.serviceName} Book Karein
            </Button>
          )}
          <Button onClick={() => navigate('/book')}>Book Now</Button>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        <Link to="/services" className="hover:text-primary underline">Saari services aur unki prices dekhein</Link>
        {' · '}
        <Link to="/contact" className="hover:text-primary underline">Clinic se sampark karein</Link>
      </p>
    </article>
  );
}
