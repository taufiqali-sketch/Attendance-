import { ChangeEvent, FormEvent, useMemo, useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import {
  Employee,
  EmployeeStatus,
  FIELD_LIMITS,
  Shift,
} from '../../lib/types';
import {
  clampStr,
  compressImageToDataUrl,
  downloadCsvFile,
  getInitials,
  getNextEmployeeCode,
  getTodayISO,
  parseDelimitedLine,
  sanitizeEmployeeCode,
} from '../../lib/utils';

interface EmployeesTabProps {
  employees: Employee[];
  shifts: Shift[];
  onSaveEmployee: (data: {
    id?: string;
    code: string;
    status: EmployeeStatus;
    name: string;
    cnic: string;
    joiningDate: string;
    department: string;
    designation: string;
    shiftId: string;
    photoUrl: string;
  }) => Promise<void>;
  onDeleteEmployee: (id: string) => Promise<void>;
  onLoadEmployeeCnic: (id: string) => Promise<string>;
  onBulkImportEmployees: (
    rows: {
      code: string;
      name: string;
      cnic: string;
      department: string;
      designation: string;
      joiningDate: string;
      status: EmployeeStatus;
      shiftId: string;
    }[]
  ) => Promise<number>;
  onExportEmployeesWithCnic: () => Promise<void>;
  onCreateDefaultShift: () => Promise<void>;
  onNotify: (text: string, isError?: boolean) => void;
}

export function EmployeesTab({
  employees,
  shifts,
  onSaveEmployee,
  onDeleteEmployee,
  onLoadEmployeeCnic,
  onBulkImportEmployees,
  onExportEmployeesWithCnic,
  onCreateDefaultShift,
  onNotify,
}: EmployeesTabProps) {
  const defaultShiftId = shifts.find((s) => s.isDefault)?.id || shifts[0]?.id || '';

  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [code, setCode] = useState(() => getNextEmployeeCode(employees));
  const [status, setStatus] = useState<EmployeeStatus>('Active');
  const [name, setName] = useState('');
  const [cnic, setCnic] = useState('');
  const [joiningDate, setJoiningDate] = useState(() => getTodayISO());
  const [department, setDepartment] = useState('');
  const [designation, setDesignation] = useState('');
  const [shiftId, setShiftId] = useState(defaultShiftId);
  const [photoUrl, setPhotoUrl] = useState('');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [bulkStatus, setBulkStatus] = useState('');
  const photoInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const shiftMap = useMemo(() => {
    const map = new Map<string, Shift>();
    for (const s of shifts) map.set(s.id, s);
    return map;
  }, [shifts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...employees]
      .sort((a, b) => a.code.localeCompare(b.code))
      .filter((e) => {
        if (!q) return true;
        return [e.code, e.name, e.department, e.designation].some((v) =>
          String(v || '').toLowerCase().includes(q)
        );
      });
  }, [employees, search]);

  function resetForm(nextEmployeesList?: Employee[]) {
    setEditId(undefined);
    setCode(getNextEmployeeCode(nextEmployeesList || employees));
    setStatus('Active');
    setName('');
    setCnic('');
    setJoiningDate(getTodayISO());
    setDepartment('');
    setDesignation('');
    setShiftId(defaultShiftId);
    setPhotoUrl('');
    if (photoInputRef.current) photoInputRef.current.value = '';
  }

  async function startEdit(emp: Employee) {
    setEditId(emp.id);
    setCode(emp.code);
    setStatus(emp.status);
    setName(emp.name);
    setJoiningDate(emp.joiningDate || getTodayISO());
    setDepartment(emp.department);
    setDesignation(emp.designation);
    setShiftId(emp.shiftId || defaultShiftId);
    setPhotoUrl(emp.photoUrl || '');
    setCnic('');
    const loadedCnic = await onLoadEmployeeCnic(emp.id);
    setCnic(loadedCnic);
  }

  async function handlePhotoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file);
      setPhotoUrl(compressed);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to process photo.', true);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const resolvedShiftId = shiftId || defaultShiftId;
    if (!resolvedShiftId) {
      onNotify('Create a shift first under Shift Settings.', true);
      return;
    }
    const cleanName = clampStr(name, FIELD_LIMITS.empName);
    const cleanDept = clampStr(department, FIELD_LIMITS.department);
    const cleanDesig = clampStr(designation, FIELD_LIMITS.designation);
    const cleanCode = sanitizeEmployeeCode(code || getNextEmployeeCode(employees));

    if (!cleanName || !cleanDept || !cleanDesig || cleanCode.length < 2) {
      onNotify('Please complete all required employee fields.', true);
      return;
    }

    setSaving(true);
    try {
      await onSaveEmployee({
        id: editId,
        code: cleanCode,
        status,
        name: cleanName,
        cnic: clampStr(cnic, FIELD_LIMITS.cnic),
        joiningDate: joiningDate || getTodayISO(),
        department: cleanDept,
        designation: cleanDesig,
        shiftId: resolvedShiftId,
        photoUrl,
      });
      resetForm();
      onNotify(editId ? 'Employee updated' : 'Employee added');
    } finally {
      setSaving(false);
    }
  }

  function downloadSampleCsv() {
    downloadCsvFile(
      'employees_sample.csv',
      ['name', 'cnic', 'department', 'designation', 'joining_date', 'status'],
      [
        ['Ali Raza', '35202-1234567-1', 'IT', 'Developer', getTodayISO(), 'Active'],
        ['Sara Khan', '35202-7654321-2', 'HR', 'Executive', getTodayISO(), 'Active'],
      ]
    );
  }

  async function handleBulkCsv(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!defaultShiftId) {
      onNotify('Create a default shift before importing employees.', true);
      if (csvInputRef.current) csvInputRef.current.value = '';
      return;
    }

    try {
      const text = await file.text();
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        onNotify('CSV file has no data rows.', true);
        return;
      }

      const sep = lines[0].includes('\t') ? '\t' : ',';
      const headers = parseDelimitedLine(lines[0], sep).map((h) => h.toLowerCase());
      const colIdx = (key: string) => headers.indexOf(key);

      let maxNum = 100;
      for (const emp of employees) {
        const m = String(emp.code || '').match(/(\d+)$/);
        if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
      }

      const toImport: {
        code: string;
        name: string;
        cnic: string;
        department: string;
        designation: string;
        joiningDate: string;
        status: EmployeeStatus;
        shiftId: string;
      }[] = [];

      for (let i = 1; i < lines.length && toImport.length < 200; i++) {
        const cols = parseDelimitedLine(lines[i], sep);
        const rowName = clampStr(
          (colIdx('name') >= 0 ? cols[colIdx('name')] : cols[0]) || '',
          FIELD_LIMITS.empName
        );
        if (!rowName) continue;
        maxNum += 1;
        const rawJoining = colIdx('joining_date') >= 0 ? cols[colIdx('joining_date')] || '' : '';
        const rawStatus = colIdx('status') >= 0 ? cols[colIdx('status')] || '' : '';
        toImport.push({
          code: `EMP-${maxNum}`,
          name: rowName,
          cnic: clampStr(colIdx('cnic') >= 0 ? cols[colIdx('cnic')] || '' : '', FIELD_LIMITS.cnic),
          department: clampStr(
            (colIdx('department') >= 0 ? cols[colIdx('department')] : '') || 'General',
            FIELD_LIMITS.department
          ),
          designation: clampStr(
            (colIdx('designation') >= 0 ? cols[colIdx('designation')] : '') || 'Staff',
            FIELD_LIMITS.designation
          ),
          joiningDate: /^\d{4}-\d{2}-\d{2}$/.test(rawJoining) ? rawJoining : getTodayISO(),
          status: /inactive/i.test(rawStatus) ? 'Inactive' : 'Active',
          shiftId: defaultShiftId,
        });
      }

      if (toImport.length === 0) {
        onNotify('No valid rows found in CSV.', true);
        return;
      }

      const added = await onBulkImportEmployees(toImport);
      setBulkStatus(`Imported ${added} employees with auto-assigned codes.`);
      onNotify(`Imported ${added} employees`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to import CSV.', true);
    } finally {
      if (csvInputRef.current) csvInputRef.current.value = '';
    }
  }

  return (
    <div className="space-y-6">
      {shifts.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-slate-700">
            Create at least one work shift before adding or importing employees.
          </p>
          <button
            type="button"
            onClick={() => void onCreateDefaultShift()}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium whitespace-nowrap"
          >
            Create Default General Shift
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">
              {editId ? 'Edit Employee' : 'Add Employee'}
            </h3>
            <button
              type="button"
              onClick={() => resetForm()}
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              Clear
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Employee Code
                </label>
                <input
                  type="text"
                  value={editId ? code : code || getNextEmployeeCode(employees)}
                  onChange={(e) => setCode(sanitizeEmployeeCode(e.target.value))}
                  readOnly={!editId}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-mono text-sm font-medium text-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as EmployeeStatus)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Full Name *</label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.empName}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  CNIC (HR-only)
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.cnic}
                  value={cnic}
                  onChange={(e) => setCnic(e.target.value)}
                  placeholder="35202-xxxxxxx-x"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Joining Date
                </label>
                <input
                  type="date"
                  value={joiningDate}
                  onChange={(e) => setJoiningDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Department *
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.department}
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Designation *
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.designation}
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Shift *</label>
              <select
                required
                value={shiftId || defaultShiftId}
                onChange={(e) => setShiftId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {shifts.length === 0 ? (
                  <option value="">No shifts available</option>
                ) : (
                  shifts.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.start}–{s.end})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Photo (Optional, auto-compressed)
              </label>
              <div className="flex items-center gap-3">
                {photoUrl ? (
                  <img
                    src={photoUrl}
                    alt="Employee preview"
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-slate-100 text-slate-500 text-xs font-semibold flex items-center justify-center shrink-0">
                    {getInitials(name || 'EM')}
                  </div>
                )}
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handlePhotoChange(e)}
                  className="text-xs text-slate-600 min-w-0"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving || shifts.length === 0}
              className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-medium transition-colors"
            >
              {saving ? 'Saving...' : editId ? 'Update Employee' : 'Save Employee'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Bulk Employee Upload (CSV / TSV)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Auto-assigns sequential employee codes. Max 200 rows per batch.
                </p>
              </div>
              <button
                type="button"
                onClick={downloadSampleCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Sample CSV
              </button>
            </div>
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-medium cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5" />
              Choose CSV / TSV File
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,.tsv,.txt"
                onChange={(e) => void handleBulkCsv(e)}
                className="hidden"
              />
            </label>
            {bulkStatus && <p className="text-xs text-emerald-700 font-medium">{bulkStatus}</p>}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-semibold text-slate-900">
                Employee Roster{' '}
                <span className="text-xs font-normal text-slate-500 tabular-nums ml-1">
                  ({filtered.length})
                </span>
              </h3>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search code, name, dept..."
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs w-48"
                />
                <button
                  type="button"
                  onClick={() => void onExportEmployeesWithCnic()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-medium whitespace-nowrap"
                >
                  Export CSV
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4">Code</th>
                    <th className="py-2.5 px-4">Employee</th>
                    <th className="py-2.5 px-4">Dept / Role</th>
                    <th className="py-2.5 px-4">Shift</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        No employees in database yet. Add one or upload a CSV file.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((emp) => {
                      const shift = shiftMap.get(emp.shiftId);
                      return (
                        <tr key={emp.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono tabular-nums text-xs font-medium text-indigo-700">
                            {emp.code}
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-900">{emp.name}</td>
                          <td className="py-3 px-4 text-xs text-slate-600">
                            {emp.department} · {emp.designation}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600">
                            {shift ? shift.name : '—'}
                          </td>
                          <td
                            className={`py-3 px-4 text-xs font-medium ${
                              emp.status === 'Active' ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {emp.status}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                            <button
                              type="button"
                              onClick={() => void startEdit(emp)}
                              className="px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteEmployee(emp.id)}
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
    </div>
  );
}
