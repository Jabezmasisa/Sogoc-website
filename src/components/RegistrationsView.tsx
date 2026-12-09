import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Layers,
  MessageSquare,
  Pencil,
  RotateCcw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  AUTOMATION_CONSTRAINTS,
  calculateSmsSegments,
  CONGREGANT_CONSTRAINTS,
  DEFAULT_GREETING_SMS_TEMPLATE,
  DEFAULT_WELCOME_SMS_TEMPLATE,
  formatPhoneDisplay,
  isValidPhoneNumber,
  normalizePhoneNumber,
  REGISTRATION_CONSTRAINTS,
  renderWelcomeSmsMessage,
} from '../blueprintConstraints';
import {
  approveCongregantRegistration,
  deleteCongregantRegistration,
  rejectCongregantRegistration,
} from '../services/firestoreService';
import type {
  CongregantRegistrationRecord,
  Gender,
} from '../types';
import type { PhoneSmsRecipient } from '../utils/phoneSms';
import { ConfirmModal } from './ConfirmModal';
import { MessageRestructureBuilder } from './MessageRestructureBuilder';
import { PhoneSmsModal, type PhoneSmsPreset } from './PhoneSmsModal';

interface RegistrationsViewProps {
  user: User;
  registrations: CongregantRegistrationRecord[];
  loading: boolean;
  welcomeTemplate: string;
  greetingTemplate: string;
  onSavePrompt: (preset: PhoneSmsPreset, templateText: string) => Promise<void>;
}

type StatusFilter = 'pending' | 'approved' | 'rejected' | 'all';

