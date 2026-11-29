// Image file → data URL for the X-ray vault (big-rounds 2026-11-30).
// Resizes in the browser (max 1600px, JPEG 0.85) so uploads stay small enough
// for the JSON DB / demo localStorage. Storage only — no image reading/AI.
const MAX_DIM = 1600;
const MAX_CHARS = 2800000; // must match server/demo XRAY_MAX_CHARS

export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('Koi file select nahi hui.'));
    if (!/^image\/(png|jpe?g|webp)$/i.test(file.type || '')) {
      return reject(new Error('Sirf PNG, JPG ya WebP image chalegi.'));
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('File padh nahi paye. Dobara try karo.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Ye image khul nahi rahi. Dusri file try karo.'));
      img.onload = () => {
        try {
          const scale = Math.min(1, MAX_DIM / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          if (dataUrl.length > MAX_CHARS) {
            return reject(new Error('Image bahut badi hai. Chhoti photo upload karo (lagbhag 2 MB se kam).'));
          }
          resolve(dataUrl);
        } catch (e) {
          reject(new Error('Image process nahi hui. Dobara try karo.'));
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
