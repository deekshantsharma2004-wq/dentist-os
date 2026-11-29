import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { Card, Avatar, Badge, StarRating } from '../../components/ui';
import { Reveal, SafeImg, asset } from '../../lib/motion';
import { Calendar } from 'lucide-react';

/* Demo stock portraits (Pexels, free licence) — NOT photos of the named dentists.
   A real clinic replaces these with its own team photos. Labelled DEMO on every card. */
const DEMO_PORTRAITS = [
  'assets/demo/dentist-female.jpg',
  'assets/demo/dentist-sitting.jpg',
  'assets/demo/dentist-exam.jpg',
  'assets/demo/checkup.jpg',
  'assets/demo/consult.jpg'
];

export default function Team() {
  const [dentists, setDentists] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    api.get('/dentists')
      .then((data) => { if (isMounted && Array.isArray(data)) setDentists(data); })
      .catch(() => {})
      .finally(() => { if (isMounted) setLoading(false); });
    return () => { isMounted = false; };
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 space-y-8">
      <Reveal className="space-y-2">
        <h1 className="text-2xl md:text-3xl font-bold">Our Team</h1>
        <p className="text-sm text-muted-foreground">
          Meet our experienced, caring dental professionals dedicated to your health and smile.
          <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">Demo clinic — stock photos</span>
        </p>
      </Reveal>

      {loading ? (
        <div className="text-center py-12 text-sm text-muted-foreground">Loading dentists...</div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {dentists.map((dentist, idx) => (
            <Reveal key={dentist.id} delay={idx * 70}>
              <Card className="hover-lift overflow-hidden flex h-full flex-col">
                <div className="img-zoom relative">
                  <SafeImg
                    src={asset(DEMO_PORTRAITS[idx % DEMO_PORTRAITS.length])}
                    alt={`Dental professional at work (demo stock photo, not a photo of ${dentist.name})`}
                    className="aspect-[4/3] w-full object-cover object-top"
                    width="1200" height="900"
                  />
                  <span className="absolute left-3 top-3 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-semibold text-white">DEMO photo</span>
                </div>
                <div className="p-6 flex flex-col space-y-3 text-center items-center">
                  <Avatar name={dentist.name} className="h-12 w-12 text-base -mt-12 ring-4 ring-card relative" />
                  <div className="space-y-1.5 w-full">
                    <h2 className="font-bold text-lg">{dentist.name}</h2>
                    <div><Badge variant="primary">{dentist.specialty}</Badge></div>
                    <div className="flex justify-center pt-1"><StarRating value={dentist.rating} /></div>
                  </div>
                  {dentist.days && (
                    <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground font-medium">
                      <Calendar className="h-3.5 w-3.5" /><span>{dentist.days}</span>
                    </div>
                  )}
                  {dentist.bio && (
                    <p className="text-sm text-muted-foreground text-left pt-2 border-t border-border/60 w-full">{dentist.bio}</p>
                  )}
                </div>
              </Card>
            </Reveal>
          ))}
        </div>
      )}
    </div>
  );
}