export function RegistrationsView({
  user,
  registrations,
  loading,
  welcomeTemplate,
  greetingTemplate,
  onSavePrompt,
}: RegistrationsViewProps) {
  const savedWelcome = welcomeTemplate.trim() || DEFAULT_WELCOME_SMS_TEMPLATE;
  const savedGreeting = greetingTemplate.trim() || DEFAULT_GREETING_SMS_TEMPLATE;

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [batchApproving, setBatchApproving] = useState(false);
  const [actionBanner, setActionBanner] = useState<{
    type: 'success' | 'error';
    text: string;
    recipient?: PhoneSmsRecipient;
  } | null>(null);

  const [activePromptTab, setActivePromptTab] = useState<PhoneSmsPreset>('welcome');
  const [draftOpen, setDraftOpen] = useState(false);
  const [showRestructure, setShowRestructure] = useState(false);
  const [draftText, setDraftText] = useState(savedWelcome);
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);
  const [copiedDraft, setCopiedDraft] = useState(false);

  const [editingReg, setEditingReg] = useState<CongregantRegistrationRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editGender, setEditGender] = useState<Gender>('Male');
  const [editPhone, setEditPhone] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  const [smsRecipients, setSmsRecipients] = useState<PhoneSmsRecipient[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<CongregantRegistrationRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const currentSavedPrompt =
    activePromptTab === 'welcome' ? savedWelcome : savedGreeting;

  useEffect(() => {
    setDraftText(currentSavedPrompt);
  }, [currentSavedPrompt]);

  const counts = useMemo(
    () => ({
      pending: registrations.filter((r) => r.status === 'pending').length,
      approved: registrations.filter((r) => r.status === 'approved').length,
      rejected: registrations.filter((r) => r.status === 'rejected').length,
      all: registrations.length,
    }),
    [registrations]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return registrations.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.phoneNumber.toLowerCase().includes(q) ||
        formatPhoneDisplay(item.phoneNumber).toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q)
      );
    });
  }, [registrations, statusFilter, searchQuery]);

  const pendingFiltered = useMemo(
    () => filtered.filter((r) => r.status === 'pending'),
    [filtered]
  );

  const allPendingSelected =
    pendingFiltered.length > 0 && pendingFiltered.every((r) => selectedIds.has(r.id));

  const toggleSelectAllPending = () => {
    const next = new Set(selectedIds);
    if (allPendingSelected) {
      for (const item of pendingFiltered) next.delete(item.id);
    } else {
      for (const item of pendingFiltered) next.add(item.id);
    }
    setSelectedIds(next);
  };

  const toggleOne = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const approveSingle = async (
    reg: CongregantRegistrationRecord,
    overrides?: { name: string; gender: Gender; phoneNumber: string; notes: string }
  ) => {
    setActionBanner(null);
    setBusyId(reg.id);
    try {
      const approved = await approveCongregantRegistration(reg, user, overrides);
      const nextSel = new Set(selectedIds);
      nextSel.delete(reg.id);
      setSelectedIds(nextSel);
      setActionBanner({
        type: 'success',
        text: `${approved.name} approved and saved to the official Congregants directory.`,
        recipient: {
          id: approved.congregantId,
          name: approved.name,
          phoneNumber: approved.phoneNumber,
        },
      });
    } catch (err) {
      setActionBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to approve registration.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveSelected = async () => {
    const targets = registrations.filter(
      (r) => r.status === 'pending' && selectedIds.has(r.id)
    );
    if (targets.length === 0) return;
    setActionBanner(null);
    setBatchApproving(true);
    let approvedCount = 0;

    try {
      for (const reg of targets) {
        await approveCongregantRegistration(reg, user);
        approvedCount += 1;
      }
      setSelectedIds(new Set());
      setActionBanner({
        type: 'success',
        text: `Approved ${approvedCount} congregant${
          approvedCount === 1 ? '' : 's'
        } into the official directory.`,
      });
    } catch (err) {
      setActionBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Batch approval encountered an error.',
      });
    } finally {
      setBatchApproving(false);
    }
  };

  const handleReject = async (reg: CongregantRegistrationRecord) => {
    setActionBanner(null);
    setBusyId(reg.id);
    try {
      await rejectCongregantRegistration(reg.id, user);
      const nextSel = new Set(selectedIds);
      nextSel.delete(reg.id);
      setSelectedIds(nextSel);
      setActionBanner({
        type: 'success',
        text: `Marked ${reg.name}'s registration as rejected (not added to Congregants).`,
      });
    } catch (err) {
      setActionBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to reject registration.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const openEditModal = (reg: CongregantRegistrationRecord) => {
    setEditingReg(reg);
    setEditName(reg.name);
    setEditGender(reg.gender);
    setEditPhone(reg.phoneNumber);
    setEditNotes(reg.notes);
    setEditError(null);
    setEditSaving(false);
  };

  const handleEditAndApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReg) return;
    setEditError(null);
    const trimmedName = editName.trim();
    const normalizedPhone = normalizePhoneNumber(editPhone);
    if (!trimmedName) {
      setEditError('Full name is required.');
      return;
    }
    if (!isValidPhoneNumber(normalizedPhone)) {
      setEditError('Enter a valid phone number (e.g., 0722627135 or +254722627135).');
      return;
    }
    setEditSaving(true);
    try {
      await approveSingle(editingReg, {
        name: trimmedName,
        gender: editGender,
        phoneNumber: normalizedPhone,
        notes: editNotes.trim(),
      });
      setEditingReg(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to approve registration.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteCongregantRegistration(deleteTarget.id);
      const next = new Set(selectedIds);
      next.delete(deleteTarget.id);
      setSelectedIds(next);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setDraftError(null);
    setDraftNotice(null);
    const trimmed = draftText.trim();
    if (!trimmed) {
      setDraftError('Enter a message prompt before saving.');
      return;
    }
    setSavingDraft(true);
    try {
      await onSavePrompt(activePromptTab, trimmed);
      setDraftNotice(
        activePromptTab === 'welcome'
          ? 'Saved Invitation & Meetings prompt for manual Phone SMS sending.'
          : 'Saved Greetings prompt for manual Phone SMS sending.'
      );
    } catch (err) {
      setDraftError(err instanceof Error ? err.message : 'Unable to save prompt.');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleCopyDraft = async () => {
    const preview = renderWelcomeSmsMessage(draftText || currentSavedPrompt, 'Friend');
    try {
      await navigator.clipboard.writeText(preview);
      setCopiedDraft(true);
      setTimeout(() => setCopiedDraft(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const draftStats = calculateSmsSegments(draftText);

  return (
    <div className="space-y-6">
      {actionBanner && (
        <div
          className={`p-4 rounded-xl border text-sm flex items-center justify-between gap-3 flex-wrap ${
            actionBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-start gap-2.5 flex-1 min-w-0">
            {actionBanner.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-700" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            )}
            <span>{actionBanner.text}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {actionBanner.recipient && (
              <button
                type="button"
                onClick={() => {
                  if (actionBanner.recipient) {
                    setSmsRecipients([actionBanner.recipient]);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#123c69] rounded-lg hover:bg-[#092b4c] transition-colors cursor-pointer whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Send Welcome via Phone SMS</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setActionBanner(null)}
              aria-label="Dismiss notification"
              className="p-1 text-current/70 hover:text-current cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Saved Message Prompts (Invitation & Greetings) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Saved Message Prompts (Invitation &amp; Greetings)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Restructure, edit, and save your Invitation &amp; Meetings or Greetings prompt for manual Phone SMS outreach.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <div
              className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
              role="group"
              aria-label="Select prompt template"
            >
              <button
                type="button"
                onClick={() => {
                  setActivePromptTab('welcome');
                  setDraftError(null);
                  setDraftNotice(null);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  activePromptTab === 'welcome'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Invitation &amp; Meetings
              </button>
              <button
                type="button"
                onClick={() => {
                  setActivePromptTab('greeting');
                  setDraftError(null);
                  setDraftNotice(null);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  activePromptTab === 'greeting'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Greetings
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleCopyDraft()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedDraft ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedDraft ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!draftOpen) {
                  setDraftOpen(true);
                  setShowRestructure(true);
                } else {
                  setShowRestructure((v) => !v);
                }
                setDraftError(null);
                setDraftNotice(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                draftOpen && showRestructure
                  ? 'text-white bg-[#123c69] border-[#123c69]'
                  : 'text-[#123c69] bg-white border-[#123c69]/30 hover:bg-[#123c69]/5'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Restructure</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftOpen((v) => !v);
                setDraftError(null);
                setDraftNotice(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{draftOpen ? 'Hide Editor' : 'Edit & Save'}</span>
            </button>
          </div>
        </div>

        {!draftOpen ? (
          <p className="mt-3 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 whitespace-pre-line leading-relaxed">
            {currentSavedPrompt}
          </p>
        ) : (
          <form onSubmit={handleSaveDraft} className="mt-4 pt-4 border-t border-slate-200 space-y-4">
            {showRestructure && (
              <MessageRestructureBuilder
                mode={activePromptTab}
                onApply={(composed) => {
                  setDraftText(composed);
                  setDraftError(null);
                  setDraftNotice(null);
                }}
              />
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <label htmlFor="welcome-draft-textarea" className="text-xs font-medium text-slate-700">
                    {activePromptTab === 'welcome'
                      ? 'Invitation & Meetings Prompt'
                      : 'Greetings Prompt'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setDraftText((prev) => `${prev}${prev.endsWith(' ') || !prev ? '' : ' '}{name}`.slice(0, AUTOMATION_CONSTRAINTS.templateMax))}
                    className="px-2 py-0.5 text-xs font-mono text-[#123c69] bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                  >
                    + {'{name}'}
                  </button>
                </div>
                <span className="text-xs text-slate-500 tabular-nums">
                  {draftStats.length} / {AUTOMATION_CONSTRAINTS.templateMax} chars · {draftStats.segments} SMS{' '}
                  {draftStats.segments === 1 ? 'part' : 'parts'}
                </span>
              </div>
              <textarea
                id="welcome-draft-textarea"
                rows={7}
                value={draftText}
                onChange={(e) => {
                  setDraftText(e.target.value);
                  setDraftNotice(null);
                }}
                maxLength={AUTOMATION_CONSTRAINTS.templateMax}
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#123c69]/20 focus:border-[#123c69] leading-relaxed"
              />
            </div>

            {draftError && (
              <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                {draftError}
              </div>
            )}
            {draftNotice && (
              <div className="p-2.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                {draftNotice}
              </div>
            )}
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setDraftText(
                    activePromptTab === 'welcome'
                      ? DEFAULT_WELCOME_SMS_TEMPLATE
                      : DEFAULT_GREETING_SMS_TEMPLATE
                  );
                  setDraftError(null);
                  setDraftNotice(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  {activePromptTab === 'welcome'
                    ? 'Reset to Website Schedule'
                    : 'Reset Default Greetings'}
                </span>
              </button>
              <button
                type="submit"
                disabled={savingDraft}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#123c69] rounded-lg hover:bg-[#092b4c] disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {savingDraft
                    ? 'Saving...'
                    : activePromptTab === 'welcome'
                    ? 'Save Invitation'
                    : 'Save Greetings'}
                </span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search registrant name, phone, or note..."
              aria-label="Search registrations"
              className="w-full pl-9 pr-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#123c69]/20 focus:border-[#123c69]"
            />
          </div>

          <div
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start flex-wrap"
            role="group"
            aria-label="Filter registrations by status"
          >
            {(
              [
                { id: 'pending', label: `Pending (${counts.pending})` },
                { id: 'approved', label: `Approved (${counts.approved})` },
                { id: 'rejected', label: `Rejected (${counts.rejected})` },
                { id: 'all', label: `All (${counts.all})` },
              ] as Array<{ id: StatusFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {selectedIds.size > 0 && (
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              disabled={batchApproving}
              onClick={() => void handleApproveSelected()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              <span>
                {batchApproving
                  ? 'Approving...'
                  : `Approve Selected (${selectedIds.size})`}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Registrations Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-5 space-y-2.5">
            {[1, 2, 3, 4].map((idx) => (
              <div key={idx} className="h-11 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : registrations.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <div className="w-11 h-11 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <h3 className="text-base font-semibold text-slate-900 mb-1.5">
              No public congregant registrations yet
            </h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              When members submit the Congregant Registration form on the JCC Sondu website, they appear here for administrator review and approval before entering the official directory.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <p className="text-sm font-medium text-slate-800 mb-1">
              No {statusFilter === 'all' ? '' : statusFilter} registrations match your search
            </p>
            <p className="text-xs text-slate-500 mb-4">
              Switch tabs above or clear your search filter.
            </p>
            {statusFilter !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
                  setSearchQuery('');
                }}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Show All Registrations
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-5 pr-2 w-10">
                    {pendingFiltered.length > 0 && (
                      <input
                        type="checkbox"
                        checked={allPendingSelected}
                        onChange={toggleSelectAllPending}
                        aria-label="Select all pending registrations"
                        className="w-4 h-4 rounded border-slate-300 text-[#123c69] focus:ring-[#123c69] cursor-pointer"
                      />
                    )}
                  </th>
                  <th className="py-3 px-4">Applicant</th>
                  <th className="py-3 px-4">Gender</th>
                  <th className="py-3 px-4">Phone Number</th>
                  <th className="py-3 px-4 hidden md:table-cell">Status</th>
                  <th className="py-3 px-4 hidden lg:table-cell">Submitted</th>
                  <th className="py-3 pr-5 pl-4 text-right">Admin Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((reg) => {
                  const isBusy = busyId === reg.id || batchApproving;
                  const isChecked = selectedIds.has(reg.id);
                  const submittedDate = reg.createdAt
                    ? reg.createdAt.toDate().toLocaleDateString('en-KE', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })
                    : 'Just now';

                  return (
                    <tr
                      key={reg.id}
                      className={`transition-colors ${
                        isChecked ? 'bg-[#123c69]/[0.03]' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-3 pl-5 pr-2 align-top">
                        {reg.status === 'pending' && (
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleOne(reg.id)}
                            aria-label={`Select ${reg.name}`}
                            className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#123c69] focus:ring-[#123c69] cursor-pointer"
                          />
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{reg.name}</p>
                        {reg.notes && (
                          <p className="text-xs text-slate-500 mt-0.5 max-w-xs line-clamp-2">
                            {reg.notes}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600 align-top">{reg.gender}</td>
                      <td className="py-3 px-4 font-mono-tabular text-slate-800 whitespace-nowrap align-top">
                        {formatPhoneDisplay(reg.phoneNumber)}
                      </td>
                      <td className="py-3 px-4 hidden md:table-cell align-top">
                        <span
                          className={`inline-block px-2 py-0.5 text-xs font-medium rounded-md capitalize ${
                            reg.status === 'approved'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : reg.status === 'rejected'
                              ? 'bg-red-50 text-red-700 border border-red-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {reg.status === 'pending' ? 'Needs Approval' : reg.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 tabular-nums hidden lg:table-cell whitespace-nowrap align-top">
                        {submittedDate}
                      </td>
                      <td className="py-3 pr-5 pl-4 text-right whitespace-nowrap align-top">
                        <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                          {reg.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void approveSingle(reg)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>{busyId === reg.id ? 'Approving...' : 'Approve'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => openEditModal(reg)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:text-[#123c69] disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleReject(reg)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-white border border-slate-200 rounded-md hover:bg-amber-50 hover:border-amber-200 disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setSmsRecipients([
                                {
                                  id: reg.id,
                                  name: reg.name,
                                  phoneNumber: reg.phoneNumber,
                                },
                              ])
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#123c69] bg-white border border-[#123c69]/25 rounded-md hover:bg-[#123c69]/5 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>Phone SMS</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setDeleteTarget(reg)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Erase</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit & Approve Modal */}
      {editingReg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-registration-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 mb-5">
              <h2 id="edit-registration-title" className="text-lg font-semibold text-slate-900">
                Review &amp; Approve Congregant
              </h2>
              <button
                type="button"
                onClick={() => !editSaving && setEditingReg(null)}
                aria-label="Close modal"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditAndApprove} className="space-y-4">
              <div>
                <label
                  htmlFor="edit-reg-name"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Full Name
                </label>
                <input
                  id="edit-reg-name"
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  maxLength={CONGREGANT_CONSTRAINTS.nameMax}
                  required
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#123c69]/20 focus:border-[#123c69]"
                />
              </div>

              <div>
                <span className="block text-sm font-medium text-slate-700 mb-1.5">
                  Gender
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {CONGREGANT_CONSTRAINTS.genders.map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setEditGender(option)}
                      className={`py-2 px-3 text-sm font-medium rounded-lg border transition-colors cursor-pointer ${
                        editGender === option
                          ? 'bg-[#123c69] text-white border-[#123c69]'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="edit-reg-phone"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Phone Number
                </label>
                <input
                  id="edit-reg-phone"
                  type="tel"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  maxLength={CONGREGANT_CONSTRAINTS.phoneMax}
                  required
                  className="w-full px-3.5 py-2.5 text-sm font-mono-tabular text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#123c69]/20 focus:border-[#123c69]"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-reg-notes"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Ministry / Notes
                </label>
                <textarea
                  id="edit-reg-notes"
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  maxLength={REGISTRATION_CONSTRAINTS.notesMax}
                  className="w-full px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#123c69]/20 focus:border-[#123c69]"
                />
              </div>

              {editError && (
                <div className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {editError}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingReg(null)}
                  disabled={editSaving}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="px-5 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                >
                  {editSaving ? 'Approving...' : 'Approve & Save Congregant'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Erase Registration Record"
        description={
          deleteTarget
            ? `Permanently delete the registration submitted by ${deleteTarget.name} (${formatPhoneDisplay(
                deleteTarget.phoneNumber
              )})? This will not delete an already-approved Congregants record.`
            : ''
        }
        confirmLabel="Erase Registration"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />

      <PhoneSmsModal
        open={smsRecipients.length > 0}
        recipients={smsRecipients}
        welcomeTemplate={savedWelcome}
        greetingTemplate={savedGreeting}
        defaultPreset="welcome"
        onSavePrompt={onSavePrompt}
        onClose={() => setSmsRecipients([])}
      />
    </div>
  );
}
