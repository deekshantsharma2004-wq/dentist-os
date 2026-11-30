# Dentist OS — Staff SOP (Hindi, 1 page per role)

## Front Desk (Receptionist)
1. **Login:** Apna email + password. Pehli baar login par password badalna hoga — naya password kam se kam 10 akshar ka rakho, kisi ko mat batao.
2. **Password bhool gaye?** Admin ko bolo — Admin → Staff page se reset hoga. Khud server par kuch mat karo.
3. **New booking (phone/walk-in):** Appointments → New Appointment. Patient ka 10-digit number sahi dalo — galat number = galat patient record + reminder kisi aur ko jayega.
4. **Website booking aayi:** "Requested" status me aati hai — patient ko call/WhatsApp karke confirm karo, phir status Confirmed karo. Website par patient ko "request received" dikhta hai, pakka time nahi.
5. **WhatsApp message bhejna:** Sirf un patients ko jayega jinhone consent diya hai. Bot ke draft pehle approve karna padta hai — bina padhe approve mat karo. Medical sawal (dard, sujan, dawa) par bot draft nahi banata — doctor ko batao.
6. **Patient ne STOP bola:** WhatsApp page se draft banao — system khud opt-out record kar dega. Uske baad us number par message nahi jayega.
7. **Invoice:** Amount dalo, GST system khud jodega. Paid mark karne ke baad amount change nahi hota — galti ho to Admin ko bolo, credit note banega.
8. **Roz subah:** Dashboard dekho — aaj ke appointments, pending invoices, naye leads (Lead CRM me website enquiry aati hai).

## Dentist
1. Prescription sirf aap approve kar sakte ho — Draft check karke approve karo. Approved prescription sirf dentist badal sakta hai.
2. Patient profile me allergy banner laal dikhta hai — dawa likhne se pehle hamesha dekho.
3. Tooth chart: patient chuno, daant par click karke condition mark karo.
4. X-Ray Vault sirf photo storage hai — koi automatic diagnosis nahi hota.

## Clinic Admin (Owner)
1. **Staff add karna:** Staff page → Add. Password khali chhoda to ek-time temp password dikhega — staff ko turant do, wo pehle login par badlega. Staff gaya to **Deactivate** karo (delete nahi hota — record safe rehta hai).
2. **Settings:** Clinic ka naam, phone, timings, services ke daam sirf Admin badal sakta hai.
3. **Reviews:** Publish sirf Admin karega. Banned shabd (best/painless/100%/guarantee/discount) system khud rokta hai — NDC rule hai, zabardasti mat karo.
4. **Backup:** Roz raat automatic backup script chalti hai (server par set hai). Mahine me ek baar Admin → Export se poora data download karke safe rakho.
5. **Duplicate patient ban gaya (galat number):** Admin ko bolo — merge tool se dono record ek ho jayenge, history safe rahegi.
6. **Purane patients import:** Admin → CSV import (name,phone columns). Pehle dry-run report dekho, phir import karo.

## Kabhi mat karo
- Kisi ka password WhatsApp par mat bhejo.
- Paid invoice delete/edit karne ki koshish mat karo — credit note banta hai.
- Demo data (SmileCraft patients) real clinic me dikhe to turant agency ko batao — launch se pehle clean setup hona chahiye.
- Server band/restart karna ho to pehle agency ko batao — sab staff logout ho jayenge.
