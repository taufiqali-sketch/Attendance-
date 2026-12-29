import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { LogOut } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HrPortal } from './components/HrPortal';
import { KioskView } from './components/KioskView';
import { LoginView } from './components/LoginView';
import { Toast, ToastMessage } from './components/Toast';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './lib/firebase';
import {
  AppUser,
  AppUserWithEmail,
  AttendanceRecord,
  BOOTSTRAPPED_ADMIN_EMAIL,
  Employee,
  EmployeeStatus,
  FIELD_LIMITS,
  KioskSettings,
  LeaveRecord,
  LeaveType,
  PortalView,
  Shift,
  UserRole,
} from './lib/types';
import {
  clampStr,
  downloadCsvFile,
  extractFriendlyError,
  getTodayISO,
  makeSafeId,
  nowTimeStr,
} from './lib/utils';

function AttendanceApp() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [roleReady, setRoleReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [portal, setPortal] = useState<PortalView>('kiosk');
  const [kioskLocked, setKioskLocked] = useState(false);

  const [shifts, setShifts] = useState<Shift[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [users, setUsers] = useState<AppUserWithEmail[]>([]);
  const [kioskSettings, setKioskSettings] = useState<KioskSettings | null>(null);

  const [toast, setToast] = useState<ToastMessage | null>(null);

  const notify = useCallback((text: string, isError = false) => {
    const id = Date.now();
    setToast({ id, text, isError });
    window.setTimeout(() => {
      setToast((prev) => (prev && prev.id === id ? null : prev));
    }, 3400);
  }, []);

  const isBootstrappedAdmin = Boolean(
    firebaseUser?.emailVerified && firebaseUser.email === BOOTSTRAPPED_ADMIN_EMAIL
  );
  const effectiveRole: UserRole = isBootstrappedAdmin ? 'hr' : appUser?.role || 'pending';
  const isHr = effectiveRole === 'hr';
  const isOperator = effectiveRole === 'operator';
  const isStaff = isHr || isOperator;

  // Auth listener & profile registration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      setRoleReady(false);
      setAppUser(null);

      if (!user) {
        setShifts([]);
        setEmployees([]);
        setAttendance([]);
        setLeaves([]);
        setUsers([]);
        setKioskSettings(null);
        setKioskLocked(false);
        return;
      }

      if (!user.emailVerified) {
        setAuthError('Your Google email address must be verified to access this system.');
        setRoleReady(true);
        return;
      }

      setAuthError(null);
      const userRef = doc(db, 'users', user.uid);
      const privateRef = doc(db, 'users', user.uid, 'private', 'info');
      const displayName = clampStr(user.displayName || user.email || 'Staff User', FIELD_LIMITS.displayName);
      const photoURL = (user.photoURL || '').slice(0, FIELD_LIMITS.photoURL);
      const email = (user.email || '').slice(0, FIELD_LIMITS.email);
      const desiredRole: UserRole = user.email === BOOTSTRAPPED_ADMIN_EMAIL ? 'hr' : 'pending';

      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const batch = writeBatch(db);
          batch.set(userRef, {
            uid: user.uid,
            displayName,
            photoURL,
            role: desiredRole,
            requestedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(privateRef, {
            uid: user.uid,
            email,
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
        } else {
          const existing = snap.data() as AppUser;
          if (existing.displayName !== displayName || existing.photoURL !== photoURL) {
            await updateDoc(userRef, {
              displayName,
              photoURL,
              updatedAt: serverTimestamp(),
            });
          }
          const privSnap = await getDoc(privateRef);
          if (!privSnap.exists()) {
            await setDoc(privateRef, {
              uid: user.uid,
              email,
              updatedAt: serverTimestamp(),
            });
          } else if (privSnap.data().email !== email) {
            await updateDoc(privateRef, {
              email,
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      }
    });
    return unsub;
  }, []);

  // Subscribe to own user doc for live role updates
  const uid = firebaseUser?.uid || '';
  const emailVerified = Boolean(firebaseUser?.emailVerified);
  useEffect(() => {
    if (!authReady || !uid || !emailVerified) return;
    const unsub = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as AppUser;
          setAppUser(data);
          setRoleReady(true);
          if (
            data.role === 'hr' ||
            auth.currentUser?.email === BOOTSTRAPPED_ADMIN_EMAIL
          ) {
            setPortal((prev) => (prev === 'kiosk' ? 'hr' : prev));
          } else {
            setPortal('kiosk');
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    );
    return unsub;
  }, [authReady, uid, emailVerified]);

  // Staff live collections: shifts, employees, attendance
  useEffect(() => {
    if (!authReady || !roleReady || !uid || !isStaff) return;

    const unsubShifts = onSnapshot(
      query(collection(db, 'shifts'), limit(50)),
      (snap) => setShifts(snap.docs.map((d) => d.data() as Shift)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'shifts')
    );

    const unsubEmployees = onSnapshot(
      query(collection(db, 'employees'), limit(500)),
      (snap) => setEmployees(snap.docs.map((d) => d.data() as Employee)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'employees')
    );

    const unsubAttendance = onSnapshot(
      query(collection(db, 'attendance'), limit(1000)),
      (snap) => setAttendance(snap.docs.map((d) => d.data() as AttendanceRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'attendance')
    );

    return () => {
      unsubShifts();
      unsubEmployees();
      unsubAttendance();
    };
  }, [authReady, roleReady, uid, isStaff]);

  // HR-only live collections: leaves, users, settings/kiosk
  useEffect(() => {
    if (!authReady || !roleReady || !uid || !isHr) return;

    const unsubLeaves = onSnapshot(
      query(collection(db, 'leaves'), limit(500)),
      (snap) => setLeaves(snap.docs.map((d) => d.data() as LeaveRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'leaves')
    );

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(100)),
      (snap) => {
        const docs = snap.docs.map((d) => d.data() as AppUser);
        void Promise.all(
          docs.map(async (u) => {
            try {
              const pSnap = await getDoc(doc(db, 'users', u.uid, 'private', 'info'));
              return {
                ...u,
                email: pSnap.exists() ? String(pSnap.data().email || '') : '',
              };
            } catch {
              return { ...u, email: '' };
            }
          })
        ).then((enriched) => setUsers(enriched));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'kiosk'),
      (snap) => {
        setKioskSettings(snap.exists() ? (snap.data() as KioskSettings) : null);
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'settings/kiosk')
    );

    return () => {
      unsubLeaves();
      unsubUsers();
      unsubSettings();
    };
  }, [authReady, roleReady, uid, isHr]);

  async function handleSignIn() {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed. Please try again.');
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    await signOut(auth);
    setKioskLocked(false);
    setPortal('kiosk');
  }

  async function handleCreateDefaultShift() {
    if (!uid) return;
    const id = 'SHIFT-GEN';
    try {
      await setDoc(doc(db, 'shifts', id), {
        id,
        name: 'General Shift',
        start: '09:00',
        grace: '09:15',
        end: '17:00',
        offDays: [0],
        isDefault: true,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      notify('Default General Shift created');
    } catch (err) {
      notify(extractFriendlyError(err), true);
    }
  }

  async function handleSaveShift(shift: {
    id?: string;
    name: string;
    start: string;
    grace: string;
    end: string;
    offDays: number[];
    isDefault: boolean;
  }) {
    if (!uid) return;
    const shiftId = shift.id || makeSafeId('SHIFT');
    try {
      const batch = writeBatch(db);
      if (shift.isDefault) {
        for (const existing of shifts) {
          if (existing.id !== shiftId && existing.isDefault) {
            batch.update(doc(db, 'shifts', existing.id), {
              isDefault: false,
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
      if (shift.id) {
        batch.update(doc(db, 'shifts', shiftId), {
          name: shift.name,
          start: shift.start,
          grace: shift.grace,
          end: shift.end,
          offDays: shift.offDays,
          isDefault: shift.isDefault,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'shifts', shiftId), {
          id: shiftId,
          name: shift.name,
          start: shift.start,
          grace: shift.grace,
          end: shift.end,
          offDays: shift.offDays,
          isDefault: shift.isDefault,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      notify(extractFriendlyError(err), true);
      throw err;
    }
  }

  async function handleDeleteShift(id: string) {
    try {
      await deleteDoc(doc(db, 'shifts', id));
    } catch (err) {
      notify(extractFriendlyError(err), true);
    }
  }

  async function handleBulkAssignShift(department: string, shiftId: string) {
    try {
      const targets = employees.filter((e) => e.department === department);
      const batch = writeBatch(db);
      for (const emp of targets) {
        batch.update(doc(db, 'employees', emp.id), {
          shiftId,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      notify(extractFriendlyError(err), true);
    }
  }

  async function handleLoadEmployeeCnic(empId: string): Promise<string> {
    try {
      const snap = await getDoc(doc(db, 'employees', empId, 'private', 'info'));
      return snap.exists() ? String(snap.data().cnic || '') : '';
    } catch {
      return '';
    }
  }

  async function handleSaveEmployee(data: {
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
  }) {
    if (!uid) return;
    const empId = data.id || makeSafeId('EMP');
    try {
      const batch = writeBatch(db);
      const empRef = doc(db, 'employees', empId);
      const privRef = doc(db, 'employees', empId, 'private', 'info');

      if (data.id) {
        batch.update(empRef, {
          code: data.code,
          status: data.status,
          name: data.name,
          joiningDate: data.joiningDate,
          department: data.department,
          designation: data.designation,
          shiftId: data.shiftId,
          photoUrl: data.photoUrl,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(empRef, {
          id: empId,
          code: data.code,
          status: data.status,
          name: data.name,
          joiningDate: data.joiningDate,
          department: data.department,
          designation: data.designation,
          shiftId: data.shiftId,
          photoUrl: data.photoUrl,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const privSnap = await getDoc(privRef);
      if (privSnap.exists()) {
        batch.update(privRef, {
          cnic: data.cnic,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(privRef, {
          employeeId: empId,
          cnic: data.cnic,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
    } catch (err) {
      notify(extractFriendlyError(err), true);
      throw err;
    }
  }

  async function handleDeleteEmployee(id: string) {
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'employees', id, 'private', 'info'));
      batch.delete(doc(db, 'employees', id));
      await batch.commit();
      notify('Employee deleted');
    } catch (err) {
      notify(extractFriendlyError(err), true);
    }
  }

  async function handleBulkImportEmployees(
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
  ): Promise<number> {
    if (!uid) return 0;
    try {
      // Chunk batches to stay safely within Firestore's 500-op batch limit (2 writes per row)
      const chunkSize = 150;
      for (let i = 0; i < rows.length; i += chunkSize) {
        const chunk = rows.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        for (const r of chunk) {
          const empId = makeSafeId('EMP');
          batch.set(doc(db, 'employees', empId), {
            id: empId,
            code: r.code,
            name: r.name,
            department: r.department,
            designation: r.designation,
            joiningDate: r.joiningDate,
            status: r.status,
            shiftId: r.shiftId,
            photoUrl: '',
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'employees', empId, 'private', 'info'), {
            employeeId: empId,
            cnic: r.cnic,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      return rows.length;
    } catch (err) {
      notify(extractFriendlyError(err), true);
      throw err;
    }
  }

  async function handleExportEmployeesWithCnic() {
    try {
      const cnicPairs = await Promise.all(
        employees.map(async (e) => {
          const c = await handleLoadEmployeeCnic(e.id);
          return [e.id, c] as const;
        })
      );
      const cnicMap = new Map<string, string>(cnicPairs);
      downloadCsvFile(
        `employees_${getTodayISO()}.csv`,
        ['Employee Code', 'Name', 'CNIC', 'Department', 'Designation', 'Joining Date', 'Status'],
        employees.map((e) => [
          e.code,
          e.name,
          cnicMap.get(e.id) || '',
          e.department,
          e.designation,
          e.joiningDate,
          e.status,
        ])
      );
    } catch (err) {
      notify(extractFriendlyError(err), true);
    }
  }

  async function handleCheckIn(employee: Employee) {
    if (!uid) return;
    const today = getTodayISO();
    const attId = `${employee.id}_${today}`;
    try {
      await setDoc(doc(db, 'attendance', attId), {
        id: attId,
        employeeId: employee.id,
        date: today,
        checkIn: nowTimeStr(),
        checkOut: '',
        recordedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      notify(extractFriendlyError(err), true);
      throw err;
    }
  }

  async function handleCheckOut(_employee: Employee, record: AttendanceRecord) {
    try {
      await updateDoc(doc(db, 'attendance', record.id), {
        checkOut: nowTimeStr(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      notify(extractFriendlyError(err), true);
      throw err;
    }
  }

  async function handleUpdateAttendance(id: string, checkIn: string, checkOut: string) {
    try {
      await updateDoc(doc(db, 'attendance', id), {
        checkIn,
        checkOut,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      notify(extractFriendlyError(err), true);
      throw err;
    }
  }

  async function handleDeleteAttendance(id: string) {
    try {
      await deleteDoc(doc(db, 'attendance', id));
      notify('Attendance record deleted');
    } catch (err) {
      notify(extractFriendlyError(err), true);
    }
  }

  async function handleSaveLeave(data: {
    employeeId: string;
    date: string;
    type: LeaveType;
    window: string;
    reason: string;
  }) {
    if (!uid) return;
    const leaveId = makeSafeId('LV');
    try {
      await setDoc(doc(db, 'leaves', leaveId), {
        id: leaveId,
        employeeId: data.employeeId,
        date: data.date,
        type: data.type,
        window: data.window,
        reason: data.reason,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      notify(extractFriendlyError(err), true);
      throw err;
    }
  }

  async function handleDeleteLeave(id: string) {
    try {
      await deleteDoc(doc(db, 'leaves', id));
      notify('Leave record deleted');
    } catch (err) {
      notify(extractFriendlyError(err), true);
    }
  }

  async function handleUpdateUserRole(targetUid: string, role: UserRole) {
    try {
      await updateDoc(doc(db, 'users', targetUid), {
        role,
        updatedAt: serverTimestamp(),
      });
      notify('User role updated');
    } catch (err) {
      notify(extractFriendlyError(err), true);
    }
  }

  async function handleSaveKioskSettings(data: {
    kioskLabel: string;
    kioskPinEnabled: boolean;
    kioskPinHash: string;
  }) {
    if (!uid) return;
    try {
      const ref = doc(db, 'settings', 'kiosk');
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          kioskLabel: data.kioskLabel,
          kioskPinEnabled: data.kioskPinEnabled,
          kioskPinHash: data.kioskPinHash,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          id: 'kiosk',
          kioskLabel: data.kioskLabel,
          kioskPinEnabled: data.kioskPinEnabled,
          kioskPinHash: data.kioskPinHash,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      notify(extractFriendlyError(err), true);
      throw err;
    }
  }

  // Unauthenticated or awaiting role check
  if (!authReady || (firebaseUser && !roleReady && firebaseUser.emailVerified)) {
    return (
      <LoginView
        loading
        signingIn={false}
        error={null}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  if (!firebaseUser || !firebaseUser.emailVerified) {
    return (
      <LoginView
        loading={false}
        signingIn={signingIn}
        error={authError}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  if (!isStaff) {
    return (
      <LoginView
        loading={false}
        signingIn={false}
        error={null}
        pendingUser={{
          displayName: appUser?.displayName || firebaseUser.displayName || 'Staff Member',
          email: firebaseUser.email || '',
          role: effectiveRole,
        }}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  const activePortal: PortalView = isHr ? portal : 'kiosk';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <div className="text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Attendance Manager
          </div>

          <nav className="flex items-center gap-6 text-sm font-medium text-slate-600">
            {isHr && !kioskLocked && (
              <>
                <button
                  type="button"
                  onClick={() => setPortal('hr')}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors ${
                    activePortal === 'hr'
                      ? 'text-slate-900 border-b-2 border-indigo-600'
                      : 'hover:text-slate-900'
                  }`}
                >
                  HR Portal
                </button>
                <button
                  type="button"
                  onClick={() => setPortal('kiosk')}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors ${
                    activePortal === 'kiosk'
                      ? 'text-slate-900 border-b-2 border-indigo-600'
                      : 'hover:text-slate-900'
                  }`}
                >
                  Operator Kiosk
                </button>
              </>
            )}
            {(!isHr || kioskLocked) && (
              <span className="text-slate-900 whitespace-nowrap shrink-0">Operator Kiosk</span>
            )}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap truncate max-w-[180px]">
              {isHr ? 'HR Admin' : 'Operator'} · {firebaseUser.displayName || firebaseUser.email}
            </span>
            {!kioskLocked && (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {activePortal === 'kiosk' ? (
          <KioskView
            employees={employees}
            shifts={shifts}
            attendance={attendance}
            kioskSettings={kioskSettings}
            kioskLocked={kioskLocked}
            onUnlockKiosk={() => {
              setKioskLocked(false);
              setPortal('hr');
            }}
            onCheckIn={handleCheckIn}
            onCheckOut={handleCheckOut}
            onNotify={notify}
          />
        ) : (
          <HrPortal
            currentUserId={uid}
            employees={employees}
            attendance={attendance}
            leaves={leaves}
            shifts={shifts}
            users={users}
            kioskSettings={kioskSettings}
            onUpdateAttendance={handleUpdateAttendance}
            onDeleteAttendance={handleDeleteAttendance}
            onSaveEmployee={handleSaveEmployee}
            onDeleteEmployee={handleDeleteEmployee}
            onLoadEmployeeCnic={handleLoadEmployeeCnic}
            onBulkImportEmployees={handleBulkImportEmployees}
            onExportEmployeesWithCnic={handleExportEmployeesWithCnic}
            onSaveLeave={handleSaveLeave}
            onDeleteLeave={handleDeleteLeave}
            onSaveShift={handleSaveShift}
            onDeleteShift={handleDeleteShift}
            onBulkAssignShift={handleBulkAssignShift}
            onCreateDefaultShift={handleCreateDefaultShift}
            onUpdateUserRole={handleUpdateUserRole}
            onSaveKioskSettings={handleSaveKioskSettings}
            onEnterLockedKiosk={() => {
              setKioskLocked(true);
              setPortal('kiosk');
              notify('Device locked in Operator Kiosk mode');
            }}
            onNotify={notify}
          />
        )}
      </main>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AttendanceApp />
    </ErrorBoundary>
  );
}
