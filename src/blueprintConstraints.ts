import blueprint from '../firebase-blueprint.json';
import type { Gender, SitePhotoSlot, TargetFilter } from './types';

const { entities } = blueprint;

export const BOOTSTRAPPED_ADMIN_EMAILS = [
  'jabezpeter23@gmail.com',
  'jccsondusogoc@gmail.com',
] as const;

export function isBootstrappedAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return (BOOTSTRAPPED_ADMIN_EMAILS as readonly string[]).includes(
    email.trim().toLowerCase()
  );
}

export const ADMIN_USER_CONSTRAINTS = {
  uidMax: entities.AdminUser.properties.uid.maxLength,
  emailMax: entities.AdminUser.properties.email.maxLength,
  displayNameMax: entities.AdminUser.properties.displayName.maxLength,
  idPattern: new RegExp(entities.AdminUser.properties.uid.pattern),
} as const;

export const ADMIN_EMAIL_CONSTRAINTS = {
  emailMin: entities.AdminEmail.properties.email.minLength,
  emailMax: entities.AdminEmail.properties.email.maxLength,
  emailPattern: new RegExp(entities.AdminEmail.properties.email.pattern),
  displayNameMin: entities.AdminEmail.properties.displayName.minLength,
  displayNameMax: entities.AdminEmail.properties.displayName.maxLength,
} as const;

export function normalizeEmail(rawEmail: string): string {
  return rawEmail.trim().toLowerCase().slice(0, ADMIN_EMAIL_CONSTRAINTS.emailMax);
}

export function isValidAdminEmailAddress(email: string): boolean {
  const normalized = normalizeEmail(email);
  return (
    normalized.length >= ADMIN_EMAIL_CONSTRAINTS.emailMin &&
    normalized.length <= ADMIN_EMAIL_CONSTRAINTS.emailMax &&
    ADMIN_EMAIL_CONSTRAINTS.emailPattern.test(normalized)
  );
}

export const ADMIN_NUMBER_CONSTRAINTS = {
  labelMin: entities.AdminNumber.properties.label.minLength,
  labelMax: entities.AdminNumber.properties.label.maxLength,
  phoneMin: entities.AdminNumber.properties.phoneNumber.minLength,
  phoneMax: entities.AdminNumber.properties.phoneNumber.maxLength,
  phonePattern: new RegExp(entities.AdminNumber.properties.phoneNumber.pattern),
} as const;

export const CONGREGANT_CONSTRAINTS = {
  nameMin: entities.Congregant.properties.name.minLength,
  nameMax: entities.Congregant.properties.name.maxLength,
  genders: entities.Congregant.properties.gender.enum as Gender[],
  phoneMin: entities.Congregant.properties.phoneNumber.minLength,
  phoneMax: entities.Congregant.properties.phoneNumber.maxLength,
  phonePattern: new RegExp(entities.Congregant.properties.phoneNumber.pattern),
} as const;

export const SMS_CAMPAIGN_CONSTRAINTS = {
  messageMin: entities.SmsCampaign.properties.message.minLength,
  messageMax: entities.SmsCampaign.properties.message.maxLength,
  senderLabelMax: entities.SmsCampaign.properties.senderLabel.maxLength,
  providerMax: entities.SmsCampaign.properties.provider.maxLength,
  errorMax: entities.SmsCampaign.properties.errorMessage.maxLength,
  recipientErrorMax: entities.SmsCampaignRecipient.properties.error.maxLength,
  recipientMessageIdMax: entities.SmsCampaignRecipient.properties.providerMessageId.maxLength,
  targetFilters: entities.SmsCampaign.properties.targetFilter.enum as TargetFilter[],
} as const;

export const REGISTRATION_CONSTRAINTS = {
  nameMin: entities.CongregantRegistration.properties.name.minLength,
  nameMax: entities.CongregantRegistration.properties.name.maxLength,
  notesMax: entities.CongregantRegistration.properties.notes.maxLength,
  genders: entities.CongregantRegistration.properties.gender.enum as Gender[],
  phoneMin: entities.CongregantRegistration.properties.phoneNumber.minLength,
  phoneMax: entities.CongregantRegistration.properties.phoneNumber.maxLength,
} as const;

export const AUTOMATION_CONSTRAINTS = {
  templateMin: entities.AutomationSetting.properties.messageTemplate.minLength,
  templateMax: entities.AutomationSetting.properties.messageTemplate.maxLength,
  senderLabelMax: entities.AutomationSetting.properties.senderLabel.maxLength,
} as const;

