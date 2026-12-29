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

  /** Numbers shown on the site — only facts the clinic has published. */
  stats: [
    { value: 3, suffix: '', label: T('فروع في الإسكندرية ودمنهور', 'branches in Alexandria and Damanhour') },
    { value: 60, suffix: 'K+', label: T('متابعة على فيسبوك', 'followers on Facebook') },
    { value: 13, suffix: '', label: T('ساعة يوميًا من 10 ص لـ 11 م', 'hours a day, 10 am to 11 pm') },
    { value: 18, suffix: '', label: T('خدمة ليزر وديرما وعناية', 'laser, derma and care services') },
  ],
  about: {
    title: T('لافا.. عيادات تجميل بتفهم بشرتك', 'Lava — cosmetic clinics that understand your skin'),
    text: T(
      'في لافا بنجمع الليزر والديرما والعناية بالبشرة تحت سقف واحد، بإشراف أطباء جلدية متخصصين. كل زيارة بتبدأ باستشارة، وكل خطة مكتوبة بعدد الجلسات والمواعيد، عشان توصلي لنتيجة طبيعية وانتي مطمنة.',
      'Lava brings laser, derma and skin care under one roof, led by specialist dermatologists. Every visit starts with a consultation, and every plan is written down with sessions and dates — for natural results you can trust.',
    ),
    pillars: [T('استشارة طبية قبل أي جلسة', 'A medical consultation before any session'), T('أجهزة ليزر حديثة ومعقمة', 'Modern, sterile laser devices'), T('خطة جلسات واضحة ومكتوبة', 'A clear, written session plan'), T('متابعة بعد الجلسة', 'Follow-up after every session')],
  },
  /** One short line per service (by English service name), shown on its card. */
  serviceText: {
    'Laser hair removal': T('جلسات ليزر لإزالة الشعر للوجه والجسم، بنتيجة بتطول وبشرة أنعم.', 'Laser sessions for face and body hair, for longer-lasting smooth skin.'),
    'Tattoo removal': T('تفتيح وإزالة التاتو تدريجيًا على جلسات بالليزر.', 'Gradual tattoo fading and removal over laser sessions.'),
    'Dermatology consultation': T('كشف مع دكتور جلدية يحدد مشكلتك والخطة المناسبة.', 'A dermatologist assesses your skin and sets the right plan.'),
    Botox: T('لتنعيم خطوط التعبير في الجبهة وحوالين العين بشكل طبيعي.', 'Softens expression lines on the forehead and around the eyes, naturally.'),
    Filler: T('لتحديد الشفايف والخدود والفك واستعادة الامتلاء.', 'Defines lips, cheeks and jawline and restores volume.'),
    'Skin booster': T('ترطيب عميق من جوه البشرة لنضارة ولمعان.', 'Deep hydration from within for glow and freshness.'),
    'Collagen stimulators': T('بتحفز البشرة تكوّن كولاجين لشد تدريجي.', 'Stimulate your own collagen for gradual firming.'),
    'Face mesotherapy': T('فيتامينات ومغذيات للبشرة للنضارة وتوحيد اللون.', 'Vitamins and nutrients for glow and an even tone.'),
    'Face plasma (PRP)': T('بلازما من دمك لتجديد البشرة وتحسين ملمسها.', 'Your own plasma to renew skin and refine texture.'),
    'Hair mesotherapy and plasma': T('لتقوية الشعر وتقليل التساقط وتحفيز النمو.', 'Strengthens hair, reduces shedding and supports growth.'),
    'Chemical peel': T('تقشير بدرجات مختلفة للتصبغات وآثار الحبوب.', 'Peels at different depths for pigmentation and marks.'),
    'Microneedling (Dermapen)': T('لتحسين المسام والندبات وملمس البشرة.', 'Improves pores, scars and skin texture.'),
    'Acne and acne scars': T('علاج الحبوب النشطة وآثارها بخطة متكاملة.', 'Treats active acne and its marks with a full plan.'),
    HIFU: T('شد للوجه والرقبة من غير جراحة.', 'Non-surgical lifting for face and neck.'),
    HydraFacial: T('تنظيف وتقشير وترطيب في جلسة واحدة.', 'Cleansing, exfoliation and hydration in one session.'),
    'Deep skin cleansing': T('تنظيف عميق للمسام وإزالة الرؤوس السوداء.', 'Deep pore cleansing and blackhead removal.'),
    'Fat-dissolving mesotherapy': T('لإذابة الدهون الموضعية العنيدة.', 'Targets stubborn local fat.'),
    'Cryo, cavitation and RF': T('نحت وشد للجسم بأجهزة من غير جراحة.', 'Non-surgical body contouring and tightening.'),
  } as Record<string, BilingualText>,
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
    { q: T('جلسات الليزر بتوجع؟', 'Do laser sessions hurt?'), a: T('أغلب الناس بتحس بوخز خفيف. الأجهزة فيها تبريد، والدكتور بيظبط الإعدادات على بشرتك.', 'Most people feel a light snap. Devices have cooling, and settings are adjusted to your skin.') },
    { q: T('محتاجة كام جلسة ليزر؟', 'How many laser sessions will I need?'), a: T('بيختلف حسب لون الشعر والبشرة والمنطقة، والدكتور بيحدد العدد في أول استشارة.', 'It depends on hair, skin and area; the doctor sets the number at your first consultation.') },
    { q: T('أعمل إيه قبل جلسة الليزر؟', 'How do I prepare for laser?'), a: T('بلاش شمع أو نتف قبلها بفترة، وابعدي عن الشمس. العيادة بتبعتلك التعليمات بعد الحجز.', 'Avoid waxing or plucking beforehand and stay out of the sun. The clinic sends instructions after you book.') },
    { q: T('أحتاج استشارة قبل الجلسة؟', 'Do I need a consultation first?'), a: T('في أغلب الخدمات أيوه، عشان الدكتور يحدد الأنسب لبشرتك وعدد الجلسات.', 'For most services, yes — the doctor sets what suits your skin and how many sessions.') },
    { q: T('أقدر أغيّر أو ألغي ميعادي؟', 'Can I change or cancel?'), a: T('أيوه، كلمي الفرع أو ابعتي واتساب قبل الميعاد.', 'Yes — call the branch or send a WhatsApp before your time.') },
    { q: T('أتابع دوري إزاي؟', 'How do I follow my turn?'), a: T('بعد الحجز بيوصلك لينك يوريكي رقمك وقدامك كام يوم الجلسة.', 'After booking you get a link that shows your number and how many are ahead.') },
  ],
};
