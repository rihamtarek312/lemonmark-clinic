import type { BilingualText } from '@lm/shared';

/**
 * Lava Clinics — laser and aesthetics. Services come live from the clinic's service list;
 * this file holds the site's words, look and photo slots. Branches and hours come from the system.
 * Photos: put Lava's real photos in /public/clinics/lava/ with these names (until then a calm tone block shows).
 */
const T = (ar: string, en: string): BilingualText => ({ ar, en });

export const lava = {
  layout: 'aesthetic' as const,
  mark: 'lava' as const,
  // From Lava's own page: coral pink, blush, deep rose for text and buttons, on white.
  theme: { ink: '#9E3D50', gold: '#F08A8F', bg: '#FFFFFF', soft: '#FDEEEF' },
  name: T('عيادات لافا', 'Lava Clinics'),
  tagline: T('ليزر · ديرما · عناية بالبشرة', 'Laser · Derma · Skin care'),
  footerAbout: T('ليزر وديرما وعناية بالبشرة في الإسكندرية ودمنهور، بإشراف أطباء جلدية متخصصين.', 'Laser, derma and skin care in Alexandria and Damanhour, led by specialist dermatologists.'),
  links: { instagram: 'https://www.instagram.com/lavaclinics', facebook: 'https://www.facebook.com/profile.php?id=100088276785697', whatsapp: 'https://wa.me/201550349983' } as Partial<Record<'whatsapp' | 'instagram' | 'facebook' | 'tiktok', string>>,
  phones: ['03 5579571', '+20 155 034 9983', '+20 155 674 9983'],
  photos: {
    hero: '/clinics/lava/hero.jpg',
    laser: '/clinics/lava/laser.jpg',
    derma: '/clinics/lava/derma.jpg',
    skin: '/clinics/lava/skin.jpg',
    body: '/clinics/lava/body.jpg',
    clinic: '/clinics/lava/clinic.jpg',
  },
  hero: {
    title: T('بنقدر جمالك.', 'We appreciate your beauty.'),
    text: T('ليزر وديرما وعناية بالبشرة على إيد أطباء متخصصين، بخطة واضحة من أول جلسة.', 'Laser, derma and skin care by specialist doctors, with a clear plan from the first session.'),
  },
  areas: [
    { key: 'Laser', photo: 'laser', title: T('ليزر', 'Laser'), text: T('إزالة الشعر وإزالة التاتو بأجهزة حديثة.', 'Hair removal and tattoo removal on modern devices.') },
    { key: 'Derma & aesthetics', photo: 'derma', title: T('ديرما وتجميل', 'Derma & aesthetics'), text: T('بوتوكس، فيلر، سكين بوستر، ميزو وبلازما وعلاج حب الشباب.', 'Botox, filler, skin boosters, meso, plasma and acne care.') },
    { key: 'Skin care', photo: 'skin', title: T('العناية بالبشرة', 'Skin care'), text: T('هيدرافيشيال وتنظيف عميق يرجّع نضارة البشرة.', 'HydraFacial and deep cleansing for fresh, clear skin.') },
    { key: 'Body contouring', photo: 'body', title: T('نحت وتنحيف الجسم', 'Body contouring'), text: T('إذابة الدهون، كرايو وكافيتيشن وRF.', 'Fat dissolving, cryo, cavitation and RF.') },
  ],
  steps: [
    { title: T('احجزي', 'Book'), text: T('اختاري الفرع والخدمة والميعاد من الموقع.', 'Pick a branch, a service and a time online.') },
    { title: T('استشارة', 'Consult'), text: T('الدكتور يقيّم بشرتك ويشرحلك الأنسب ليكي.', 'A doctor assesses your skin and explains what suits you.') },
    { title: T('خطة جلسات', 'Plan'), text: T('عدد الجلسات والمواعيد مكتوبين من البداية.', 'Sessions and dates written down from the start.') },
    { title: T('متابعة', 'Follow-up'), text: T('تابعي دورك يوم الجلسة ونتابع النتيجة معاكي.', 'Follow the queue on the day; we follow your results.') },
  ],
  why: [
    { title: T('أطباء جلدية متخصصين', 'Specialist dermatologists'), text: T('كل خطة بيحددها دكتور، مش جهاز.', 'Every plan is set by a doctor, not a device.') },
    { title: T('أجهزة حديثة ومعقمة', 'Modern, sterile devices'), text: T('معايير أمان وتعقيم في كل جلسة.', 'Safety and sterilization in every session.') },
    { title: T('من غير انتظار', 'No waiting room guesswork'), text: T('احجزي أونلاين وتابعي دورك من موبايلك.', 'Book online and follow your turn on your phone.') },
  ],
  faq: [
    { q: T('أحتاج استشارة قبل الجلسة؟', 'Do I need a consultation first?'), a: T('في أغلب الخدمات أيوه، عشان الدكتور يحدد الأنسب لبشرتك وعدد الجلسات.', 'For most services, yes — the doctor sets what suits your skin and how many sessions.') },
    { q: T('أقدر أغيّر أو ألغي ميعادي؟', 'Can I change or cancel?'), a: T('أيوه، كلمي الفرع أو ابعتي واتساب قبل الميعاد.', 'Yes — call the branch or send a WhatsApp before your time.') },
    { q: T('أتابع دوري إزاي؟', 'How do I follow my turn?'), a: T('بعد الحجز بيوصلك لينك يوريكي رقمك وقدامك كام يوم الجلسة.', 'After booking you get a link that shows your number and how many are ahead.') },
  ],
};
