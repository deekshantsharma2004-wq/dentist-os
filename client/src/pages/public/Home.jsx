import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { formatServicePrice } from '../../lib/utils';
import { Button, Card, Avatar, StarRating } from '../../components/ui';
import { Reveal, CountUp, SafeImg, asset } from '../../lib/motion';
import { getServicePhoto } from '../../lib/servicePhotos';
import { usePageMeta } from '../../lib/seo';
import { tenantPreset } from '../../lib/tenant';
import { Smile, ShieldCheck, Sparkles, Calendar, ArrowRight, HeartPulse, Stethoscope, ClipboardCheck, MessageCircle, ChevronDown, Clock, IndianRupee } from 'lucide-react';

const DEMO_PHOTOS = {
  hero: 'assets/demo/hero-dentist.jpg',
  room: 'assets/demo/clinic-room.jpg',
  exam: 'assets/demo/dentist-exam.jpg',
  female: 'assets/demo/dentist-female.jpg',
  checkup: 'assets/demo/checkup.jpg',
  consult: 'assets/demo/consult.jpg',
  sitting: 'assets/demo/dentist-sitting.jpg'
};

// Answer-first format (AEO): first sentence = direct answer, then detail.
const FAQS = [
  { q: 'How do I book an appointment?', a: 'Book online in 3 steps: tap Book Now, choose a treatment, pick a free time slot, and confirm. You see the price before you confirm — no surprises later.' },
  { q: 'Will I know the cost before treatment starts?', a: 'Yes — every service lists its price upfront, and your treatment plan shows the full estimate before any work begins. You approve it first.' },
  { q: 'What are the clinic hours?', a: 'Monday to Saturday, 09:00 – 18:00. The booking page only shows time slots that are actually free.' },
  { q: 'How do reminders work?', a: 'You get a confirmation after booking and a reminder before your visit. In this demo, messages are simulated — a real clinic connects its own WhatsApp number.' },
  { q: 'Is this a real clinic website?', a: 'No — this is a demo clinic (SmileCraft, sample data) built to show how the system works. Photos are licensed stock photos marked DEMO — a real clinic replaces them with its own.' }
];

