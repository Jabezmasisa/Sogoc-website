import {
  CheckCircle2,
  ClipboardCheck,
  Phone,
  UserPlus,
  Users,
} from 'lucide-react';
import { formatPhoneDisplay } from '../blueprintConstraints';
import type {
  AdminNavSection,
  AdminNumberRecord,
  CongregantRecord,
  CongregantRegistrationRecord,
} from '../types';

interface OverviewViewProps {
  congregants: CongregantRecord[];
  registrations: CongregantRegistrationRecord[];
  pendingRegistrations: CongregantRegistrationRecord[];
  adminNumbers: AdminNumberRecord[];
  loading: boolean;
  onNavigate: (section: AdminNavSection) => void;
  onOpenAddCongregant: () => void;
}

export function OverviewView({
  congregants,
  registrations,
  pendingRegistrations,
  adminNumbers,
  loading,
  onNavigate,
  onOpenAddCongregant,
}: OverviewViewProps) {
  const maleCount = congregants.filter((c) => c.gender === 'Male').length;
  const femaleCount = congregants.filter((c) => c.gender === 'Female').length;
  const otherCount = congregants.filter((c) => c.gender === 'Other').length;
  const approvedCount = registrations.filter((r) => r.status === 'approved').length;
  const rejectedCount = registrations.filter((r) => r.status === 'rejected').length;
  const defaultNumber =
    adminNumbers.find((n) => n.isDefault) ?? adminNumbers[0] ?? null;

  const recentCongregants = congregants.slice(0, 5);
  const recentPending = pendingRegistrations.slice(0, 5);

  return (
    <div className="space-y-6">
      {!loading && pendingRegistrations.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <ClipboardCheck className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-amber-900">
                {pendingRegistrations.length} new congregant{' '}
                {pendingRegistrations.length === 1 ? 'registration' : 'registrations'} awaiting admin approval
              </p>
              <p className="text-xs text-amber-800 mt-0.5">
                Review submitted details to approve and save them into the official Congregants directory.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('registrations')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#123c69] rounded-lg hover:bg-[#092b4c] transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            <span>Review &amp; Approve</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 mb-2">
            <span>Total Congregants</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          {loading ? (
            <div className="h-8 w-20 bg-slate-100 rounded animate-pulse" />
          ) : (
            <p className="text-2xl font-bold text-slate-900 tabular-nums">
              {congregants.length}
            </p>
          )}
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            Male {maleCount} · Female {femaleCount}
            {otherCount > 0 ? ` · Other ${otherCount}` : ''}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 mb-2">
            <span>Pending Approvals</span>
            <ClipboardCheck className="w-4 h-4 text-slate-400" />
          </div>
          {loading ? (
            <div className="h-8 w-16 bg-slate-100 rounded animate-pulse" />
          ) : (
            <p className="text-2xl font-bold text-slate-900 tabular-nums">
              {pendingRegistrations.length}
            </p>
          )}
          <p className="mt-1.5 text-xs text-slate-500">
            {pendingRegistrations.length > 0 ? (
              <button
                type="button"
                onClick={() => onNavigate('registrations')}
                className="font-medium text-[#123c69] hover:underline cursor-pointer"
              >
                Review pending submissions →
              </button>
            ) : (
              'All website registrations reviewed'
            )}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 mb-2">
            <span>Approved Registrations</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          {loading ? (
            <div className="h-8 w-16 bg-slate-100 rounded animate-pulse" />
          ) : (
            <p className="text-2xl font-bold text-slate-900 tabular-nums">
              {approvedCount}
            </p>
          )}
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {registrations.length} total received · {rejectedCount} rejected
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 mb-2">
            <span>Primary Admin Number</span>
            <Phone className="w-4 h-4 text-slate-400" />
          </div>
          {loading ? (
            <div className="h-8 w-36 bg-slate-100 rounded animate-pulse" />
          ) : defaultNumber ? (
            <>
              <p className="text-lg font-semibold text-slate-900 font-mono-tabular truncate">
                {formatPhoneDisplay(defaultNumber.phoneNumber)}
              </p>
              <p className="mt-1.5 text-xs text-slate-500 truncate">
                {defaultNumber.label} · {adminNumbers.length} saved
              </p>
            </>
          ) : (
            <>
              <p className="text-base font-semibold text-slate-700">Not Saved</p>
              <button
                type="button"
                onClick={() => onNavigate('admin-numbers')}
                className="mt-1.5 text-xs font-medium text-[#123c69] hover:underline cursor-pointer"
              >
                Manage admin contacts →
              </button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Recent Congregants
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('congregants')}
              className="text-xs font-medium text-[#123c69] hover:underline cursor-pointer whitespace-nowrap"
            >
              View Directory
            </button>
          </div>

          {loading ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3].map((row) => (
                <div key={row} className="h-9 bg-slate-100 rounded animate-pulse" />
              ))}
            </div>
          ) : recentCongregants.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-600 mb-4">
                No congregants stored yet. Add your first member to start building the church directory.
              </p>
              <button
                type="button"
                onClick={onOpenAddCongregant}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#123c69] rounded-lg hover:bg-[#092b4c] transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                Add First Congregant
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/60">
                    <th className="py-2.5 px-5">Name</th>
                    <th className="py-2.5 px-4">Gender</th>
                    <th className="py-2.5 px-5 text-right">Phone Number</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {recentCongregants.map((person) => (
                    <tr key={person.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-5 font-medium text-slate-900">
                        {person.name}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{person.gender}</td>
                      <td className="py-2.5 px-5 text-right font-mono-tabular text-slate-700">
                        {formatPhoneDisplay(person.phoneNumber)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Pending Registrations
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('registrations')}
              className="text-xs font-medium text-[#123c69] hover:underline cursor-pointer whitespace-nowrap"
            >
              Review Queue
            </button>
          </div>

          {loading ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3].map((row) => (
                <div key={row} className="h-9 bg-slate-100 rounded animate-pulse" />
              ))}
            </div>
          ) : recentPending.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-600 mb-4">
                No pending congregant registrations right now. New submissions from the website appear here for approval.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('registrations')}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <ClipboardCheck className="w-4 h-4" />
                View All Registrations
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/60">
                    <th className="py-2.5 px-5">Applicant</th>
                    <th className="py-2.5 px-4">Gender</th>
                    <th className="py-2.5 px-5 text-right">Phone Number</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {recentPending.map((reg) => (
                    <tr key={reg.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-5 font-medium text-slate-900">
                        {reg.name}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{reg.gender}</td>
                      <td className="py-2.5 px-5 text-right font-mono-tabular text-slate-700">
                        {formatPhoneDisplay(reg.phoneNumber)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
