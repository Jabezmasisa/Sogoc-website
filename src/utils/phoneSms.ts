export interface PhoneSmsRecipient {
  id: string;
  name: string;
  phoneNumber: string;
}

export function sanitizeSmsPhoneNumber(phone: string): string {
  const cleaned = phone.trim().replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) {
    return '+' + cleaned.slice(1).replace(/\+/g, '');
  }
  return cleaned.replace(/\+/g, '');
}

export function isAppleMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/i.test(navigator.userAgent);
}

export function buildPhoneSmsHref(phoneNumbers: string[], messageBody?: string): string {
  const uniqueNumbers = Array.from(
    new Set(phoneNumbers.map(sanitizeSmsPhoneNumber).filter(Boolean))
  );
  if (uniqueNumbers.length === 0) return 'sms:';

  const recipients = uniqueNumbers.join(',');
  const trimmedBody = (messageBody ?? '').trim();
  if (!trimmedBody) {
    return `sms:${recipients}`;
  }

  const encodedBody = encodeURIComponent(trimmedBody);
  const separator = isAppleMobileDevice() ? '?&body=' : '?body=';
  return `sms:${recipients}${separator}${encodedBody}`;
}

export function chunkSmsRecipients<T>(items: T[], batchSize = 10): T[][] {
  if (items.length === 0) return [];
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    batches.push(items.slice(i, i + batchSize));
  }
  return batches;
}

export function getSmsSegmentCount(text: string): number {
  if (!text) return 0;
  return text.length <= 160 ? 1 : Math.ceil(text.length / 153);
}
