import { FormEvent, useMemo, useState } from 'react';
import { Employee, FIELD_LIMITS, Shift } from '../../lib/types';
import { DAY_NAMES, clampStr } from '../../lib/utils';

interface ShiftsTabProps {
  shifts: Shift[];
  employees: Employee[];
  onSaveShift: (shift: {
    id?: string;
    name: string;
    start: string;
    grace: string;
    end: string;
    offDays: number[];
    isDefault: boolean;
  }) => Promise<void>;
  onDeleteShift: (id: string) => Promise<void>;
  onBulkAssignShift: (department: string, shiftId: string) => Promise<void>;
  onCreateDefaultShift: () => Promise<void>;
  onNotify: (text: string, isError?: boolean) => void;
}

export function ShiftsTab({
  shifts,
  employees,
  onSaveShift,
  onDeleteShift,
  onBulkAssignShift,
  onCreateDefaultShift,
  onNotify,
}: ShiftsTabProps) {
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [start, setStart] = useState('09:00');
  const [grace, setGrace] = useState('09:15');
  const [end, setEnd] = useState('17:00');
  const [offDays, setOffDays] = useState<number[]>([0]);
  const [isDefault, setIsDefault] = useState(shifts.length === 0);
  const [saving, setSaving] = useState(false);

  const departments = useMemo(
    () => Array.from(new Set(employees.map((e) => e.department).filter(Boolean))).sort(),
    [employees]
  );

  const [bulkDept, setBulkDept] = useState('');
  const [bulkShiftId, setBulkShiftId] = useState('');

  function resetForm() {
    setEditId(undefined);
    setName('');
    setStart('09:00');
    setGrace('09:15');
    setEnd('17:00');
    setOffDays([0]);
    setIsDefault(shifts.length === 0);
  }

  function startEdit(s: Shift) {
    setEditId(s.id);
    setName(s.name);
    setStart(s.start);
    setGrace(s.grace);
    setEnd(s.end);
    setOffDays(s.offDays || []);
    setIsDefault(Boolean(s.isDefault));
  }

  function toggleOffDay(day: number) {
    setOffDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanedName = clampStr(name, FIELD_LIMITS.shiftName);
    if (!cleanedName) {
      onNotify('Shift name is required.', true);
      return;
    }
    setSaving(true);
    try {
      await onSaveShift({
        id: editId,
        name: cleanedName,
        start,
        grace,
        end,
        offDays,
        isDefault: isDefault || shifts.length === 0,
      });
      resetForm();
      onNotify(editId ? 'Shift updated' : 'Shift created');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(s: Shift) {
    if (shifts.length <= 1) {
      onNotify('At least one shift is required.', true);
      return;
    }
    const assigned = employees.some((e) => e.shiftId === s.id);
    if (assigned) {
      onNotify('Reassign employees from this shift before deleting it.', true);
      return;
    }
    await onDeleteShift(s.id);
    if (editId === s.id) resetForm();
    onNotify('Shift deleted');
  }

  async function handleBulkAssign() {
    const dept = bulkDept || departments[0];
    const sid = bulkShiftId || shifts[0]?.id;
    if (!dept || !sid) {
      onNotify('Select both a department and a shift.', true);
      return;
    }
    await onBulkAssignShift(dept, sid);
    onNotify(`Assigned shift to ${dept}`);
  }

  return (
    <div className="space-y-6">
      {shifts.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">No shifts configured yet</h3>
            <p className="text-sm text-slate-500 mt-0.5">
              Create your standard General Shift (09:00–17:00, grace 09:15, Sunday off) before adding employees.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onCreateDefaultShift()}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition-colors whitespace-nowrap"
          >
            Create Default General Shift
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">
              {editId ? 'Edit Shift' : 'Create Shift'}
            </h3>
            {editId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-medium text-indigo-600 hover:underline"
              >
                Cancel edit
              </button>
            )}
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Shift Name *</label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.shiftName}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="General Shift"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Start</label>
                <input
                  type="time"
                  required
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Grace</label>
                <input
                  type="time"
                  required
                  value={grace}
                  onChange={(e) => setGrace(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">End</label>
                <input
                  type="time"
                  required
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-2">Weekly Off Days</label>
              <div className="flex flex-wrap gap-2">
                {DAY_NAMES.map((dayName, idx) => (
                  <label
                    key={dayName}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium select-none ${
                      offDays.includes(idx)
                        ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={offDays.includes(idx)}
                      onChange={() => toggleOffDay(idx)}
                      className="sr-only"
                    />
                    {dayName}
                  </label>
                ))}
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Set as default shift for new employees
            </label>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium transition-colors"
            >
              {saving ? 'Saving...' : editId ? 'Update Shift' : 'Save Shift'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">Configured Shifts</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4">Shift Name</th>
                    <th className="py-2.5 px-4">Hours (Grace)</th>
                    <th className="py-2.5 px-4">Off Days</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shifts.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-500">
                        No shifts created yet.
                      </td>
                    </tr>
                  ) : (
                    shifts.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {s.name}
                          {s.isDefault && (
                            <span className="ml-2 text-xs font-medium text-indigo-700">
                              Default
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-700">
                          {s.start}–{s.end} (grace {s.grace})
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {s.offDays.length > 0
                            ? s.offDays.map((d) => DAY_NAMES[d]).join(', ')
                            : 'None'}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => startEdit(s)}
                            className="px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(s)}
                            className="px-2.5 py-1 rounded-md text-xs font-medium bg-rose-50 hover:bg-rose-100 text-rose-700"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Bulk Assign Shift by Department
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Update every employee inside a department to the selected shift.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={bulkDept || departments[0] || ''}
                onChange={(e) => setBulkDept(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {departments.length === 0 ? (
                  <option value="">No departments</option>
                ) : (
                  departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))
                )}
              </select>
              <select
                value={bulkShiftId || shifts[0]?.id || ''}
                onChange={(e) => setBulkShiftId(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {shifts.length === 0 ? (
                  <option value="">No shifts</option>
                ) : (
                  shifts.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.start}–{s.end})
                    </option>
                  ))
                )}
              </select>
              <button
                type="button"
                disabled={departments.length === 0 || shifts.length === 0}
                onClick={() => void handleBulkAssign()}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-medium transition-colors"
              >
                Apply to Department
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
