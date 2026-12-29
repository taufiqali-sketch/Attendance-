import { FormEvent, useState } from 'react';
import { Lock } from 'lucide-react';
import {
  AppUserWithEmail,
  BOOTSTRAPPED_ADMIN_EMAIL,
  FIELD_LIMITS,
  KioskSettings,
  UserRole,
} from '../../lib/types';
import { clampStr, sha256Hex } from '../../lib/utils';

interface SecurityTabProps {
  currentUserId: string;
  users: AppUserWithEmail[];
  kioskSettings: KioskSettings | null;
  onUpdateUserRole: (uid: string, role: UserRole) => Promise<void>;
  onSaveKioskSettings: (data: {
    kioskLabel: string;
    kioskPinEnabled: boolean;
    kioskPinHash: string;
  }) => Promise<void>;
  onEnterLockedKiosk: () => void;
  onNotify: (text: string, isError?: boolean) => void;
}

export function SecurityTab({
  currentUserId,
  users,
  kioskSettings,
  onUpdateUserRole,
  onSaveKioskSettings,
  onEnterLockedKiosk,
  onNotify,
}: SecurityTabProps) {
  const [kioskLabel, setKioskLabel] = useState(kioskSettings?.kioskLabel || 'Main Desk Kiosk');
  const [pinEnabled, setPinEnabled] = useState(Boolean(kioskSettings?.kioskPinEnabled));
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  async function handleSaveKiosk(e: FormEvent) {
    e.preventDefault();
    const cleanedLabel = clampStr(kioskLabel, FIELD_LIMITS.kioskLabel) || 'Main Desk Kiosk';
    let pinHash = kioskSettings?.kioskPinHash || '';

    if (newPin || confirmPin) {
      if (newPin.length < 4) {
        onNotify('Kiosk PIN must be at least 4 characters.', true);
        return;
      }
      if (newPin !== confirmPin) {
        onNotify('PIN entries do not match.', true);
        return;
      }
      pinHash = await sha256Hex(newPin.trim());
    }

    if (pinEnabled && !pinHash) {
      onNotify('Set a Kiosk PIN before enabling Kiosk Mode lock.', true);
      return;
    }

    setSavingSettings(true);
    try {
      await onSaveKioskSettings({
        kioskLabel: cleanedLabel,
        kioskPinEnabled: pinEnabled,
        kioskPinHash: pinHash,
      });
      setNewPin('');
      setConfirmPin('');
      onNotify('Kiosk settings updated');
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">Team Access &amp; Roles</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Approve signed-in Google accounts as Operator Kiosk or HR Admin.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
              <tr>
                <th className="py-2.5 px-4">User</th>
                <th className="py-2.5 px-4">Email</th>
                <th className="py-2.5 px-4">Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-8 text-center text-slate-500">
                    No user accounts found yet.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isBootstrapped = u.email === BOOTSTRAPPED_ADMIN_EMAIL;
                  return (
                    <tr key={u.uid} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {u.displayName}
                        {u.uid === currentUserId && (
                          <span className="ml-1.5 text-xs text-slate-400">(you)</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 font-mono">
                        {u.email || '—'}
                      </td>
                      <td className="py-3 px-4">
                        {isBootstrapped ? (
                          <span className="text-xs font-medium text-indigo-700">
                            HR Admin (Primary)
                          </span>
                        ) : (
                          <select
                            value={u.role}
                            onChange={(e) =>
                              void onUpdateUserRole(u.uid, e.target.value as UserRole)
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white font-medium"
                          >
                            <option value="pending">Pending (No Access)</option>
                            <option value="operator">Operator Kiosk</option>
                            <option value="hr">HR Admin</option>
                          </select>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-6 space-y-5">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Kiosk Screen Lock</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure an optional PIN so a shared front-desk device can stay locked inside the
            Operator Kiosk without exposing HR tabs.
          </p>
        </div>

        <form onSubmit={(e) => void handleSaveKiosk(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Kiosk Label</label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.kioskLabel}
              value={kioskLabel}
              onChange={(e) => setKioskLabel(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={pinEnabled}
              onChange={(e) => setPinEnabled(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Require PIN to exit Kiosk Mode back to HR Portal
          </label>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {kioskSettings?.kioskPinHash ? 'Change PIN (optional)' : 'Set Kiosk PIN'}
            </label>
            <input
              type="password"
              minLength={4}
              autoComplete="new-password"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder="Minimum 4 characters"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Confirm PIN</label>
            <input
              type="password"
              minLength={4}
              autoComplete="new-password"
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value)}
              placeholder="Re-enter PIN"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium transition-colors"
          >
            {savingSettings ? 'Saving...' : 'Save Kiosk Settings'}
          </button>
        </form>

        {kioskSettings?.kioskPinEnabled && kioskSettings?.kioskPinHash && (
          <div className="pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onEnterLockedKiosk}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition-colors"
            >
              <Lock className="w-4 h-4" />
              Lock Device in Operator Kiosk
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
