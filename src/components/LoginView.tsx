import { LogOut, ShieldCheck } from 'lucide-react';
import { UserRole } from '../lib/types';

interface LoginViewProps {
  loading: boolean;
  signingIn: boolean;
  error: string | null;
  onSignIn: () => void;
  pendingUser?: {
    displayName: string;
    email: string;
    role: UserRole;
  } | null;
  onSignOut: () => void;
}

export function LoginView({
  loading,
  signingIn,
  error,
  onSignIn,
  pendingUser,
  onSignOut,
}: LoginViewProps) {
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 space-y-4">
          <div className="h-5 w-40 bg-slate-200 rounded animate-pulse" />
          <div className="h-4 w-full bg-slate-100 rounded animate-pulse" />
          <div className="h-10 w-full bg-slate-200 rounded-lg animate-pulse" />
        </div>
      </div>
    );
  }

  if (pendingUser) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8 space-y-6">
          <div className="space-y-2">
            <p className="text-xs font-medium text-indigo-600">Access Request Submitted</p>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Waiting for HR approval
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Your account <span className="font-medium text-slate-900">{pendingUser.email}</span> is
              signed in and currently marked as pending. Ask your HR Administrator to assign your
              role (Operator Kiosk or HR Admin) under Security &amp; Access.
            </p>
          </div>

          <div className="border-t border-slate-200 pt-4 flex items-center justify-between gap-4 text-sm">
            <div className="min-w-0">
              <p className="font-medium text-slate-900 truncate">{pendingUser.displayName}</p>
              <p className="text-xs text-slate-500">Current role: Pending review</p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4" />
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-4xl w-full bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch">
        <div className="md:col-span-7 p-8 sm:p-10 flex flex-col justify-between bg-slate-900 text-white">
          <div className="space-y-4">
            <p className="text-xs font-medium text-indigo-300">Workforce Operations</p>
            <h1 className="text-3xl font-semibold tracking-tight leading-tight text-balance">
              Employee Attendance Management System
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed max-w-md">
              Real-time check-in kiosk, shift scheduling, leave quota tracking, and printable HR
              reports synced online across every desk and device.
            </p>
          </div>

          <div className="pt-8 mt-8 border-t border-slate-800 grid grid-cols-3 gap-4 text-xs">
            <div>
              <p className="font-semibold text-white">Operator Kiosk</p>
              <p className="text-slate-400 mt-1">Code lookup &amp; live punch logs</p>
            </div>
            <div>
              <p className="font-semibold text-white">HR Portal</p>
              <p className="text-slate-400 mt-1">Reports, roster &amp; CSV import</p>
            </div>
            <div>
              <p className="font-semibold text-white">Cloud Security</p>
              <p className="text-slate-400 mt-1">Role-based access &amp; audit</p>
            </div>
          </div>
        </div>

        <div className="md:col-span-5 p-8 sm:p-10 flex flex-col justify-center space-y-6">
          <div className="space-y-2">
            <h2 className="text-xl font-semibold text-slate-900">Sign in to continue</h2>
            <p className="text-sm text-slate-500">
              Use your verified Google account to open the Operator Kiosk or HR Portal.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 leading-relaxed">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className="w-full py-3 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <ShieldCheck className="w-4 h-4" />
            {signingIn ? 'Signing in...' : 'Sign in with Google'}
          </button>

          <p className="text-xs text-slate-500 leading-relaxed">
            New staff accounts are placed in pending status until approved by an HR Administrator.
          </p>
        </div>
      </div>
    </div>
  );
}
