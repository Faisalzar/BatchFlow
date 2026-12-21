export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://batchflow-app.vercel.app';

export const VERIFIED_SUPPORT_EMAIL = 'zariwalafaisal@gmail.com';
export const VERIFIED_SUPPORT_PHONE_E164 = '+918879606491';
export const VERIFIED_SUPPORT_PHONE_DISPLAY = '+91 88796 06491';
export const VERIFIED_WHATSAPP_URL = 'https://wa.me/918879606491';

export interface HomeFaqItem {
  question: string;
  answer: string;
}

export const HOME_FAQS: HomeFaqItem[] = [
  {
    question: 'Does BatchFlow charge commission on student tuition fee payments?',
    answer:
      'No. Tutors connect their own UPI ID or QR code and record cash handovers directly, so student fee payments settle 100% into the coaching class account with ₹0 BatchFlow gateway commission.',
  },
  {
    question: 'How do parents and students sign in to BatchFlow?',
    answer:
      'Tutors create Parent and Student credentials directly inside the Tutor Workspace. Parents log in with their registered mobile number and a 6-digit PIN (plus optional device biometric passkey), while students sign in separately using their Student ID and 4-digit PIN.',
  },
  {
    question: 'How does the 20-second rotating Door QR attendance prevent proxy check-ins?',
    answer:
      'Each student portal generates a signed rotating Door QR token every 20 seconds that is single-use and valid only for that session window, preventing reused screenshots from marking proxy attendance.',
  },
  {
    question: 'Is each coaching class’s student and fee data isolated from other institutes?',
    answer:
      'Yes. BatchFlow uses multi-tenant PostgreSQL Row-Level Security (RLS) so student rosters, attendance registers, fee ledgers, and parent messages stay strictly scoped to that coaching workspace.',
  },
];

export function buildHomeJsonLd() {
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'BatchFlow',
      url: SITE_URL,
      email: VERIFIED_SUPPORT_EMAIL,
      telephone: VERIFIED_SUPPORT_PHONE_E164,
      areaServed: 'IN',
      contactPoint: {
        '@type': 'ContactPoint',
        contactType: 'customer support',
        email: VERIFIED_SUPPORT_EMAIL,
        telephone: VERIFIED_SUPPORT_PHONE_E164,
        availableLanguage: ['English', 'Hindi'],
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'BatchFlow Coaching OS',
      url: SITE_URL,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'BatchFlow',
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'Web, Android, iOS',
      url: SITE_URL,
      description:
        'Multi-tenant coaching and tuition class management software for Indian tutors, parents, and students with QR attendance, zero-commission UPI & cash fee ledgers, homework, and MCQ quizzes.',
      offers: [
        {
          '@type': 'Offer',
          name: 'Free',
          price: '0',
          priceCurrency: 'INR',
        },
        {
          '@type': 'Offer',
          name: 'Pro',
          price: '399',
          priceCurrency: 'INR',
        },
        {
          '@type': 'Offer',
          name: 'Institute',
          price: '999',
          priceCurrency: 'INR',
        },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: HOME_FAQS.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    },
  ];
}

export function buildContactJsonLd() {
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'ContactPage',
      name: 'Contact BatchFlow',
      url: `${SITE_URL}/contact`,
      description:
        'Direct support and coaching workspace onboarding contact for BatchFlow via email and WhatsApp.',
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: `${SITE_URL}/`,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Contact Us',
          item: `${SITE_URL}/contact`,
        },
      ],
    },
  ];
}
