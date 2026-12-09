import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, RotateCcw } from 'lucide-react';
import {
  AUTOMATION_CONSTRAINTS,
  WEBSITE_MEETING_ITEMS,
} from '../blueprintConstraints';

export type RestructureSectionId = 'greeting' | 'encouragement' | 'meetings' | 'closing';

interface SectionBlock {
  id: RestructureSectionId;
  label: string;
  enabled: boolean;
}

interface MessageRestructureBuilderProps {
  mode: 'welcome' | 'greeting';
  recipientName?: string;
  onApply: (composedMessage: string) => void;
}

function getInitialBlocks(mode: 'welcome' | 'greeting') {
  const token = '{name}';
  if (mode === 'greeting') {
    return {
      order: [
        { id: 'greeting' as const, label: 'Greeting', enabled: true },
        { id: 'encouragement' as const, label: 'Encouragement', enabled: true },
        { id: 'meetings' as const, label: 'Meeting Invitation', enabled: false },
        { id: 'closing' as const, label: 'Closing', enabled: true },
      ],
      greetingText: `Hello ${token}, warm greetings from JCC Sondu (Sondu Gospel Centre)!`,
      encouragementText:
        'May the peace and strength of the Lord be with you this week. Feel free to reach out for prayer or join us in fellowship.',
      meetingsLead: 'Join our meetings:',
      selectedMeetings: ['sunday', 'tuesday', 'thursday'] as string[],
      closingText: 'God bless you richly!',
    };
  }

  return {
    order: [
      { id: 'greeting' as const, label: 'Greeting', enabled: true },
      { id: 'encouragement' as const, label: 'Encouragement', enabled: true },
      { id: 'meetings' as const, label: 'Meeting Invitation', enabled: true },
      { id: 'closing' as const, label: 'Closing', enabled: true },
    ],
    greetingText: `Karibu JCC Sondu, ${token}!`,
    encouragementText:
      'We are blessed to have you in our church family at Sondu Gospel Centre (next to Crystal Hill Academy). May God strengthen and encourage you in faith.',
    meetingsLead: 'Join our meetings:',
    selectedMeetings: WEBSITE_MEETING_ITEMS.map((m) => m.id) as string[],
    closingText: 'We look forward to worshipping with you!',
  };
}

