import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { formatINR } from '../../lib/utils';
import { Button, Card, Badge } from '../../components/ui';
import { Reveal, SafeImg, asset } from '../../lib/motion';
import { getServiceIcon } from '../../lib/serviceIcons';

export default function Services() {
  const navigate = useNavigate();
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    api.get('/settings')
      .then((data) => {
        if (isMounted && data?.services) {
          setServices(data.services);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (isMounted) setLoading(false);
      });
    return () => { isMounted = false; };
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 space-y-8">
      <Reveal className="img-zoom relative rounded-3xl shadow-md ring-1 ring-border/60">
        <SafeImg
          src={asset('assets/demo/checkup.jpg')}
          alt="Dentist performing a check-up in a modern clinic (demo stock photo)"
          className="h-48 w-full object-cover object-center md:h-64"
          width="1200" height="900"
        />
        <span className="absolute left-3 top-3 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-semibold text-white">DEMO photo — stock image</span>
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 to-transparent px-6 pb-5 pt-14">
          <h1 className="text-2xl md:text-3xl font-bold text-white">Our Services</h1>
          <p className="mt-1 text-sm text-white/85">Every treatment with its price shown upfront — no surprises.</p>
        </div>
      </Reveal>

      {loading ? (
        <div className="text-center py-12 text-sm text-muted-foreground">Loading services...</div>
      ) : (
        <div className="grid gap-6 md:grid-cols-3">
          {services.map((service, index) => {
            const Icon = getServiceIcon(service.name);
            return (
              <Reveal key={index} delay={index * 60}>
              <Card
                className="hover-lift p-6 flex h-full flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="rounded-full bg-primary/10 p-3 text-primary shrink-0">
                      <Icon className="h-6 w-6" />
                    </div>
                    <Badge variant="primary" className="mt-0.5 text-sm font-bold px-3 py-1">
                      {formatINR(service.price)}
                    </Badge>
                  </div>
                  <div>
                    <h2 className="font-bold text-lg leading-snug">{service.name}</h2>
                    <p className="mt-1.5 text-sm text-muted-foreground">{service.desc}</p>
                  </div>
                </div>
                <Button
                  className="w-full mt-2"
                  onClick={() => navigate(`/book?service=${encodeURIComponent(service.name)}`)}
                >
                  Book Now
                </Button>
              </Card>
              </Reveal>
            );
          })}
        </div>
      )}
    </div>
  );
}
