import { FormEvent, useMemo, useState } from 'react';
import { Download, Printer, Trash2 } from 'lucide-react';
import {
  AttendanceRecord,
  Employee,
  FIELD_PATTERNS,
  LeaveRecord,
  ReportType,
  Shift,
} from '../../lib/types';
import { downloadCsvFile, getMonthRange, getTodayISO } from '../../lib/utils';

interface ReportsTabProps {
  employees: Employee[];
  attendance: AttendanceRecord[];
  leaves: LeaveRecord[];
  shifts: Shift[];
  onUpdateAttendance: (id: string, checkIn: string, checkOut: string) => Promise<void>;
  onDeleteAttendance: (id: string) => Promise<void>;
  onNotify: (text: string, isError?: boolean) => void;
}

export function ReportsTab({
  employees,
  attendance,
  leaves,
  shifts,
  onUpdateAttendance,
  onDeleteAttendance,
  onNotify,
}: ReportsTabProps) {
  const [reportType, setReportType] = useState<ReportType>('daily');
  const [refDate, setRefDate] = useState(() => getTodayISO());
  const [department, setDepartment] = useState('');
  const [search, setSearch] = useState('');
  const defaultRange = useMemo(() => getMonthRange(getTodayISO()), []);
  const [summaryStart, setSummaryStart] = useState(defaultRange.start);
  const [summaryEnd, setSummaryEnd] = useState(defaultRange.end);

  const [editingRecord, setEditingRecord] = useState<{
    record: AttendanceRecord;
    empName: string;
    checkIn: string;
    checkOut: string;
  } | null>(null);

  const departments = useMemo(
    () => Array.from(new Set(employees.map((e) => e.department).filter(Boolean))).sort(),
    [employees]
  );

  const shiftMap = useMemo(() => {
    const map = new Map<string, Shift>();
    for (const s of shifts) map.set(s.id, s);
    return map;
  }, [shifts]);

  const defaultShift = useMemo(
    () => shifts.find((s) => s.isDefault) || shifts[0] || null,
    [shifts]
  );

  const empMap = useMemo(() => {
    const map = new Map<string, Employee>();
    for (const e of employees) map.set(e.id, e);
    return map;
  }, [employees]);

  const kpis = useMemo(() => {
    const active = employees.filter((e) => e.status === 'Active');
    const dayLogs = attendance.filter((a) => a.date === refDate);
    const presentIds = new Set(dayLogs.map((a) => a.employeeId));
    const lateCount = dayLogs.filter((a) => {
      const emp = empMap.get(a.employeeId);
      const shift = emp ? shiftMap.get(emp.shiftId) || defaultShift : defaultShift;
      return Boolean(shift && a.checkIn > shift.grace);
    }).length;
    const absentCount = active.filter((e) => !presentIds.has(e.id)).length;
    return {
      total: active.length,
      present: dayLogs.length,
      late: lateCount,
      absent: absentCount,
    };
  }, [employees, attendance, refDate, empMap, shiftMap, defaultShift]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (department && e.department !== department) return false;
      if (!q) return true;
      return [e.code, e.name, e.department, e.designation].some((v) =>
        String(v || '').toLowerCase().includes(q)
      );
    });
  }, [employees, department, search]);

  const summaryRows = useMemo(() => {
    if (reportType !== 'summary') return [];
    const dates: string[] = [];
    const cur = new Date(`${summaryStart}T00:00:00`);
    const endD = new Date(`${summaryEnd}T00:00:00`);
    while (cur <= endD && dates.length < 366) {
      dates.push(cur.toISOString().slice(0, 10));
      cur.setDate(cur.getDate() + 1);
    }
    const dateSet = new Set(dates);

    return filteredEmployees.map((emp) => {
      const shift = shiftMap.get(emp.shiftId) || defaultShift;
      const offDays = new Set(shift?.offDays ?? [0]);
      const empAtt = attendance.filter((a) => a.employeeId === emp.id && dateSet.has(a.date));
      const empLeaves = leaves.filter((l) => l.employeeId === emp.id && dateSet.has(l.date));
      const presentDays = empAtt.length;
      const lateCount = empAtt.filter((a) => shift && a.checkIn > shift.grace).length;
      const annual = empLeaves.filter((l) => l.type === 'ANNUAL').length;
      const short = empLeaves.filter((l) => l.type === 'SHORT').length;
      const half = empLeaves.filter((l) => l.type === 'HALF').length;
      const credit = annual + half * 0.5;
      const workingDays = dates.filter((d) => {
        const dow = new Date(`${d}T00:00:00`).getDay();
        return !offDays.has(dow) && (!emp.joiningDate || d >= emp.joiningDate);
      }).length;
      const absentDays = Math.max(0, Number((workingDays - presentDays - credit).toFixed(1)));
      return { emp, presentDays, absentDays, annual, short, half, lateCount };
    });
  }, [reportType, summaryStart, summaryEnd, filteredEmployees, shiftMap, defaultShift, attendance, leaves]);

  const dailyRows = useMemo(() => {
    if (reportType === 'summary') return [];
    const filteredSet = new Set(filteredEmployees.map((e) => e.id));

    if (reportType === 'absent') {
      const presentSet = new Set(
        attendance.filter((a) => a.date === refDate).map((a) => a.employeeId)
      );
      return filteredEmployees
        .filter((e) => e.status === 'Active' && !presentSet.has(e.id))
        .map((emp) => ({
          emp,
          record: null as AttendanceRecord | null,
          checkIn: '—',
          checkOut: '—',
          status: 'Absent',
          statusClass: 'text-rose-700',
        }));
    }

    const out: {
      emp: Employee;
      record: AttendanceRecord | null;
      checkIn: string;
      checkOut: string;
      status: string;
      statusClass: string;
    }[] = [];

    for (const log of attendance) {
      if (log.date !== refDate || !filteredSet.has(log.employeeId)) continue;
      const emp = empMap.get(log.employeeId);
      if (!emp) continue;
      const shift = shiftMap.get(emp.shiftId) || defaultShift;
      const isLate = Boolean(shift && log.checkIn > shift.grace);
      const isEarly = Boolean(log.checkOut && shift && log.checkOut < shift.end);
      const isMissing = !log.checkOut;

      if (reportType === 'late' && !isLate) continue;
      if (reportType === 'early' && !isEarly) continue;
      if (reportType === 'missing' && !isMissing) continue;

      const status = isLate ? 'Late' : isMissing ? 'Missing Out' : isEarly ? 'Early Out' : 'Present';
      const statusClass = isLate
        ? 'text-amber-700'
        : isMissing
        ? 'text-slate-600'
        : isEarly
        ? 'text-indigo-700'
        : 'text-emerald-700';

      out.push({
        emp,
        record: log,
        checkIn: log.checkIn,
        checkOut: log.checkOut || '—',
        status,
        statusClass,
      });
    }
    return out;
  }, [reportType, filteredEmployees, attendance, refDate, empMap, shiftMap, defaultShift]);

  function handleExportCsv() {
    if (reportType === 'summary') {
      downloadCsvFile(
        `attendance_summary_${summaryStart}_to_${summaryEnd}.csv`,
        ['Employee Code', 'Name', 'Department', 'Present Days', 'Absent Days', 'Annual', 'Short', 'Half', 'Late'],
        summaryRows.map((r) => [
          r.emp.code,
          r.emp.name,
          r.emp.department,
          r.presentDays,
          r.absentDays,
          r.annual,
          r.short,
          r.half,
          r.lateCount,
        ])
      );
      return;
    }
    downloadCsvFile(
      `attendance_${reportType}_${refDate}.csv`,
      ['Date', 'Employee Code', 'Name', 'Department', 'Check-In', 'Check-Out', 'Status'],
      dailyRows.map((r) => [
        refDate,
        r.emp.code,
        r.emp.name,
        r.emp.department,
        r.checkIn,
        r.checkOut,
        r.status,
      ])
    );
  }

  function resetFilters() {
    setReportType('daily');
    setRefDate(getTodayISO());
    setDepartment('');
    setSearch('');
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingRecord) return;
    if (!FIELD_PATTERNS.timeHHMM.test(editingRecord.checkIn)) {
      onNotify('Check-in must be in HH:MM format.', true);
      return;
    }
    if (!FIELD_PATTERNS.optionalTimeHHMM.test(editingRecord.checkOut)) {
      onNotify('Check-out must be blank or HH:MM format.', true);
      return;
    }
    await onUpdateAttendance(editingRecord.record.id, editingRecord.checkIn, editingRecord.checkOut);
    setEditingRecord(null);
    onNotify('Attendance record updated');
  }

  const reportTitle =
    reportType === 'summary'
      ? `Attendance Summary (${summaryStart} to ${summaryEnd})`
      : reportType === 'late'
      ? `Late Comers (${refDate})`
      : reportType === 'absent'
      ? `Absent Employees (${refDate})`
      : reportType === 'early'
      ? `Early Check-out (${refDate})`
      : reportType === 'missing'
      ? `Missing Check-out (${refDate})`
      : `Daily Attendance (${refDate})`;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setReportType('daily')}
          className="text-left bg-white rounded-xl border border-slate-200 p-5 hover:border-slate-400 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">Total Active Employees</p>
          <p className="text-3xl font-semibold text-slate-900 font-mono tabular-nums mt-1.5">
            {kpis.total}
          </p>
          <p className="text-xs text-slate-400 mt-1">View daily attendance</p>
        </button>

        <button
          type="button"
          onClick={() => setReportType('daily')}
          className="text-left bg-white rounded-xl border border-slate-200 p-5 hover:border-emerald-400 transition-colors"
        >
          <p className="text-xs font-medium text-emerald-700">Present</p>
          <p className="text-3xl font-semibold text-emerald-700 font-mono tabular-nums mt-1.5">
            {kpis.present}
          </p>
          <p className="text-xs text-slate-400 mt-1">{refDate}</p>
        </button>

        <button
          type="button"
          onClick={() => setReportType('late')}
          className="text-left bg-white rounded-xl border border-slate-200 p-5 hover:border-amber-400 transition-colors"
        >
          <p className="text-xs font-medium text-amber-700">Late Comers</p>
          <p className="text-3xl font-semibold text-amber-700 font-mono tabular-nums mt-1.5">
            {kpis.late}
          </p>
          <p className="text-xs text-slate-400 mt-1">Filter late arrivals</p>
        </button>

        <button
          type="button"
          onClick={() => setReportType('absent')}
          className="text-left bg-white rounded-xl border border-slate-200 p-5 hover:border-rose-400 transition-colors"
        >
          <p className="text-xs font-medium text-rose-700">Absent</p>
          <p className="text-3xl font-semibold text-rose-700 font-mono tabular-nums mt-1.5">
            {kpis.absent}
          </p>
          <p className="text-xs text-slate-400 mt-1">Filter absent list</p>
        </button>
      </div>

      <div className="no-print bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Report Type</label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value as ReportType)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="daily">Daily Attendance</option>
              <option value="summary">Attendance Summary</option>
              <option value="late">Late Comers List</option>
              <option value="absent">Absent List</option>
              <option value="early">Early Check-out</option>
              <option value="missing">Missing Check-out</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Reference Date</label>
            <input
              type="date"
              value={refDate}
              onChange={(e) => setRefDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Department</label>
            <select
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Search</label>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Code, name, role"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={resetFilters}
              className="w-full px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium transition-colors"
            >
              Reset Filters
            </button>
          </div>
        </div>

        {reportType === 'summary' && (
          <div className="flex flex-wrap items-end gap-3 pt-3 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Summary Start</label>
              <input
                type="date"
                value={summaryStart}
                onChange={(e) => setSummaryStart(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Summary End</label>
              <input
                type="date"
                value={summaryEnd}
                onChange={(e) => setSummaryEnd(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const range = getMonthRange(refDate);
                setSummaryStart(range.start);
                setSummaryEnd(range.end);
              }}
              className="px-3.5 py-2 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-medium transition-colors"
            >
              Current Month
            </button>
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">{reportTitle}</h3>
            <p className="text-xs text-slate-500 tabular-nums mt-0.5">
              {reportType === 'summary'
                ? `${summaryRows.length} employees`
                : `${dailyRows.length} records`}
            </p>
          </div>
          <div className="no-print flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / PDF
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          {reportType === 'summary' ? (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">Code</th>
                  <th className="py-2.5 px-4">Employee</th>
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-4 text-right">Present Days</th>
                  <th className="py-2.5 px-4 text-right">Absent Days</th>
                  <th className="py-2.5 px-4 text-right">Leaves (A/S/H)</th>
                  <th className="py-2.5 px-4 text-right">Late</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summaryRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      No employees match the current filters.
                    </td>
                  </tr>
                ) : (
                  summaryRows.map((r) => (
                    <tr key={r.emp.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs font-medium text-indigo-700">
                        {r.emp.code}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">{r.emp.name}</td>
                      <td className="py-3 px-4 text-slate-600">{r.emp.department}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-emerald-700">
                        {r.presentDays}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-rose-700">
                        {r.absentDays}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-600">
                        {r.annual}/{r.short}/{r.half}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-amber-700">
                        {r.lateCount}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">Code</th>
                  <th className="py-2.5 px-4">Employee</th>
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-4">Check-In</th>
                  <th className="py-2.5 px-4">Check-Out</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="no-print py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dailyRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      No records match the current filter.
                    </td>
                  </tr>
                ) : (
                  dailyRows.map((r) => (
                    <tr key={r.record?.id || r.emp.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs font-medium text-indigo-700">
                        {r.emp.code}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">{r.emp.name}</td>
                      <td className="py-3 px-4 text-slate-600">{r.emp.department}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-800">
                        {r.checkIn}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-600">
                        {r.checkOut}
                      </td>
                      <td className={`py-3 px-4 text-xs font-medium ${r.statusClass}`}>
                        {r.status}
                      </td>
                      <td className="no-print py-3 px-4 text-right whitespace-nowrap">
                        {r.record ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setEditingRecord({
                                  record: r.record!,
                                  empName: r.emp.name,
                                  checkIn: r.record!.checkIn,
                                  checkOut: r.record!.checkOut,
                                })
                              }
                              className="px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete attendance record for ${r.emp.name}`}
                              onClick={() => void onDeleteAttendance(r.record!.id)}
                              className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {editingRecord && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void saveEdit(e)}
            className="max-w-sm w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-semibold text-slate-900">Edit Attendance Record</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {editingRecord.empName} · {editingRecord.record.date}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Check-In</label>
                <input
                  type="time"
                  required
                  value={editingRecord.checkIn}
                  onChange={(e) =>
                    setEditingRecord({ ...editingRecord, checkIn: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Check-Out</label>
                <input
                  type="time"
                  value={editingRecord.checkOut}
                  onChange={(e) =>
                    setEditingRecord({ ...editingRecord, checkOut: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="px-4 py-2 rounded-lg text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
