// Real stock photos per service (Pexels free licence, downloaded locally —
// no hotlinking). DEMO clinic: a real clinic replaces these with its own photos.
// Founder rule: photos only for services — no SVG stickers / 2D / 2.5D icons.

export const SERVICE_PHOTOS = {
  'Consultation & Check-up': {
    src: 'assets/demo/checkup.jpg',
    alt: 'Dentist examining a patient during a consultation check-up (demo stock photo)'
  },
  'Cleanings & Polishing': {
    src: 'assets/demo/services/cleaning.jpg',
    alt: 'Dentist cleaning and polishing a patient\'s teeth (demo stock photo)'
  },
  'Fillings': {
    src: 'assets/demo/services/filling.jpg',
    alt: 'Dentist placing a tooth-coloured filling with a dental handpiece (demo stock photo)'
  },
  'Root Canal Treatment': {
    src: 'assets/demo/services/root-canal.jpg',
    alt: 'Dentist performing root canal treatment in a modern clinic (demo stock photo)'
  },
  'Braces': {
    src: 'assets/demo/services/braces.jpg',
    alt: 'Close-up of metal braces brackets on teeth during orthodontic work (demo stock photo)'
  },
  'Invisalign': {
    src: 'assets/demo/services/invisalign.jpg',
    alt: 'Patient holding a clear aligner before wearing it (demo stock photo)'
  },
  'Clear Aligners': {
    src: 'assets/demo/services/invisalign.jpg',
    alt: 'Patient holding a clear aligner before wearing it (demo stock photo)'
  },
  'Teeth Whitening': {
    src: 'assets/demo/services/whitening.jpg',
    alt: 'Smiling patient showing bright white teeth after whitening (demo stock photo)'
  },
  'Dental Implants': {
    src: 'assets/demo/services/implants.jpg',
    alt: 'Dental implant model showing a titanium implant between natural teeth (demo stock photo)'
  },
  'Wisdom Tooth Extraction': {
    src: 'assets/demo/services/extraction.jpg',
    alt: 'Dentist performing a surgical tooth extraction with an assistant (demo stock photo)'
  },
  "Kids' Dentistry": {
    src: 'assets/demo/services/kids.jpg',
    alt: 'Smiling young girl in a dental chair during a kids check-up (demo stock photo)'
  }
};

const FALLBACK = {
  src: 'assets/demo/checkup.jpg',
  alt: 'Dentist performing a check-up in a modern clinic (demo stock photo)'
};

/** Photo for a service name; unknown/new services fall back to a clinic photo. */
export function getServicePhoto(name) {
  return SERVICE_PHOTOS[name] || FALLBACK;
}
