import type { BilingualText } from '@lm/shared';

/**
 * Public-site content for Dr. Omar Aboali, taken from omaraboali.com and rewritten shorter.
 * Clinic times and addresses are NOT here: they come live from the clinic's branches and schedules.
 */
export type SiteContent = typeof dromaraboali;

const T = (ar: string, en: string): BilingualText => ({ ar, en });

export const dromaraboali = {
  layout: 'doctor' as const,
  mark: 'omar' as const,
  footerNote: 'MRCOG · Oxford · Harvard',
  footerAbout: T('الخصوبة، وبطانة الرحم المهاجرة، وجراحات المناظير، والحمل والولادة — بإشراف طبيب واحد.', 'Fertility, endometriosis, keyhole surgery, pregnancy and birth — with one doctor throughout.'),
  theme: { ink: '#1C2C4E', gold: '#D69A45', bg: '#FFFFFF', soft: '#F4F5F8' },
  name: T('د. عمر أبو علي', 'Dr. Omar Aboali'),
  tagline: T('الخصوبة وصحة المرأة', 'Fertility & Women’s Health'),
  photo: '/clinics/dromaraboali/dr-omar.jpg',
  phone: '+20 100 404 4165',
  phones: ['+20 100 404 4165', '+20 109 899 7289'],
  links: {
    whatsapp: 'https://wa.me/201004044165',
    instagram: 'https://www.instagram.com/dromaraboali',
    facebook: 'https://www.facebook.com/61551952805857',
    tiktok: 'https://www.tiktok.com/@dromaraboali',
  },
  hero: {
    title: T('معاكي في كل خطوة.', 'With you, through every chapter.'),
    text: T(
      'علاج تأخر الإنجاب، بطانة الرحم المهاجرة، جراحات المناظير، ومتابعة الحمل والولادة — مع د. عمر أبو علي. عيادات في الشيخ زايد ومدينة نصر والإسكندرية.',
      'Fertility treatment, endometriosis care, keyhole surgery, pregnancy follow-up and delivery with Dr. Omar Aboali. Clinics in Sheikh Zayed, Nasr City and Alexandria.',
    ),
  },
  credentials: [
    { title: T('زمالة الكلية الملكية للنساء والتوليد (MRCOG)', 'Member of the Royal College of Obstetricians and Gynaecologists (MRCOG)'), sub: T('لندن، المملكة المتحدة', 'London, United Kingdom') },
    { title: T('ماجستير بطانة الرحم المهاجرة والخصوبة', 'MSc in Endometriosis and Fertility'), sub: T('جامعة أكسفورد', 'University of Oxford') },
    { title: T('ماجستير الغدد التناسلية والإخصاب', 'MSc in Reproductive Endocrinology and Fertility'), sub: T('جامعة الإسكندرية', 'Alexandria University') },
    { title: T('دبلوم الأمراض الوراثية', 'Diploma in Genetic Diseases'), sub: T('جامعة هارفارد', 'Harvard University') },
    { title: T('تخصص النساء والتوليد', 'Obstetrics and Gynaecology residency'), sub: T('مستشفى جامعة الإسكندرية — ضمن أعلى 5% من الدفعة بمرتبة الشرف', 'Alexandria University Hospital — top 5% of class, with honors') },
    { title: T('استشاري خصوبة', 'Fertility consultant'), sub: T('مركز المدينة للخصوبة', 'Madina Fertility Centre') },
    { title: T('تدريب متقدم في البطانة المهاجرة — بطانة الجهاز الهضمي', 'Advanced training in endometriosis — bowel endometriosis'), sub: T('أكاديمية IFEM للبطانة المهاجرة، 2026', 'IFEM Endometriosis Academy, 2026') },
  ],
  areas: [
    { quote: T('«عايزين نخلّف»', '“We’re trying to conceive”'), title: T('الخصوبة والحقن المجهري', 'Fertility & IVF'), text: T('حقن مجهري، تجميد بويضات، فحص جيني للأجنة وخطة علاج مناسبة لحالتك.', 'IVF/ICSI, egg freezing, genetic testing and a plan tailored to your case.') },
    { quote: T('«ألم الدورة صعب جدًا»', '“My period pain is severe”'), title: T('بطانة الرحم المهاجرة', 'Endometriosis'), text: T('تشخيص دقيق واستئصال بالمنظار لآلام الدورة الشديدة.', 'Diagnosis and laparoscopic excision for severe period pain.') },
    { quote: T('«محتاجة عملية من غير فتح»', '“Surgery — without big incisions”'), title: T('جراحات المناظير', 'Advanced laparoscopy'), text: T('ألياف، أكياس، زوائد واستئصال الرحم — بالمنظار مش جراحة مفتوحة.', 'Fibroids, cysts, polyps and hysterectomy — keyhole, not open.') },
    { quote: T('«أنا حامل»', '“I’m pregnant”'), title: T('الحمل والولادة', 'Pregnancy & birth'), text: T('متابعة حمل وولادة، ومنها الحمل بعد الحقن المجهري وتكرار الإجهاض.', 'Antenatal care and delivery, including after IVF and recurrent loss.') },
    { quote: T('«محتاجة كشف وإجابات»', '“I need a checkup — or answers”'), title: T('صحة المرأة', 'Well-woman care'), text: T('تكيس المبايض، اضطراب الدورة، وسائل منع الحمل والاستشارة قبل الحمل.', 'PCOS, cycle problems, contraception and preconception advice.') },
  ],
  noNeedle: {
    eyebrow: T('حقن مجهري بدون حقن', 'No-needle IVF'),
    title: T('حقن مجهري كامل — من غير حقن يومية.', 'Full IVF. No daily injections.'),
    text: T(
      'بروتوكول حقن مجهري كامل من غير عشرات الحقن اليومية. د. عمر هو اللي قدّم الطريقة دي في مصر، ومدى مناسبتها بيتحدد لكل حالة.',
      'A complete IVF protocol without dozens of daily injections. Dr. Omar introduced this approach in Egypt; suitability is assessed individually.',
    ),
    steps: [T('تقييم وتحاليل', 'Assessment and tests'), T('تنشيط عن طريق قسطرة', 'Stimulation through a catheter'), T('سحب البويضات والتلقيح', 'Retrieval and fertilization'), T('إرجاع الأجنة', 'Embryo transfer')],
  },
  genderSelection: {
    title: T('حقن مجهري مع اختيار نوع الجنين', 'IVF with gender selection'),
    text: T(
      'كل جنين بيتعمله فحص جيني قبل الإرجاع، ودقة تحديد النوع أكتر من 99%. مسموح في مصر لأسباب طبية أو لتوازن الأسرة.',
      'Each embryo is tested before transfer, with over 99% accuracy for sex. Permitted in Egypt for medical reasons and family balancing.',
    ),
  },
  international: {
    title: T('مرضى من خارج مصر', 'International patients'),
    text: T('استشارة فيديو الأول، وبعدها خطة مكتوبة بالمواعيد والتكلفة، وإقامة قصيرة ومحددة في مصر.', 'A video consultation first, a written plan with dates and costs, and a short, fixed stay in Egypt.'),
  },
  stats: [
    { value: '+600', label: T('مريضة', 'patients treated') },
    { value: '+200', label: T('عملية ناجحة', 'successful procedures') },
    { value: '+20', label: T('شهادة ودرجة علمية', 'certifications & degrees') },
    { value: '3', label: T('مدن', 'cities') },
  ],
  stories: [
    { quote: T('أحسن من اللي شفته في فرنسا.', 'Better than what I experienced in France.'), who: T('مريضة حقن مجهري — من باريس للشيخ زايد', 'IVF patient — Paris → Sheikh Zayed') },
    { quote: T('رحت مراكز في نيويورك ونيوجيرسي وتكساس — مستوى الرعاية هنا مالوش مثيل.', 'I’ve been to IVF clinics in New York, New Jersey and Texas — the level of care here is unmatched.'), who: T('مريضة حقن مجهري — أمريكا', 'IVF patient — United States') },
    { quote: T('الحقن المجهري من غير حقن كان شكله صعب يتصدق. ولقيت نفسي في مصر بعمله فعلًا.', 'No-needle IVF sounded too good to be true. Next thing I knew I was in Egypt doing it.'), who: T('سام — كانت بتخاف من الحقن', 'Sam — needle-anxious IVF patient') },
  ],
  storiesNote: T('النتائج بتختلف من حالة لحالة ومفيش نتيجة مضمونة. الآراء منشورة بإذن أصحابها.', 'Outcomes vary between patients; no result is guaranteed. Stories are shared with permission.'),
  faq: [
    { q: T('محتاجة تحويل من دكتور تاني عشان أحجز؟', 'Do I need a referral to book?'), a: T('لا. تقدري تحجزي من الموقع مباشرة أو تبعتي واتساب باسمك ومدينتك.', 'No. Book here directly, or send a WhatsApp message with your name and city.') },
    { q: T('أجيب معايا إيه في أول كشف؟', 'What should I bring to a first visit?'), a: T('أي تقارير أو سونار أو تحاليل قديمة وقايمة الأدوية. في كشف الخصوبة يُفضّل حضور الزوج لأن الاتنين ممكن يحتاجوا تقييم.', 'Previous reports, scans, lab results and your medications. For fertility, both partners should attend when possible.') },
    { q: T('بتستقبلوا مرضى من بره مصر؟', 'Do you see patients from outside Egypt?'), a: T('أيوه. البداية استشارة فيديو، ولو العلاج مناسب الفريق بيساعدك ترتبي الزيارة على مواعيد سفرك.', 'Yes. Start with a video consultation; if treatment is right for you, the team helps plan the visit around your travel.') },
    { q: T('الحقن المجهري من غير حقن مناسب لأي حد؟', 'Is no-needle IVF suitable for everyone?'), a: T('لا — بيعتمد على مخزون المبيض والتاريخ المرضي، وأول استشارة بتديكي إجابة واضحة.', 'No — it depends on ovarian reserve and history. The first consultation gives you a clear answer.') },
    { q: T('أقدر أتابع دوري يوم الكشف؟', 'Can I follow the queue on the day?'), a: T('أيوه. بعد الحجز بيوصلك لينك تتابعي منه ميعادك، ويوم الكشف بيوريكي رقمك وقدامك كام.', 'Yes. After booking you get a link to follow your appointment; on the day it shows your number and how many are ahead.') },
  ],
};