export const SITE_MEDIA_CONSTRAINTS = {
  imageUrlMin: entities.SiteSlide.properties.imageUrl.minLength,
  imageUrlMax: entities.SiteSlide.properties.imageUrl.maxLength,
  imageUrlPattern: new RegExp(entities.SiteSlide.properties.imageUrl.pattern),
  altMin: entities.SiteSlide.properties.alt.minLength,
  altMax: entities.SiteSlide.properties.alt.maxLength,
  captionMax: entities.SiteSlide.properties.caption.maxLength,
  slots: entities.SitePhoto.properties.slot.enum as SitePhotoSlot[],
  maxSlides: 10,
} as const;

export function isValidSiteImageUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (
    trimmed.length < SITE_MEDIA_CONSTRAINTS.imageUrlMin ||
    trimmed.length > SITE_MEDIA_CONSTRAINTS.imageUrlMax
  ) {
    return false;
  }
  if (trimmed.includes('..')) {
    return false;
  }
  return SITE_MEDIA_CONSTRAINTS.imageUrlPattern.test(trimmed);
}

export const DEFAULT_HERO_SLIDES: Array<{
  id: string;
  imageUrl: string;
  alt: string;
  caption: string;
}> = [
  {
    id: 'slide_1',
    imageUrl: '/assets/defaults/hero-service.jpg',
    alt: 'JCC Sondu church service',
    caption: 'Main Sanctuary Service',
  },
  {
    id: 'slide_2',
    imageUrl: '/assets/aistudio/IMG-20261117-WA0008_26ecc593.jpg',
    alt: 'JCC Sondu church drummer leading worship music',
    caption: 'Praise & Worship Team',
  },
  {
    id: 'slide_3',
    imageUrl: '/assets/aistudio/IMG-20261117-WA0005_905cb0c7.jpg',
    alt: 'JCC Sondu choir and worship ministry',
    caption: 'Choir & Worship Ministry',
  },
];

export const DEFAULT_SITE_PHOTOS: Record<
  SitePhotoSlot,
  {
    slot: SitePhotoSlot;
    title: string;
    location: string;
    recommendedSize: string;
    imageUrl: string;
    alt: string;
    caption: string;
  }
> = {
  logo: {
    slot: 'logo',
    title: 'Church Logo',
    location: 'Top navigation bar next to JCC SONDU',
    recommendedSize: 'Square image (320 × 320 px)',
    imageUrl: '/assets/defaults/church-logo.jpg',
    alt: 'Jesus Celebration Centre logo',
    caption: 'Navigation Logo',
  },
  aboutImage: {
    slot: 'aboutImage',
    title: 'About Section Poster',
    location: 'Who We Are / About JCC Sondu section',
    recommendedSize: 'Portrait or 4:3 poster (900 px wide)',
    imageUrl: '/assets/defaults/about-poster.jpg',
    alt: 'JCC Sondu poster: A Family in Christ',
    caption: 'A Family in Christ Poster',
  },
  pastorsImage: {
    slot: 'pastorsImage',
    title: 'Pastors Photo',
    location: 'Contact & In His Service card',
    recommendedSize: 'Portrait or 4:3 photo (800 px wide)',
    imageUrl: '/assets/defaults/pastors-miguda.png',
    alt: 'Pastors Paul and Pamela Miguda',
    caption: 'Pastors Paul and Pamela Miguda',
  },
  ctaBannerImage: {
    slot: 'ctaBannerImage',
    title: 'Get Involved Banner Backdrop',
    location: 'Gold "Partner With Sondu Gospel Centre" banner',
    recommendedSize: 'Wide landscape photo (1400 × 600 px)',
    imageUrl:
      'https://images.unsplash.com/photo-1504052434569-70ad5836ab65?auto=format&fit=crop&w=1600&q=80',
    alt: 'Open Bible and ministry partnership banner',
    caption: 'Partner With SOGOC Banner',
  },
};

export const BUNDLED_CHURCH_GALLERY: Array<{
  label: string;
  url: string;
}> = [
  { label: 'Church Service Hero', url: '/assets/defaults/hero-service.jpg' },
  { label: 'Worship Drummer', url: '/assets/aistudio/IMG-20261117-WA0008_26ecc593.jpg' },
  { label: 'Choir & Worship', url: '/assets/aistudio/IMG-20261117-WA0005_905cb0c7.jpg' },
  { label: 'Church Gathering 1', url: '/assets/aistudio/IMG-20261117-WA0001_1d22dc7f.jpg' },
  { label: 'Church Gathering 2', url: '/assets/aistudio/IMG-20261117-WA0006_608d6af0.jpg' },
  { label: 'Family in Christ Poster', url: '/assets/defaults/about-poster.jpg' },
  { label: 'Pastors Portrait', url: '/assets/defaults/pastors-miguda.png' },
  { label: 'JCC Sondu Logo', url: '/assets/defaults/church-logo.jpg' },
];