export function MessageRestructureBuilder({
  mode,
  recipientName,
  onApply,
}: MessageRestructureBuilderProps) {
  const initial = getInitialBlocks(mode);
  const [sections, setSections] = useState<SectionBlock[]>(initial.order);
  const [greetingText, setGreetingText] = useState(initial.greetingText);
  const [encouragementText, setEncouragementText] = useState(initial.encouragementText);
  const [meetingsLead, setMeetingsLead] = useState(initial.meetingsLead);
  const [selectedMeetings, setSelectedMeetings] = useState<string[]>(initial.selectedMeetings);
  const [closingText, setClosingText] = useState(initial.closingText);

  const composeMessage = (
    nextSections: SectionBlock[],
    nextGreeting: string,
    nextEncouragement: string,
    nextLead: string,
    nextSelectedMeetings: string[],
    nextClosing: string
  ): string => {
    const parts: string[] = [];

    for (const sec of nextSections) {
      if (!sec.enabled) continue;
      if (sec.id === 'greeting' && nextGreeting.trim()) {
        parts.push(nextGreeting.trim());
      } else if (sec.id === 'encouragement' && nextEncouragement.trim()) {
        parts.push(nextEncouragement.trim());
      } else if (sec.id === 'meetings') {
        const lines = WEBSITE_MEETING_ITEMS.filter((item) =>
          nextSelectedMeetings.includes(item.id)
        ).map((item) => item.line);
        if (lines.length > 0) {
          const header = nextLead.trim() ? `${nextLead.trim()}\n` : '';
          parts.push(`${header}${lines.join('\n')}`);
        }
      } else if (sec.id === 'closing' && nextClosing.trim()) {
        parts.push(nextClosing.trim());
      }
    }

    let joined = parts.join('\n').trim();
    if (recipientName) {
      const cleanName = recipientName.trim() || 'Beloved Member';
      joined = joined.replace(/\{name\}/gi, cleanName);
    }
    return joined.slice(0, AUTOMATION_CONSTRAINTS.templateMax);
  };

  useEffect(() => {
    const reset = getInitialBlocks(mode);
    setSections(reset.order);
    setGreetingText(reset.greetingText);
    setEncouragementText(reset.encouragementText);
    setMeetingsLead(reset.meetingsLead);
    setSelectedMeetings(reset.selectedMeetings);
    setClosingText(reset.closingText);
  }, [mode]);

  const emitUpdate = (overrides?: {
    sections?: SectionBlock[];
    greetingText?: string;
    encouragementText?: string;
    meetingsLead?: string;
    selectedMeetings?: string[];
    closingText?: string;
  }) => {
    const s = overrides?.sections ?? sections;
    const g = overrides?.greetingText ?? greetingText;
    const e = overrides?.encouragementText ?? encouragementText;
    const l = overrides?.meetingsLead ?? meetingsLead;
    const m = overrides?.selectedMeetings ?? selectedMeetings;
    const c = overrides?.closingText ?? closingText;
    onApply(composeMessage(s, g, e, l, m, c));
  };

  const moveSection = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= sections.length) return;
    const next = [...sections];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    setSections(next);
    emitUpdate({ sections: next });
  };

  const toggleSection = (id: RestructureSectionId) => {
    const next = sections.map((sec) =>
      sec.id === id ? { ...sec, enabled: !sec.enabled } : sec
    );
    setSections(next);
    emitUpdate({ sections: next });
  };

  const toggleMeeting = (meetingId: string) => {
    const next = selectedMeetings.includes(meetingId)
      ? selectedMeetings.filter((id) => id !== meetingId)
      : [...selectedMeetings, meetingId];
    setSelectedMeetings(next);
    emitUpdate({ selectedMeetings: next });
  };

  const handleResetStructure = () => {
    const reset = getInitialBlocks(mode);
    setSections(reset.order);
    setGreetingText(reset.greetingText);
    setEncouragementText(reset.encouragementText);
    setMeetingsLead(reset.meetingsLead);
    setSelectedMeetings(reset.selectedMeetings);
    setClosingText(reset.closingText);
    emitUpdate({
      sections: reset.order,
      greetingText: reset.greetingText,
      encouragementText: reset.encouragementText,
      meetingsLead: reset.meetingsLead,
      selectedMeetings: reset.selectedMeetings,
      closingText: reset.closingText,
    });
  };

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="text-xs font-semibold text-slate-900">
            Restructure Message Sections
          </h3>
          <p className="text-xs text-slate-500">
            Reorder, toggle, or edit each block below to restructure your message.
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetStructure}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset Blocks</span>
        </button>
      </div>

      <div className="space-y-2.5">
        {sections.map((section, idx) => (
          <div
            key={section.id}
            className={`bg-white border rounded-lg p-3 transition-opacity ${
              section.enabled ? 'border-slate-200' : 'border-slate-200/70 opacity-65'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={section.enabled}
                  onChange={() => toggleSection(section.id)}
                  className="w-4 h-4 rounded border-slate-300 text-[#123c69] focus:ring-[#123c69] cursor-pointer"
                />
                <span>
                  {idx + 1}. {section.label}
                </span>
              </label>
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveSection(idx, -1)}
                  aria-label={`Move ${section.label} up`}
                  className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded disabled:opacity-35 cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === sections.length - 1}
                  onClick={() => moveSection(idx, 1)}
                  aria-label={`Move ${section.label} down`}
                  className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded disabled:opacity-35 cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {section.enabled && section.id === 'greeting' && (
              <input
                type="text"
                value={greetingText}
                onChange={(e) => {
                  setGreetingText(e.target.value);
                  emitUpdate({ greetingText: e.target.value });
                }}
                placeholder="e.g. Karibu JCC Sondu, {name}!"
                className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#123c69]/20 focus:border-[#123c69]"
              />
            )}

            {section.enabled && section.id === 'encouragement' && (
              <textarea
                rows={2}
                value={encouragementText}
                onChange={(e) => {
                  setEncouragementText(e.target.value);
                  emitUpdate({ encouragementText: e.target.value });
                }}
                placeholder="Encourage the member..."
                className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#123c69]/20 focus:border-[#123c69]"
              />
            )}

            {section.enabled && section.id === 'meetings' && (
              <div className="space-y-2">
                <input
                  type="text"
                  value={meetingsLead}
                  onChange={(e) => {
                    setMeetingsLead(e.target.value);
                    emitUpdate({ meetingsLead: e.target.value });
                  }}
                  placeholder="Invitation lead line (e.g. Join our meetings:)"
                  className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#123c69]/20 focus:border-[#123c69]"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5">
                  {WEBSITE_MEETING_ITEMS.map((item) => {
                    const checked = selectedMeetings.includes(item.id);
                    return (
                      <label
                        key={item.id}
                        className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleMeeting(item.id)}
                          className="w-3.5 h-3.5 rounded border-slate-300 text-[#123c69] focus:ring-[#123c69] cursor-pointer"
                        />
                        <span className="truncate">{item.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {section.enabled && section.id === 'closing' && (
              <input
                type="text"
                value={closingText}
                onChange={(e) => {
                  setClosingText(e.target.value);
                  emitUpdate({ closingText: e.target.value });
                }}
                placeholder="e.g. We look forward to worshipping with you!"
                className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#123c69]/20 focus:border-[#123c69]"
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
