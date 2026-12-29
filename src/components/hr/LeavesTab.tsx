import { FormEvent, useMemo, useState } from 'react';
import { Employee, FIELD_LIMITS, LeaveRecord, LeaveType } from '../../lib/types';
import { clampStr, getTodayISO } from '../../lib/utils';

interface LeavesTabProps {
  employees: Employee[];
  leaves: LeaveRecord[];
  onSaveLeave: (data: {
    employeeId: string;
    date: string;
    type: LeaveType;
    window: string;
    reason: string;
  }) => Promise<void>;
  onDeleteLeave: (id: string) => Promise<void>;
  onNotify: (text: string, isError?: boolean) => void;
}

const LEAVE_LABELS: Record<LeaveType, string> = {
  ANNUAL: 'Annual',
  SHORT: 'Short Leave',
  HALF: 'Half Day',
};

const LEAVE_STYLES: Record<LeaveType, string> = {
  ANNUAL: 'text-indigo-700',
  SHORT: 'text-sky-700',
  HALF: 'text-amber-700',
};

export function LeavesTab({
  employees,
  leaves,
  onSaveLeave,
  onDeleteLeave,
  onNotify,
}: LeavesTabProps) {
  const [employeeId, setEmployeeId] = useState(employees[0]?.id || '');
  const [date, setDate] = useState(() => getTodayISO());
  const [type, setType] = useState<LeaveType>('ANNUAL');
  const [windowStr, setWindowStr] = useState('');
  const [reason, setReason] = useState('');
  const [monthFilter, setMonthFilter] = useState(() => getTodayISO().slice(0, 7));
  const [saving, setSaving] = useState(false);

  const activeEmpId = employeeId || employees[0]?.id || '';

  const empMap = useMemo(() => {
    const map = new Map<string, Employee>();
    for (const e of employees) map.set(e.id, e);
    return map;
  }, [employees]);

  const quotas = useMemo(() => {
    if (!activeEmpId || !date) return null;
    const [year, month] = date.split('-');
    const empLeaves = leaves.filter((l) => l.employeeId === activeEmpId);
    return {
      label: `${year}-${month}`,
      annualYear: empLeaves.filter((l) => l.type === 'ANNUAL' && l.date.startsWith(`${year}-`)).length,
      annualMonth: empLeaves.filter((l) => l.type === 'ANNUAL' && l.date.startsWith(`${year}-${month}`)).length,
      shortMonth: empLeaves.filter((l) => l.type === 'SHORT' && l.date.startsWith(`${year}-${month}`)).length,
      halfMonth: empLeaves.filter((l) => l.type === 'HALF' && l.date.startsWith(`${year}-${month}`)).length,
    };
  }, [activeEmpId, date, leaves]);

  const filteredLeaves = useMemo(
    () =>
      leaves
        .filter((l) => !monthFilter || l.date.startsWith(monthFilter))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [leaves, monthFilter]
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!activeEmpId || !date) {
      onNotify('Select an employee and date.', true);
      return;
    }

    const [year, month] = date.split('-');
    const empLeaves = leaves.filter((l) => l.employeeId === activeEmpId);

    if (empLeaves.some((l) => l.date === date && l.type === type)) {
      onNotify('Duplicate leave entry for this date and type.', true);
      return;
    }

    if (type === 'ANNUAL') {
      if (empLeaves.filter((l) => l.type === 'ANNUAL' && l.date.startsWith(`${year}-`)).length >= 12) {
        onNotify('Annual leave yearly limit (12) reached.', true);
        return;
      }
      if (empLeaves.filter((l) => l.type === 'ANNUAL' && l.date.startsWith(`${year}-${month}`)).length >= 1) {
        onNotify('Annual leave monthly limit (1) reached.', true);
        return;
      }
    } else if (type === 'SHORT') {
      if (empLeaves.filter((l) => l.type === 'SHORT' && l.date.startsWith(`${year}-${month}`)).length >= 3) {
        onNotify('Short leave monthly limit (3) reached.', true);
        return;
      }
    } else if (type === 'HALF') {
      if (empLeaves.filter((l) => l.type === 'HALF' && l.date.startsWith(`${year}-${month}`)).length >= 1) {
        onNotify('Half day monthly limit (1) reached.', true);
        return;
      }
    }

    setSaving(true);
    try {
      await onSaveLeave({
        employeeId: activeEmpId,
        date,
        type,
        window: clampStr(windowStr, FIELD_LIMITS.leaveWindow),
        reason: clampStr(reason, FIELD_LIMITS.leaveReason),
      });
      setWindowStr('');
      setReason('');
      onNotify('Leave record saved');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <p className="text-xs font-medium text-indigo-700">Annual Leave Policy</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
            12 / Year
          </p>
          <p className="text-xs text-slate-500 mt-1">Max 1 per month · 1.0 day credit</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <p className="text-xs font-medium text-sky-700">Short Leave Policy</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
            3 / Month
          </p>
          <p className="text-xs text-slate-500 mt-1">Optional time window</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <p className="text-xs font-medium text-amber-700">Half Day Policy</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
            1 / Month
          </p>
          <p className="text-xs text-slate-500 mt-1">0.5 day credit in summary</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">Mark Employee Leave</h3>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Employee *</label>
              <select
                required
                value={activeEmpId}
                onChange={(e) => setEmployeeId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {employees.length === 0 ? (
                  <option value="">No employees available</option>
                ) : (
                  employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.code} — {e.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Leave Type *
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as LeaveType)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="ANNUAL">Annual Leave (12/yr, 1/mo)</option>
                  <option value="SHORT">Short Leave (3/mo)</option>
                  <option value="HALF">Half Day (1/mo)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Time Window (Short / Half Day)
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.leaveWindow}
                value={windowStr}
                onChange={(e) => setWindowStr(e.target.value)}
                placeholder="e.g. 09:00 - 11:00"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Reason</label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.leaveReason}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Optional note"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 tabular-nums">
              {quotas ? (
                <>
                  <p className="font-medium text-slate-900 mb-0.5">Quotas for {quotas.label}</p>
                  <p>
                    Annual: <span className="font-mono font-semibold">{quotas.annualYear}/12</span> yr (
                    <span className="font-mono font-semibold">{quotas.annualMonth}/1</span> mo) · Short:{' '}
                    <span className="font-mono font-semibold">{quotas.shortMonth}/3</span> mo · Half:{' '}
                    <span className="font-mono font-semibold">{quotas.halfMonth}/1</span> mo
                  </p>
                </>
              ) : (
                'Add an employee first to inspect leave quotas.'
              )}
            </div>

            <button
              type="submit"
              disabled={saving || employees.length === 0}
              className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-medium transition-colors"
            >
              {saving ? 'Saving...' : 'Save Leave'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900">Leave Records</h3>
            <input
              type="month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono tabular-nums"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">Employee</th>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Type</th>
                  <th className="py-2.5 px-4">Details</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLeaves.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      No leave records found for this month.
                    </td>
                  </tr>
                ) : (
                  filteredLeaves.map((l) => {
                    const emp = empMap.get(l.employeeId);
                    return (
                      <tr key={l.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {emp ? `${emp.name} (${emp.code})` : 'Unknown employee'}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-700">
                          {l.date}
                        </td>
                        <td className={`py-3 px-4 text-xs font-medium ${LEAVE_STYLES[l.type]}`}>
                          {LEAVE_LABELS[l.type]}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {[l.window, l.reason].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => void onDeleteLeave(l.id)}
                            className="px-2.5 py-1 rounded-md text-xs font-medium bg-rose-50 hover:bg-rose-100 text-rose-700"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
