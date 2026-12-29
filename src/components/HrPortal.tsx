import { useState } from 'react';
import {
  AppUserWithEmail,
  AttendanceRecord,
  Employee,
  EmployeeStatus,
  HrTab,
  KioskSettings,
  LeaveRecord,
  LeaveType,
  Shift,
  UserRole,
} from '../lib/types';
import { EmployeesTab } from './hr/EmployeesTab';
import { LeavesTab } from './hr/LeavesTab';
import { ReportsTab } from './hr/ReportsTab';
import { SecurityTab } from './hr/SecurityTab';
import { ShiftsTab } from './hr/ShiftsTab';

interface HrPortalProps {
  currentUserId: string;
  employees: Employee[];
  attendance: AttendanceRecord[];
  leaves: LeaveRecord[];
  shifts: Shift[];
  users: AppUserWithEmail[];
  kioskSettings: KioskSettings | null;
  onUpdateAttendance: (id: string, checkIn: string, checkOut: string) => Promise<void>;
  onDeleteAttendance: (id: string) => Promise<void>;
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
  onSaveLeave: (data: {
    employeeId: string;
    date: string;
    type: LeaveType;
    window: string;
    reason: string;
  }) => Promise<void>;
  onDeleteLeave: (id: string) => Promise<void>;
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
  onUpdateUserRole: (uid: string, role: UserRole) => Promise<void>;
  onSaveKioskSettings: (data: {
    kioskLabel: string;
    kioskPinEnabled: boolean;
    kioskPinHash: string;
  }) => Promise<void>;
  onEnterLockedKiosk: () => void;
  onNotify: (text: string, isError?: boolean) => void;
}

const TABS: { id: HrTab; label: string }[] = [
  { id: 'reports', label: 'Reports' },
  { id: 'employees', label: 'Employees' },
  { id: 'leaves', label: 'Leaves' },
  { id: 'shifts', label: 'Shifts' },
  { id: 'security', label: 'Security' },
];

export function HrPortal(props: HrPortalProps) {
  const [activeTab, setActiveTab] = useState<HrTab>('reports');

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'reports' && (
        <ReportsTab
          employees={props.employees}
          attendance={props.attendance}
          leaves={props.leaves}
          shifts={props.shifts}
          onUpdateAttendance={props.onUpdateAttendance}
          onDeleteAttendance={props.onDeleteAttendance}
          onNotify={props.onNotify}
        />
      )}

      {activeTab === 'employees' && (
        <EmployeesTab
          employees={props.employees}
          shifts={props.shifts}
          onSaveEmployee={props.onSaveEmployee}
          onDeleteEmployee={props.onDeleteEmployee}
          onLoadEmployeeCnic={props.onLoadEmployeeCnic}
          onBulkImportEmployees={props.onBulkImportEmployees}
          onExportEmployeesWithCnic={props.onExportEmployeesWithCnic}
          onCreateDefaultShift={props.onCreateDefaultShift}
          onNotify={props.onNotify}
        />
      )}

      {activeTab === 'leaves' && (
        <LeavesTab
          employees={props.employees}
          leaves={props.leaves}
          onSaveLeave={props.onSaveLeave}
          onDeleteLeave={props.onDeleteLeave}
          onNotify={props.onNotify}
        />
      )}

      {activeTab === 'shifts' && (
        <ShiftsTab
          shifts={props.shifts}
          employees={props.employees}
          onSaveShift={props.onSaveShift}
          onDeleteShift={props.onDeleteShift}
          onBulkAssignShift={props.onBulkAssignShift}
          onCreateDefaultShift={props.onCreateDefaultShift}
          onNotify={props.onNotify}
        />
      )}

      {activeTab === 'security' && (
        <SecurityTab
          currentUserId={props.currentUserId}
          users={props.users}
          kioskSettings={props.kioskSettings}
          onUpdateUserRole={props.onUpdateUserRole}
          onSaveKioskSettings={props.onSaveKioskSettings}
          onEnterLockedKiosk={props.onEnterLockedKiosk}
          onNotify={props.onNotify}
        />
      )}
    </div>
  );
}
