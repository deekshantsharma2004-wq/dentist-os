import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/utils';
import { Card, Badge, LoadingSkeleton, ErrorState } from '../../components/ui';
import { Reveal } from '../../lib/motion';
import { usePageMeta } from '../../lib/seo';
import { CalendarDays, User, ArrowRight } from 'lucide-react';

export default function Blog() {
  usePageMeta({
    title: 'Dental Health Articles',
    description: 'Simple, honest dental health articles from SmileCraft Dental Clinic, Bengaluru — root canal, braces, kids dentistry and everyday tooth care explained clearly. Demo articles.',
    path: '#/blog'
  });
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    setLoadError(false);
    api.get('/blogPosts')
      .then((data) => { if (isMounted && Array.isArray(data)) setPosts(data); })
      .catch(() => { if (isMounted) setLoadError(true); })
      .finally(() => { if (isMounted) setLoading(false); });
    return () => { isMounted = false; };
  }, [attempt]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 space-y-6">
      <Reveal>
        <h1 className="text-2xl md:text-3xl font-bold">Dental Health Articles</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Daanton ki sehat par simple, saaf jaankari — koi bada daava nahi. Ye articles sirf jaankari ke liye hain; ilaaj ka faisla hamesha jaanch ke baad dentist hi karta hai.
        </p>
      </Reveal>

      {loading ? (
        <LoadingSkeleton rows={3} />
      ) : loadError ? (
        <ErrorState title="Articles could not load" onRetry={() => setAttempt((a) => a + 1)} retryLabel="Reload articles" />
      ) : posts.length === 0 ? (
        <div className="text-center py-10 text-sm text-muted-foreground">
          Abhi koi article publish nahi hua hai. Jaldi hi naye articles aayenge.
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 md:grid-cols-3">
          {posts.map((post, index) => (
            <Reveal key={post.id} delay={index * 60}>
              <Card className="hover-lift flex h-full flex-col overflow-hidden">
                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      {post.publishedAt && (
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="h-3.5 w-3.5" /> {formatDate(post.publishedAt)}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <User className="h-3.5 w-3.5" /> {post.author || 'Clinic Team'}
                      </span>
                    </div>
                    <h2 className="mt-2 font-bold text-lg leading-snug">{post.title}</h2>
                    <p className="mt-1 text-sm text-muted-foreground line-clamp-3">{post.excerpt}</p>
                    {Array.isArray(post.tags) && post.tags.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {post.tags.map((t) => (
                          <Badge key={t} variant="secondary">{t}</Badge>
                        ))}
                      </div>
                    )}
                  </div>
                  <Link
                    to={`/blog/${post.slug}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
                  >
                    Poora article padhein <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </Card>
            </Reveal>
          ))}
        </div>
      )}
    </div>
  );
}
