import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, MessageSquare, Smartphone, X } from 'lucide-react';
import {
  calculateSmsSegments,
  DEFAULT_WELCOME_SMS_TEMPLATE,
  formatPhoneDisplay,
  renderWelcomeSmsMessage,
} from '../blueprintConstraints';
import {
  buildPhoneSmsHref,
  chunkSmsRecipients,
  type PhoneSmsRecipient,
} from '../utils/phoneSms';

export type PhoneSmsPreset = 'welcome' | 'greeting';

interface PhoneSmsModalProps {
  open: boolean;
  recipients: PhoneSmsRecipient[];
  welcomeTemplate?: string;
  defaultPreset?: PhoneSmsPreset;
  onClose: () => void;
}

const BATCH_SIZE = 10;

function buildPresetMessage(
  preset: PhoneSmsPreset,
  recipients: PhoneSmsRecipient[],
  welcomeTemplate: string
): string {
  if (preset === 'welcome') {
    const targetName =
      recipients.length === 1 ? recipients[0].name : 'Beloved Member';
    return renderWelcomeSmsMessage(welcomeTemplate, targetName);
  }
  if (recipients.length === 1) {
    const firstName = recipients[0].name.trim().split(/\s+/)[0] || 'Friend';
    return `Hello ${firstName}, greetings from JCC Sondu! `;
  }
  return 'Greetings from JCC Sondu! ';
}

