import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { formatServicePrice, hasPrice } from '../../lib/utils';
import { Button, Card } from '../../components/ui';
import { Reveal, SafeImg, asset } from '../../lib/motion';
import { getServicePhoto } from '../../lib/servicePhotos';
import { usePageMeta } from '../../lib/seo';
import { Clock } from 'lucide-react';

export default function Services() {
  usePageMeta({ title: 'Treatments & Prices', description: 'Dental treatments with upfront prices at SmileCraft Dental Clinic, Bengaluru — cleaning, fillings, root canal, braces, implants and more. Demo prices shown.', path: '#/services' });
  const navigate = useNavigate();
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showServices, setShowServices] = useState(true);

  useEffect(() => {
    let isMounted = true;
    api.get('/settings')
      .then((data) => {
        if (isMounted && data?.services) {
          setServices(data.services);
        }
        // Owner can hide services in Admin → Website Mgr
        if (isMounted && data && data.showServices === false) setShowServices(false);
      })
      .catch(() => {})
      .finally(() => {
        if (isMounted) setLoading(false);
      });
    return () => { isMounted = false; };
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 space-y-6">
      <Reveal className="img-zoom relative rounded-3xl shadow-md ring-1 ring-border/60">
        <SafeImg
          src={asset('assets/demo/checkup.jpg')}
          alt="Dentist performing a check-up in a modern clinic (demo stock photo)"
          className="h-40 w-full object-cover object-center md:h-56"
          width="1200" height="900"
        />
        <span className="absolute left-3 top-3 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-semibold text-white">DEMO photo — stock image</span>
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 to-transparent px-6 pb-4 pt-12">
          <h1 className="text-2xl md:text-3xl font-bold text-white">Our Services</h1>
          <p className="mt-1 text-sm text-white/85">{services.some((s) => !hasPrice(s.price)) ? 'Every treatment explained clearly — prices confirmed at consultation.' : 'Every treatment with its price shown upfront — no surprises.'}</p>
        </div>
      </Reveal>

      {loading ? (
        <div className="text-center py-10 text-sm text-muted-foreground">Loading services...</div>
      ) : !showServices ? (
        <div className="text-center py-10 text-sm text-muted-foreground">
          Our treatment list is being updated. Please call the clinic for current treatments and prices.
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 md:grid-cols-3">
          {services.map((service, index) => {
            // Owner-set photo (Admin → Settings) wins; else name-based demo photo.
            const photo = service.photo
              ? { src: /^https?:\/\//i.test(service.photo) ? service.photo : asset(service.photo), alt: `${service.name} at our clinic` }
              : (() => { const p = getServicePhoto(service.name); return { src: asset(p.src), alt: p.alt }; })();
            return (
              <Reveal key={index} delay={index * 60}>
              <Card
                className="hover-lift flex h-full flex-col overflow-hidden"
              >
                <div className="img-zoom relative">
                  <SafeImg
                    src={photo.src}
                    alt={photo.alt}
                    className="aspect-[16/10] w-full object-cover"
                    width="800" height="500"
                  />
                  <span className="absolute left-2.5 top-2.5 rounded-full bg-black/55 px-2 py-0.5 text-[9px] font-bold text-white">DEMO</span>
                  <span className="absolute right-2.5 top-2.5 rounded-full bg-card/95 px-3 py-1 text-sm font-bold text-primary shadow">
                    {formatServicePrice(service.price)}
                  </span>
                </div>
                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div>
                    <h2 className="font-bold text-lg leading-snug">{service.name}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">{service.desc}</p>
                    {service.duration && (
                      <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                        <Clock className="h-3.5 w-3.5 text-primary" /> {service.duration}
                      </p>
                    )}
                  </div>
                  <Button
                    className="w-full"
                    onClick={() => navigate(`/book?service=${encodeURIComponent(service.name)}`)}
                  >
                    Book Now
                  </Button>
                </div>
              </Card>
              </Reveal>
            );
          })}
        </div>
      )}
    </div>
  );
}