export const DEFAULT_WELCOME_SMS_TEMPLATE =
  'Karibu JCC Sondu, {name}! We are blessed to have you in our church family at Sondu Gospel Centre (next to Crystal Hill Academy). May God strengthen and encourage you in faith. Join our meetings:\n' +
  '- Sunday: Intercessory 8:30-9:30 AM, 1st Service 9:30-10:30 AM, Praise & Worship 10:30-11:30 AM, 2nd Service 11:30 AM-12:30 PM\n' +
  '- Tue: HBC Home Fellowship 5:00-6:00 PM\n' +
  '- Thu: Bible Study 5:00-6:00 PM\n' +
  '- Fri: Kesha 9:00 PM till late\n' +
  '- Daily: Dawn & Evening Prayers in the sanctuary.\n' +
  'We look forward to worshipping with you!';

export const DEFAULT_GREETING_SMS_TEMPLATE =
  'Hello {name}, warm greetings from JCC Sondu (Sondu Gospel Centre)! May the peace and strength of the Lord be with you this week. Feel free to reach out for prayer or join us in fellowship.';

export const WEBSITE_MEETING_ITEMS = [
  {
    id: 'sunday',
    label: 'Sunday Services',
    line: '- Sunday: Intercessory 8:30-9:30 AM, 1st Service 9:30-10:30 AM, Praise & Worship 10:30-11:30 AM, 2nd Service 11:30 AM-12:30 PM',
  },
  {
    id: 'tuesday',
    label: 'Tue HBC Fellowship',
    line: '- Tue: HBC Home Fellowship 5:00-6:00 PM',
  },
  {
    id: 'thursday',
    label: 'Thu Bible Study',
    line: '- Thu: Bible Study 5:00-6:00 PM',
  },
  {
    id: 'friday',
    label: 'Fri Kesha',
    line: '- Fri: Kesha 9:00 PM till late',
  },
  {
    id: 'daily',
    label: 'Daily Prayers',
    line: '- Daily: Dawn & Evening Prayers in the sanctuary.',
  },
] as const;

export function renderWelcomeSmsMessage(template: string, congregantName: string): string {
  const cleanName = congregantName.trim() || 'Beloved Member';
  const rendered = template.replace(/\{name\}/gi, cleanName).trim();
  return rendered.slice(0, AUTOMATION_CONSTRAINTS.templateMax);
}

/**
 * Normalizes Kenyan local numbers (e.g. 0722627135, 0112345678, 254722627135)
 * or international numbers into strict E.164 format (+[country][number]).
 */
export function normalizePhoneNumber(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';

  let normalized = '';
  if (hasPlus) {
    normalized = `+${digits}`;
  } else if (digits.startsWith('0') && digits.length === 10) {
    // Kenyan local format 07xxxxxxxx / 01xxxxxxxx -> +254...
    normalized = `+254${digits.slice(1)}`;
  } else if (digits.startsWith('254') && digits.length === 12) {
    normalized = `+${digits}`;
  } else {
    normalized = `+${digits}`;
  }

  return normalized.slice(0, CONGREGANT_CONSTRAINTS.phoneMax);
}

export function isValidPhoneNumber(normalized: string): boolean {
  return (
    normalized.length >= CONGREGANT_CONSTRAINTS.phoneMin &&
    normalized.length <= CONGREGANT_CONSTRAINTS.phoneMax &&
    CONGREGANT_CONSTRAINTS.phonePattern.test(normalized)
  );
}

export function sanitizeBoundedText(input: string, maxLength: number): string {
  return input.trim().replace(/\s+/g, ' ').slice(0, maxLength);
}

export function sanitizeMessageText(input: string, maxLength: number): string {
  return input.trim().slice(0, maxLength);
}

export function formatPhoneDisplay(e164: string): string {
  if (e164.startsWith('+254') && e164.length === 13) {
    return `+254 ${e164.slice(4, 7)} ${e164.slice(7, 10)} ${e164.slice(10)}`;
  }
  return e164;
}

export function calculateSmsSegments(text: string): {
  length: number;
  segments: number;
  encoding: 'GSM-7' | 'Unicode';
  perSegment: number;
} {
  const length = text.length;
  const isGsm7 = /^[\x20-\x7E\r\n£¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ¤¡ÄÖÑÜ§¿äöñüà]*$/.test(text);
  const singleLimit = isGsm7 ? 160 : 70;
  const multiLimit = isGsm7 ? 153 : 67;
  if (length === 0) {
    return { length: 0, segments: 0, encoding: isGsm7 ? 'GSM-7' : 'Unicode', perSegment: singleLimit };
  }
  const segments = length <= singleLimit ? 1 : Math.ceil(length / multiLimit);
  return {
    length,
    segments,
    encoding: isGsm7 ? 'GSM-7' : 'Unicode',
    perSegment: length <= singleLimit ? singleLimit : multiLimit,
  };
}
