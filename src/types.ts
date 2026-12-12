import type { Timestamp } from 'firebase/firestore';

export type Gender = 'Male' | 'Female' | 'Other';
export type RegistrationStatus = 'pending' | 'approved' | 'rejected';
export type WelcomeSmsStatus = 'not_sent' | 'sent' | 'failed';

export type AdminNavSection =
  | 'overview'
  | 'registrations'
  | 'congregants'
  | 'website-photos'
  | 'admin-numbers';

export type SitePhotoSlot = 'logo' | 'aboutImage' | 'pastorsImage' | 'ctaBannerImage';

export interface SiteSlideRecord {
  id: string;
  order: number;
  imageUrl: string;
  alt: string;
  caption: string;
  updatedBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface SitePhotoRecord {
  id: string;
  slot: SitePhotoSlot;
  imageUrl: string;
  alt: string;
  caption: string;
  updatedBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface AdminUserRecord {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: 'admin';
  createdBy: string;
  createdAt: Timestamp | null;
}

export interface AdminEmailRecord {
  id: string;
  email: string;
  displayName: string;
  role: 'admin';
  createdBy: string;
  createdAt: Timestamp | null;
}

export interface AdminNumberRecord {
  id: string;
  label: string;
  phoneNumber: string;
  isDefault: boolean;
  ownerUid: string;
  ownerEmail: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface CongregantRecord {
  id: string;
  name: string;
  gender: Gender;
  phoneNumber: string;
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface CongregantRegistrationRecord {
  id: string;
  name: string;
  gender: Gender;
  phoneNumber: string;
  notes: string;
  status: RegistrationStatus;
  congregantId: string;
  reviewedBy: string;
  reviewedByEmail: string;
  welcomeSmsStatus: WelcomeSmsStatus;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type TargetFilter = 'All' | 'Male' | 'Female' | 'Other' | 'Custom' | 'New Congregant';
export type CampaignStatus = 'sent' | 'partial' | 'failed';
export type RecipientStatus = 'sent' | 'failed';

export interface WelcomeAutomationConfig {
  enabled: boolean;
  autoSendOnManualAdd: boolean;
  senderNumber: string;
  senderLabel: string;
  messageTemplate: string;
  updatedBy: string;
  updatedByEmail: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface SmsCampaignRecord {
  id: string;
  senderNumber: string;
  senderLabel: string;
  message: string;
  targetFilter: TargetFilter;
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  status: CampaignStatus;
  provider: string;
  errorMessage: string;
  createdBy: string;
  createdByEmail: string;
  createdAt: Timestamp | null;
}

export interface SmsCampaignRecipientRecord {
  id: string;
  congregantId: string;
  congregantName: string;
  phoneNumber: string;
  status: RecipientStatus;
  providerMessageId: string;
  error: string;
  createdAt: Timestamp | null;
}

export interface SmsDispatchResultItem {
  congregantId: string;
  congregantName: string;
  phoneNumber: string;
  status: RecipientStatus;
  providerMessageId: string;
  error: string;
}
