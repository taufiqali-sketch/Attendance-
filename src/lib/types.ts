export type UserRole = 'pending' | 'operator' | 'hr';
export type EmployeeStatus = 'Active' | 'Inactive';
export type LeaveType = 'ANNUAL' | 'SHORT' | 'HALF';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'taufiq.ali@des-pk.com';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  id: 64,
  attendanceId: 100,
  uid: 128,
  displayName: 120,
  photoURL: 500,
  email: 254,
  shiftName: 80,
  empCode: 32,
  empName: 120,
  department: 80,
  designation: 80,
  cnic: 32,
  empPhotoDataUrl: 40000,
  leaveWindow: 60,
  leaveReason: 240,
  kioskLabel: 80,
  kioskPinHash: 128,
} as const;

export const FIELD_PATTERNS = {
  id: /^[a-zA-Z0-9_-]+$/,
  code: /^[A-Z0-9-]+$/,
  dateISO: /^\d{4}-\d{2}-\d{2}$/,
  timeHHMM: /^\d{2}:\d{2}$/,
  optionalTimeHHMM: /^(\d{2}:\d{2})?$/,
} as const;

export interface AppUser {
  uid: string;
  displayName: string;
  photoURL: string;
  role: UserRole;
  requestedAt?: unknown;
  updatedAt?: unknown;
}

export interface AppUserWithEmail extends AppUser {
  email?: string;
}

export interface Shift {
  id: string;
  name: string;
  start: string;
  grace: string;
  end: string;
  offDays: number[];
  isDefault: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Employee {
  id: string;
  code: string;
  name: string;
  department: string;
  designation: string;
  joiningDate: string;
  status: EmployeeStatus;
  shiftId: string;
  photoUrl: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  date: string;
  checkIn: string;
  checkOut: string;
  recordedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeaveRecord {
  id: string;
  employeeId: string;
  date: string;
  type: LeaveType;
  window: string;
  reason: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface KioskSettings {
  id: string;
  kioskLabel: string;
  kioskPinEnabled: boolean;
  kioskPinHash: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export type ReportType = 'daily' | 'summary' | 'late' | 'absent' | 'early' | 'missing';
export type HrTab = 'reports' | 'employees' | 'leaves' | 'shifts' | 'security';
export type PortalView = 'kiosk' | 'hr';
