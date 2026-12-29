import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Lock, Search } from 'lucide-react';
import { AttendanceRecord, Employee, KioskSettings, Shift } from '../lib/types';
import { getInitials, getTodayISO, nowTimeStr, sha256Hex } from '../lib/utils';

interface KioskViewProps {
  employees: Employee[];
  shifts: Shift[];
  attendance: AttendanceRecord[];
  kioskSettings: KioskSettings | null;
  kioskLocked: boolean;
  onUnlockKiosk: () => void;
  onCheckIn: (employee: Employee) => Promise<void>;
  onCheckOut: (employee: Employee, record: AttendanceRecord) => Promise<void>;
  onNotify: (text: string, isError?: boolean) => void;
}

export function KioskView({
  employees,
  shifts,
  attendance,
  kioskSettings,
  kioskLocked,
  onUnlockKiosk,
  onCheckIn,
  onCheckOut,
  onNotify,
}: KioskViewProps) {
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString());
  const [codeInput, setCodeInput] = useState('');
  const [selectedEmpId, setSelectedEmpId] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showUnlockModal, setShowUnlockModal] = useState(false);
  const [unlockPin, setUnlockPin] = useState('');

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date().toLocaleTimeString()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const today = getTodayISO();

  const shiftMap = useMemo(() => {
    const map = new Map<string, Shift>();
    for (const s of shifts) map.set(s.id, s);
    return map;
  }, [shifts]);

  const defaultShift = useMemo(
    () => shifts.find((s) => s.isDefault) || shifts[0] || null,
    [shifts]
  );

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === selectedEmpId) || null,
    [employees, selectedEmpId]
  );

  const selectedShift = selectedEmployee
    ? shiftMap.get(selectedEmployee.shiftId) || defaultShift
    : null;

  const selectedTodayLog = useMemo(
    () =>
      selectedEmployee
        ? attendance.find((a) => a.employeeId === selectedEmployee.id && a.date === today) || null
        : null,
    [attendance, selectedEmployee, today]
  );

  const todayLogs = useMemo(
    () =>
      attendance
        .filter((a) => a.date === today)
        .sort((a, b) => b.checkIn.localeCompare(a.checkIn)),
    [attendance, today]
  );

  const empMap = useMemo(() => {
    const map = new Map<string, Employee>();
    for (const e of employees) map.set(e.id, e);
    return map;
  }, [employees]);

  function handleLookup(e: FormEvent) {
    e.preventDefault();
    const cleaned = codeInput.trim().toUpperCase();
    if (!cleaned) return;
    const found = employees.find((emp) => emp.code.toUpperCase() === cleaned);
    if (!found) {
      setSelectedEmpId(null);
      setNotFound(true);
      return;
    }
    setNotFound(false);
    setSelectedEmpId(found.id);
  }

  async function handleCheckInClick() {
    if (!selectedEmployee || busy) return;
    if (selectedEmployee.status !== 'Active') {
      onNotify('Employee is Inactive and cannot check in.', true);
      return;
    }
    if (selectedTodayLog) {
      onNotify('Already checked in today.', true);
      return;
    }
    setBusy(true);
    try {
      await onCheckIn(selectedEmployee);
      onNotify(`Checked in: ${selectedEmployee.name} at ${nowTimeStr()}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckOutClick() {
    if (!selectedEmployee || !selectedTodayLog || busy) return;
    if (selectedTodayLog.checkOut) {
      onNotify('Already checked out today.', true);
      return;
    }
    setBusy(true);
    try {
      await onCheckOut(selectedEmployee, selectedTodayLog);
      onNotify(`Checked out: ${selectedEmployee.name} at ${nowTimeStr()}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleUnlockSubmit(e: FormEvent) {
    e.preventDefault();
    if (!kioskSettings?.kioskPinHash) {
      onUnlockKiosk();
      setShowUnlockModal(false);
      return;
    }
    const hashed = await sha256Hex(unlockPin.trim());
    if (hashed === kioskSettings.kioskPinHash) {
      setUnlockPin('');
      setShowUnlockModal(false);
      onUnlockKiosk();
      onNotify('Returned to HR Portal');
    } else {
      onNotify('Incorrect Kiosk PIN', true);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            {kioskSettings?.kioskLabel || 'Attendance Kiosk'}
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Enter an employee code to record real-time check-in and check-out.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="font-mono tabular-nums text-base font-semibold text-slate-900 bg-white border border-slate-200 px-3.5 py-2 rounded-lg">
            {clock}
          </div>
          {kioskLocked && (
            <button
              type="button"
              onClick={() => setShowUnlockModal(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Lock className="w-4 h-4" />
              Unlock HR
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Employee Lookup</h3>
            <p className="text-xs text-slate-500 mt-0.5">Search by employee ID code (e.g. EMP-101).</p>
          </div>

          <form onSubmit={handleLookup} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="EMP-101"
                className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono text-sm uppercase"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              Find
            </button>
          </form>

          {notFound && (
            <div className="p-4 rounded-lg border border-rose-200 bg-rose-50 text-sm text-rose-700">
              No employee found matching <span className="font-mono font-semibold">{codeInput}</span>.
            </div>
          )}

          {!selectedEmployee && !notFound && (
            <div className="p-6 rounded-lg border border-dashed border-slate-300 text-center text-sm text-slate-500">
              Enter an employee code above to view profile, assigned shift, and punch status.
            </div>
          )}

          {selectedEmployee && (
            <div className="space-y-4">
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 flex items-center gap-4">
                {selectedEmployee.photoUrl ? (
                  <img
                    src={selectedEmployee.photoUrl}
                    alt={selectedEmployee.name}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-lg object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-lg bg-indigo-100 text-indigo-700 font-semibold text-lg flex items-center justify-center shrink-0">
                    {getInitials(selectedEmployee.name)}
                  </div>
                )}
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold text-slate-900 truncate">{selectedEmployee.name}</p>
                  <p className="text-xs text-slate-600 font-mono tabular-nums">
                    {selectedEmployee.code}
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span
                      className={
                        selectedEmployee.status === 'Active'
                          ? 'text-emerald-700 font-medium font-sans'
                          : 'text-rose-700 font-medium font-sans'
                      }
                    >
                      {selectedEmployee.status}
                    </span>
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {selectedEmployee.department} · {selectedEmployee.designation}
                  </p>
                  <p className="text-xs text-indigo-700 font-medium pt-0.5">
                    Shift:{' '}
                    {selectedShift
                      ? `${selectedShift.name} (${selectedShift.start}–${selectedShift.end})`
                      : 'Not assigned'}
                  </p>
                </div>
              </div>

              {selectedTodayLog && (
                <div className="flex items-center justify-between text-xs text-slate-600 border-t border-slate-200 pt-3">
                  <span>
                    Check-in:{' '}
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {selectedTodayLog.checkIn}
                    </span>
                  </span>
                  <span>
                    Check-out:{' '}
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {selectedTodayLog.checkOut || 'Pending'}
                    </span>
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={busy || Boolean(selectedTodayLog) || selectedEmployee.status !== 'Active'}
                  onClick={() => void handleCheckInClick()}
                  className="py-3 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-medium transition-colors whitespace-nowrap"
                >
                  Check In
                </button>
                <button
                  type="button"
                  disabled={busy || !selectedTodayLog || Boolean(selectedTodayLog?.checkOut)}
                  onClick={() => void handleCheckOutClick()}
                  className="py-3 px-4 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-medium transition-colors whitespace-nowrap"
                >
                  Check Out
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Today&apos;s Activity</h3>
              <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">{today}</p>
            </div>
            <p className="text-xs text-slate-600 tabular-nums">
              <span className="font-semibold text-emerald-700">{todayLogs.length}</span> Present
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">Employee</th>
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-4">Check-In</th>
                  <th className="py-2.5 px-4">Check-Out</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {todayLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                      No check-ins recorded yet today.
                    </td>
                  </tr>
                ) : (
                  todayLogs.map((log) => {
                    const emp = empMap.get(log.employeeId);
                    if (!emp) return null;
                    const shift = shiftMap.get(emp.shiftId) || defaultShift;
                    const isLate = Boolean(shift && log.checkIn > shift.grace);
                    return (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {emp.name}{' '}
                          <span className="font-mono text-xs text-slate-500 ml-1">{emp.code}</span>
                        </td>
                        <td className="py-3 px-4 text-slate-600">{emp.department}</td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-800">
                          {log.checkIn}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-600">
                          {log.checkOut || '—'}
                        </td>
                        <td
                          className={`py-3 px-4 text-xs font-medium ${
                            isLate ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {isLate ? 'Late' : 'On Time'}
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

      {showUnlockModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleUnlockSubmit(e)}
            className="max-w-sm w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-semibold text-slate-900">Unlock HR Portal</h3>
              <p className="text-xs text-slate-500 mt-1">
                Enter the Kiosk PIN to exit locked Operator mode.
              </p>
            </div>
            <input
              type="password"
              required
              autoFocus
              value={unlockPin}
              onChange={(e) => setUnlockPin(e.target.value)}
              placeholder="Enter PIN"
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowUnlockModal(false);
                  setUnlockPin('');
                }}
                className="px-4 py-2 rounded-lg text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700"
              >
                Unlock
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