export default function Home() {
  usePageMeta({ title: 'Dental Care in Bengaluru', description: 'SmileCraft Dental Clinic, Bengaluru — dental treatments with upfront pricing and easy online booking. Demo clinic website powered by Dentist OS.', path: '' });
  const navigate = useNavigate();
  const [settings, setSettings] = useState(() => tenantPreset());
  const [reviews, setReviews] = useState([]);
  const [dentists, setDentists] = useState([]);
  const [loading, setLoading] = useState(true);
  const [openFaq, setOpenFaq] = useState(-1); // all FAQs closed by default — keeps the section compact

  useEffect(() => {
    let isMounted = true;
    Promise.all([
      api.get('/settings').catch(() => null),
      api.get('/reviews').catch(() => []),
      api.get('/dentists').catch(() => [])
    ]).then(([settingsData, reviewsData, dentistsData]) => {
      if (isMounted) {
        if (settingsData) setSettings(settingsData);
        if (Array.isArray(reviewsData)) setReviews(reviewsData);
        if (Array.isArray(dentistsData)) setDentists(dentistsData);
        setLoading(false);
      }
    });
    return () => { isMounted = false; };
  }, []);

  const heroTitle = settings?.heroTitle || 'Dental care, explained clearly before you book';
  const heroSubtitle = settings?.heroSubtitle || 'Comprehensive, comfortable, and modern dental care tailored for your whole family.';
  const services = settings?.services || [];
  const publishedReviews = reviews.filter((r) => r.status === 'published');
  const topReviews = publishedReviews.slice(0, 3);

  // Section visibility — controlled by the clinic owner in Admin → Website Mgr.
  // Default is visible; a section hides only when the owner switched it off.
  const showStats = settings?.showStats !== false;
  const showServices = settings?.showServices !== false;
  const showGallery = settings?.showGallery !== false;
  const showWhyChoose = settings?.showWhyChoose !== false;
  const showTestimonials = settings?.showTestimonials !== false;
  const showFaq = settings?.showFaq !== false;

  // FAQs come from Admin → Website Mgr; built-in list is only the fallback.
  const faqs = Array.isArray(settings?.faqs) && settings.faqs.length ? settings.faqs : FAQS;

  // Service photo: owner-set photo (Admin → Settings) wins; else name-based demo photo.
  const servicePhoto = (service) => {
    if (service?.photo) {
      const src = /^https?:\/\//i.test(service.photo) ? service.photo : asset(service.photo);
      return { src, alt: `${service.name} at our clinic` };
    }
    const p = getServicePhoto(service.name);
    return { src: asset(p.src), alt: p.alt };
  };

  // Copy rule (audit M18): process descriptions only — no absolute or
  // guarantee-style claims the clinic cannot prove.
  const whyChooseUs = [
    { icon: Smile, title: 'Comfort-First Treatments', desc: 'Gentle procedures designed for maximum comfort with modern technique and care.' },
    { icon: ShieldCheck, title: 'Sterilization Protocol', desc: 'Instruments are cleaned, autoclaved and sealed following a set hygiene protocol.' },
    { icon: Sparkles, title: 'Transparent Pricing', desc: 'Prices are shown upfront, and your estimate is explained before treatment starts.' },
    { icon: Calendar, title: 'Easy Online Booking', desc: 'Select your dentist and choose your slot in under a minute.' }
  ];

  const gallery = [
    { src: DEMO_PHOTOS.room, alt: 'Modern dental treatment room with chair and equipment (demo stock photo)', label: 'Treatment room' },
    { src: DEMO_PHOTOS.exam, alt: 'Dentist examining a patient in a dental chair (demo stock photo)', label: 'Check-up in progress' },
    { src: DEMO_PHOTOS.consult, alt: 'Dentist discussing treatment shade with a smiling patient (demo stock photo)', label: 'Plan explained first' },
    { src: DEMO_PHOTOS.female, alt: 'Dentist in protective gear ready for treatment (demo stock photo)', label: 'Careful, step by step' },
    { src: DEMO_PHOTOS.sitting, alt: 'Dentist seated beside a patient in the clinic (demo stock photo)', label: 'Your questions answered' },
    { src: DEMO_PHOTOS.checkup, alt: 'Dental check-up with mirror and probe (demo stock photo)', label: 'Complete check-up' }
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-3 md:py-5 space-y-5 md:space-y-8">
      {/* Hero — real licensed stock photo, clearly a demo clinic */}
      <section className="hero-glow relative overflow-hidden rounded-3xl bg-gradient-to-b from-primary/10 via-primary/5 to-transparent px-4 py-4 sm:px-6 md:py-8">
        <div className="mx-auto grid max-w-6xl items-center gap-6 md:gap-8 md:grid-cols-2">
          <Reveal className="space-y-4 text-center md:text-left">
            <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-1.5 text-xs font-semibold text-primary">
              <HeartPulse className="h-4 w-4" />
              {settings?.clinicName || 'SmileCraft Dental Clinic'}
              <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground">DEMO</span>
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight md:text-5xl leading-tight">{heroTitle}</h1>
            <p className="text-base text-muted-foreground md:text-lg">{heroSubtitle}</p>
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-4 pt-2">
              <Button size="lg" onClick={() => navigate('/book')}>
                Book Now <ArrowRight className="h-4 w-4" />
              </Button>
              <Button size="lg" variant="outline" onClick={() => navigate('/services')}>Explore Services</Button>
            </div>
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-x-5 gap-y-2 pt-1 text-xs font-medium text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5 text-primary" /> {settings?.daysOpen || 'Mon–Sat'}{settings?.hours ? `, ${settings.hours}` : ', 09:00–18:00'}</span>
              <span className="inline-flex items-center gap-1.5"><IndianRupee className="h-3.5 w-3.5 text-primary" /> {services.some((s) => s.price == null) ? 'Prices confirmed at consultation' : 'Price shown before you book'}</span>
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-primary" /> Sterilization protocol followed</span>
            </div>
          </Reveal>

          <Reveal delay={120} className="relative mx-auto w-full max-w-sm md:max-w-md">
            <div className="img-zoom rounded-3xl shadow-xl ring-1 ring-border/60">
              <SafeImg
                src={asset(DEMO_PHOTOS.hero)}
                alt="Dentist treating a patient in a modern dental clinic (demo stock photo)"
                className="aspect-[16/10] w-full object-cover"
                width="1200" height="900"
                loading="eager"
                fetchPriority="high"
              />
            </div>
            <span className="absolute left-3 top-3 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-semibold text-white">DEMO photo — stock image</span>
            <div className="mt-3 rounded-2xl bg-card/95 backdrop-blur border border-border/60 shadow-lg px-4 py-3 sm:hero-float sm:absolute sm:-bottom-5 sm:left-6 sm:right-auto sm:mt-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">How booking works</p>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs font-medium">
                <span className="inline-flex items-center gap-1.5"><Stethoscope className="h-3.5 w-3.5 text-primary" /> Choose treatment</span>
                <span className="inline-flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5 text-primary" /> Pick a slot</span>
                <span className="inline-flex items-center gap-1.5"><ClipboardCheck className="h-3.5 w-3.5 text-primary" /> {services.some((s) => s.price == null) ? 'Estimate before treatment' : 'See price first'}</span>
                <span className="inline-flex items-center gap-1.5"><MessageCircle className="h-3.5 w-3.5 text-primary" /> Get reminded</span>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Stats — real counts from this clinic's own data, animated. No invented ratings. */}
      {showStats && (
      <Reveal as="section" className="border-y border-border/60 py-5 text-center">
        <p className="mb-4 inline-flex rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
          Demo clinic — sample data, real counts from the system
        </p>
        <div className="grid grid-cols-3 gap-4">
          <div className="p-2">
            <p className="text-3xl font-extrabold md:text-4xl text-primary">{loading ? '—' : <CountUp value={services.length} />}</p>
            <p className="mt-1 text-sm text-muted-foreground">Services listed</p>
          </div>
          <div className="p-2">
            <p className="text-3xl font-extrabold md:text-4xl text-primary">{loading ? '—' : <CountUp value={dentists.length} />}</p>
            <p className="mt-1 text-sm text-muted-foreground">Dentists on team</p>
          </div>
          <div className="p-2">
            <p className="text-3xl font-extrabold md:text-4xl text-primary">{loading ? '—' : <CountUp value={publishedReviews.length} />}</p>
            <p className="mt-1 text-sm text-muted-foreground">Published reviews</p>
          </div>
        </div>
      </Reveal>
      )}

      {/* Services Preview — real photos, no icons/stickers */}
      {showServices && (
      <section className="space-y-5">
        <Reveal className="text-center space-y-1.5">
          <h2 className="text-2xl md:text-3xl font-bold">Our Featured Services</h2>
          <p className="text-sm text-muted-foreground">Comprehensive dental treatments delivered with precision and care.</p>
        </Reveal>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {services.slice(0, 6).map((service, index) => {
            const photo = servicePhoto(service);
            return (
              <Reveal key={index} delay={index * 70}>
                <Card className="hover-lift flex h-full flex-col overflow-hidden">
                  <div className="img-zoom relative">
                    <SafeImg
                      src={photo.src}
                      alt={photo.alt}
                      className="h-32 w-full object-cover sm:h-36"
                      width="800" height="500"
                    />
                    <span className="absolute left-2.5 top-2.5 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-bold text-white">DEMO</span>
                    <span className="absolute right-2.5 top-2.5 rounded-full bg-card/95 px-3 py-1 text-sm font-bold text-primary shadow">{formatServicePrice(service.price)}</span>
                  </div>
                  <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                    <div>
                      <h3 className="font-bold text-lg leading-snug">{service.name}</h3>
                      <p className="mt-1 text-sm text-muted-foreground line-clamp-2">{service.desc}</p>
                      {service.duration && (
                        <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                          <Clock className="h-3.5 w-3.5 text-primary" /> {service.duration}
                        </p>
                      )}
                    </div>
                    <Button variant="outline" size="sm" className="w-full" onClick={() => navigate(`/book?service=${encodeURIComponent(service.name)}`)}>
                      Book now
                    </Button>
                  </div>
                </Card>
              </Reveal>
            );
          })}
        </div>
        <div className="text-center">
          <Button variant="ghost" onClick={() => navigate('/services')}>
            View All Services <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </section>
      )}

      {/* Clinic gallery — licensed stock, labelled demo */}
      {showGallery && (
      <section className="space-y-5">
        <Reveal className="text-center space-y-1.5">
          <h2 className="text-2xl md:text-3xl font-bold">Inside the Clinic</h2>
          <p className="text-sm text-muted-foreground">Demo photos — a real clinic replaces these with its own.</p>
        </Reveal>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {gallery.map((g, i) => (
            <Reveal key={g.label} delay={i * 80}>
              <figure className="img-zoom relative rounded-2xl shadow-md ring-1 ring-border/60">
                <SafeImg src={asset(g.src)} alt={g.alt} className="aspect-[16/10] w-full object-cover" width="1200" height="900" />
                <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-4 pb-3 pt-8 text-sm font-semibold text-white">
                  {g.label} <span className="ml-1 rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] font-bold">DEMO</span>
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </div>
      </section>
      )}

      {/* Why Choose Us */}
      {showWhyChoose && (
      <section className="space-y-5">
        <Reveal className="text-center space-y-1.5">
          <h2 className="text-2xl md:text-3xl font-bold">Why Choose Us</h2>
          <p className="text-sm text-muted-foreground">We prioritize your health, comfort, and peace of mind.</p>
        </Reveal>
        <div className="grid items-center gap-5 md:grid-cols-2">
          <Reveal>
            <div className="img-zoom relative rounded-2xl shadow-md ring-1 ring-border/60">
              <SafeImg
                src={asset(DEMO_PHOTOS.female)}
                alt="Dentist in protective gear ready for treatment (demo stock photo)"
                className="aspect-[16/10] w-full object-cover"
                width="1200" height="900"
              />
              <span className="absolute left-3 top-3 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-semibold text-white">DEMO photo — stock image</span>
              <div className="absolute bottom-3 left-3 right-3 rounded-xl bg-card/95 backdrop-blur border border-border/60 px-4 py-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">Our hygiene protocol</p>
                <ul className="mt-1.5 space-y-1 text-xs font-medium">
                  {['Instruments autoclaved and sealed', 'Chair and surfaces disinfected', 'Fresh gloves and disposables'].map((line) => (
                    <li key={line} className="flex items-center gap-2"><ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary" />{line}</li>
                  ))}
                </ul>
              </div>
            </div>
          </Reveal>
          <Reveal delay={100} className="space-y-4">
            <h3 className="text-xl font-bold">Care that puts you first</h3>
            <p className="text-sm text-muted-foreground">
              From your first consultation to follow-up, our team explains every step, shows you the
              plan and pricing upfront, and keeps your comfort at the centre of everything we do.
            </p>
            <p className="text-sm text-muted-foreground">
              A set sterilization protocol, gentle techniques, and a calm, modern clinic — with
              treatment explained clearly before it starts.
            </p>
            <Button variant="outline" size="sm" onClick={() => navigate('/team')}>
              Meet Our Dentists <ArrowRight className="h-4 w-4" />
            </Button>
          </Reveal>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {whyChooseUs.map((item, idx) => {
            const Icon = item.icon;
            return (
              <Reveal key={idx} delay={idx * 70}>
                <Card className="hover-lift p-4 text-center space-y-2 h-full">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Icon className="h-6 w-6" />
                  </div>
                  <h3 className="font-semibold text-base">{item.title}</h3>
                  <p className="text-xs text-muted-foreground">{item.desc}</p>
                </Card>
              </Reveal>
            );
          })}
        </div>
      </section>
      )}

      {/* Testimonials — from this clinic's own published reviews */}
      {showTestimonials && topReviews.length > 0 && (
        <section className="space-y-5">
          <Reveal className="text-center space-y-1.5">
            <h2 className="text-2xl md:text-3xl font-bold">What Our Patients Say</h2>
            <p className="text-sm text-muted-foreground">Published reviews from this clinic's own records (demo data).</p>
          </Reveal>
          <div className="grid gap-4 md:grid-cols-3">
            {topReviews.map((rev, i) => (
              <Reveal key={rev.id} delay={i * 80}>
                <Card className="hover-lift p-4 flex h-full flex-col justify-between space-y-3">
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-3">
                      <Avatar name={rev.name} />
                      <div>
                        <p className="font-semibold text-sm">{rev.name}</p>
                        <StarRating value={rev.rating} />
                      </div>
                    </div>
                    <p className="text-sm text-muted-foreground italic">"{rev.text}"</p>
                  </div>
                </Card>
              </Reveal>
            ))}
          </div>
          <div className="text-center">
            <Button variant="ghost" onClick={() => navigate('/reviews')}>
              Read all reviews <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </section>
      )}

      {/* FAQ — owner-edited in Admin → Website Mgr, all closed by default */}
      {showFaq && faqs.length > 0 && (
      <section className="space-y-4">
        <Reveal className="text-center space-y-1.5">
          <h2 className="text-2xl md:text-3xl font-bold">Common Questions</h2>
          <p className="text-sm text-muted-foreground">Everything patients ask us before booking.</p>
        </Reveal>
        <div className="mx-auto max-w-3xl space-y-3">
          {faqs.slice(0, 6).map((f, i) => (
            <Reveal key={f.q} delay={i * 50}>
              <div className="rounded-2xl border border-border/60 bg-card">
                <button
                  type="button"
                  className="flex min-h-[44px] w-full items-center justify-between gap-3 px-5 py-3 text-left font-semibold text-sm"
                  aria-expanded={openFaq === i}
                  onClick={() => setOpenFaq(openFaq === i ? -1 : i)}
                >
                  {f.q}
                  <ChevronDown className={`h-4 w-4 shrink-0 text-primary transition-transform ${openFaq === i ? 'rotate-180' : ''}`} />
                </button>
                {openFaq === i && <p className="px-5 pb-4 text-sm text-muted-foreground">{f.a}</p>}
              </div>
            </Reveal>
          ))}
        </div>
      </section>
      )}

      {/* Bottom CTA Banner */}
      <Reveal as="section" className="rounded-3xl bg-primary p-6 md:p-8 text-center text-primary-foreground space-y-3 shadow-lg">
        <h2 className="text-2xl md:text-3xl font-bold">Ready for a healthier smile?</h2>
        <p className="text-primary-foreground/90 max-w-xl mx-auto text-sm md:text-base">
          Book your consultation today with our experienced dentists.
        </p>
        <div>
          <Button size="lg" className="bg-background text-foreground hover:bg-background/90" onClick={() => navigate('/book?service=Consultation%20%26%20Check-up')}>
            Book Now
          </Button>
        </div>
      </Reveal>
    </div>
  );
}