export function PhoneSmsModal({
  open,
  recipients,
  welcomeTemplate,
  defaultPreset = 'welcome',
  onClose,
}: PhoneSmsModalProps) {
  const activeTemplate = welcomeTemplate?.trim() || DEFAULT_WELCOME_SMS_TEMPLATE;
  const [preset, setPreset] = useState<PhoneSmsPreset>(defaultPreset);
  const [message, setMessage] = useState('');
  const [showAllRecipients, setShowAllRecipients] = useState(false);
  const [copiedNumbers, setCopiedNumbers] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);

  const uniqueRecipients = useMemo(() => {
    const seen = new Set<string>();
    return recipients.filter((r) => {
      if (!r.phoneNumber || seen.has(r.phoneNumber)) return false;
      seen.add(r.phoneNumber);
      return true;
    });
  }, [recipients]);

  const batches = useMemo(
    () => chunkSmsRecipients(uniqueRecipients, BATCH_SIZE),
    [uniqueRecipients]
  );

  useEffect(() => {
    if (!open || uniqueRecipients.length === 0) return;
    setPreset(defaultPreset);
    setMessage(buildPresetMessage(defaultPreset, uniqueRecipients, activeTemplate));
    setShowAllRecipients(false);
    setCopiedNumbers(false);
    setCopiedMessage(false);
  }, [open, uniqueRecipients, defaultPreset, activeTemplate]);

  if (!open || uniqueRecipients.length === 0) return null;

  const isSingle = uniqueRecipients.length === 1;
  const smsStats = calculateSmsSegments(message);
  const allNumbersText = uniqueRecipients.map((r) => r.phoneNumber).join(', ');

  const handleSelectPreset = (nextPreset: PhoneSmsPreset) => {
    setPreset(nextPreset);
    setMessage(buildPresetMessage(nextPreset, uniqueRecipients, activeTemplate));
  };

  const handleCopyNumbers = async () => {
    try {
      await navigator.clipboard.writeText(allNumbersText);
      setCopiedNumbers(true);
      setTimeout(() => setCopiedNumbers(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted browser context
    }
  };

  const handleCopyMessage = async () => {
    if (!message.trim()) return;
    try {
      await navigator.clipboard.writeText(message.trim());
      setCopiedMessage(true);
      setTimeout(() => setCopiedMessage(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted browser context
    }
  };

  const primaryHref = buildPhoneSmsHref(
    (batches[0] ?? uniqueRecipients).map((r) => r.phoneNumber),
    message
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="phone-sms-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 mb-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#123c69]/10 text-[#123c69] flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="phone-sms-modal-title"
                className="text-base font-semibold text-slate-900 truncate"
              >
                Send via Phone SMS
              </h2>
              <p className="text-xs text-slate-500">
                Opens your phone’s native Messages app using your SIM card plan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs text-slate-700 min-w-0">
                {isSingle ? (
                  <p className="truncate">
                    <span className="font-medium text-slate-900">
                      {uniqueRecipients[0].name}
                    </span>
                    <span className="mx-1.5 text-slate-400" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono-tabular text-slate-600">
                      {formatPhoneDisplay(uniqueRecipients[0].phoneNumber)}
                    </span>
                  </p>
                ) : (
                  <p className="tabular-nums">
                    <span className="font-semibold text-slate-900">
                      {uniqueRecipients.length} recipients
                    </span>
                    <span className="mx-1.5 text-slate-400" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-600">
                      {batches.length > 1
                        ? `Split into ${batches.length} batches of up to ${BATCH_SIZE}`
                        : 'Ready to open in one SMS draft'}
                    </span>
                  </p>
                )}
              </div>

              {!isSingle && (
                <button
                  type="button"
                  onClick={() => setShowAllRecipients((v) => !v)}
                  className="text-xs font-medium text-[#123c69] hover:underline shrink-0 cursor-pointer whitespace-nowrap"
                >
                  {showAllRecipients ? 'Hide list' : 'View list'}
                </button>
              )}
            </div>

            {showAllRecipients && !isSingle && (
              <div className="mt-2.5 pt-2.5 border-t border-slate-200 max-h-32 overflow-y-auto space-y-1">
                {uniqueRecipients.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between text-xs text-slate-700"
                  >
                    <span className="truncate pr-3">{r.name}</span>
                    <span className="font-mono-tabular text-slate-500 shrink-0">
                      {formatPhoneDisplay(r.phoneNumber)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-medium text-slate-600">Draft Preset</span>
            <div
              className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
              role="group"
              aria-label="Message draft preset"
            >
              <button
                type="button"
                onClick={() => handleSelectPreset('welcome')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  preset === 'welcome'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Welcome &amp; Meetings
              </button>
              <button
                type="button"
                onClick={() => handleSelectPreset('greeting')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  preset === 'greeting'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Quick Greeting
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="phone-sms-body"
                className="block text-sm font-medium text-slate-700"
              >
                Message Draft
              </label>
              <span className="text-xs text-slate-500 tabular-nums">
                {smsStats.length} chars · {smsStats.segments} SMS{' '}
                {smsStats.segments === 1 ? 'part' : 'parts'}
              </span>
            </div>
            <textarea
              id="phone-sms-body"
              rows={7}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write your message here before opening your phone's SMS app..."
              className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#123c69]/20 focus:border-[#123c69] leading-relaxed"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              You can review or edit the message inside your phone’s SMS app before tapping Send.
            </p>
          </div>

          {batches.length > 1 ? (
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-700">
                Open each batch in your phone’s Messages app:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-0.5">
                {batches.map((batch, idx) => {
                  const start = idx * BATCH_SIZE + 1;
                  const end = start + batch.length - 1;
                  const href = buildPhoneSmsHref(
                    batch.map((r) => r.phoneNumber),
                    message
                  );
                  return (
                    <a
                      key={idx}
                      href={href}
                      className="inline-flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium text-white bg-[#123c69] rounded-lg hover:bg-[#092b4c] transition-colors whitespace-nowrap"
                    >
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                        Batch {idx + 1} ({start}–{end})
                      </span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-80" />
                    </a>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleCopyNumbers}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedNumbers ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedNumbers ? 'Numbers Copied' : 'Copy Numbers'}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyMessage}
                disabled={!message.trim()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedMessage ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedMessage ? 'Message Copied' : 'Copy Message'}</span>
              </button>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                Close
              </button>
              {batches.length <= 1 && (
                <a
                  href={primaryHref}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#123c69] rounded-lg hover:bg-[#092b4c] transition-colors whitespace-nowrap shrink-0"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Open Phone SMS App</span>
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
