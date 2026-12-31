import React, {useState} from 'react';
import {
  AlertOctagon,
  Laptop,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Unplug,
} from 'lucide-react';
import {useSaraStore} from '../lib/store';

interface PermissionCapability {
  id: string;
  target: 'android' | 'computer';
  name: string;
  permissionName: string;
  whyNeeded: string;
  requiresConfirmation: boolean;
}

const CAPABILITIES: PermissionCapability[] = [
  {
    id: 'android_apps',
    target: 'android',
    name: 'Open Installed Applications & System Settings',
    permissionName: 'Android Intent Launcher / QUERY_ALL_PACKAGES',
    whyNeeded:
      'Allows SARA to launch user-requested Android apps or official Settings screens.',
    requiresConfirmation: false,
  },
  {
    id: 'android_files',
    target: 'android',
    name: 'Read User-Selected Files & Create Documents',
    permissionName: 'Android Storage Access Framework (SAF)',
    whyNeeded:
      'Reads only files explicitly picked by the user through the system file picker.',
    requiresConfirmation: false,
  },
  {
    id: 'android_share',
    target: 'android',
    name: 'Share Content & Manage Approved Notifications',
    permissionName: 'Android Share Intent / POST_NOTIFICATIONS',
    whyNeeded:
      'Passes drafts into Android share sheets or posts user-scheduled reminders.',
    requiresConfirmation: true,
  },
  {
    id: 'android_accessibility',
    target: 'android',
    name: 'Authorized UI Accessibility Automation',
    permissionName: 'Android AccessibilityService (Explicit Disclosure)',
    whyNeeded:
      'Used strictly for visible, user-triggered multi-step automation—never for silent screen, mic, camera, or keystroke monitoring.',
    requiresConfirmation: true,
  },
  {
    id: 'computer_apps',
    target: 'computer',
    name: 'Computer App Launch & File Management',
    permissionName: 'Paired Desktop Agent Scope: files.selected, apps.open',
    whyNeeded:
      'Opens approved desktop applications or selected project folders via paired agent.',
    requiresConfirmation: false,
  },
  {
    id: 'computer_scripts',
    target: 'computer',
    name: 'Run Approved Scripts & Blender Automation',
    permissionName:
      'Paired Desktop Agent Scope: scripts.approved, blender.exec',
    whyNeeded:
      'Executes explicitly reviewed scripts (including Blender bpy exports) after confirmation.',
    requiresConfirmation: true,
  },
];

export const DeviceControlView: React.FC = () => {
  const {
    systemStatus,
    automationLogs,
    addAutomationLog,
    uiSettings,
    updateUiSettings,
  } = useSaraStore();
  const [authorizedIds, setAuthorizedIds] = useState<string[]>([]);
  const [pendingAction, setPendingAction] =
    useState<PermissionCapability | null>(null);
  const [emergencyHalted, setEmergencyHalted] = useState(false);

  const androidCapabilities = CAPABILITIES.filter(
    (c) => c.target === 'android'
  );
  const computerCapabilities = CAPABILITIES.filter(
    (c) => c.target === 'computer'
  );

  const requestCapability = (cap: PermissionCapability) => {
    setEmergencyHalted(false);
    setPendingAction(cap);
  };

  const confirmCapabilityDisclosure = async () => {
    if (!pendingAction) return;
    setAuthorizedIds((prev) =>
      prev.includes(pendingAction.id) ? prev : [...prev, pendingAction.id]
    );
    if (uiSettings.autoLogDeviceActions) {
      await addAutomationLog({
        target: pendingAction.target,
        action: `Disclosure acknowledged: ${pendingAction.name}`,
        status: 'pending_native_bridge',
        details: `User reviewed "${pendingAction.permissionName}". Execution remains disabled until Capacitor Android bridge or paired Computer Agent is connected.`,
      });
    }
    setPendingAction(null);
  };

  const revokeCapability = async (cap: PermissionCapability) => {
    setAuthorizedIds((prev) => prev.filter((id) => id !== cap.id));
    await addAutomationLog({
      target: cap.target,
      action: `Revoked authorization: ${cap.name}`,
      status: 'revoked',
      details: `Permission scope "${cap.permissionName}" revoked by user.`,
    });
  };

  const handleEmergencyStop = async () => {
    setEmergencyHalted(true);
    setPendingAction(null);
    setAuthorizedIds([]);
    await addAutomationLog({
      target: 'web',
      action: 'Emergency Stop Activated',
      status: 'emergency_stopped',
      details:
        'All pending confirmations cancelled and all local capability authorizations cleared immediately.',
    });
  };

  const handleDisconnectAll = async () => {
    setAuthorizedIds([]);
    setPendingAction(null);
    await addAutomationLog({
      target: 'computer',
      action: 'Disconnect All Devices',
      status: 'revoked',
      details:
        'Cleared all device authorization records and revoked paired session intents.',
    });
  };

  const renderCapabilityRows = (items: PermissionCapability[]) => (
    <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#0C101A]">
      {items.map((cap) => {
        const approvedLocally = authorizedIds.includes(cap.id);
        return (
          <div
            key={cap.id}
            className="p-4 sm:p-5 flex flex-wrap items-start justify-between gap-4"
          >
            <div className="space-y-1 min-w-0 flex-1">
              <p className="text-sm font-medium text-white">{cap.name}</p>
              <p className="text-xs font-mono text-slate-400">
                {cap.permissionName}
              </p>
              <p className="text-xs text-slate-400 leading-relaxed">
                {cap.whyNeeded}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {approvedLocally ? (
                <>
                  <span className="inline-flex items-center gap-1 text-xs font-mono text-amber-300">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Disclosed · Bridge Pending
                  </span>
                  <button
                    type="button"
                    onClick={() => revokeCapability(cap)}
                    className="rounded-lg border border-white/[0.12] px-3 py-1.5 text-xs text-slate-200 hover:bg-white/[0.06] whitespace-nowrap"
                  >
                    Revoke
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => requestCapability(cap)}
                  className="rounded-lg border border-white/[0.12] bg-[#080B13] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.06] whitespace-nowrap"
                >
                  Review Permission
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 space-y-8 pb-24 lg:pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl font-display font-bold text-white">
            Device Control & Permission Center
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Transparent authorization governance for Android (Capacitor JNI/Kotlin) and paired Computer Agent capabilities. Never bypasses OS security or hides automation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDisconnectAll}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-[#0C101A] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06] whitespace-nowrap shrink-0"
          >
            <Unplug className="w-3.5 h-3.5" />
            Disconnect All Devices
          </button>
          <button
            type="button"
            onClick={handleEmergencyStop}
            className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-500 whitespace-nowrap shrink-0"
          >
            <AlertOctagon className="w-3.5 h-3.5" />
            Emergency Stop
          </button>
        </div>
      </div>

      {/* Explicit Web Sandbox Honesty Banner */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#0C101A] p-4 text-xs text-slate-300 leading-relaxed">
        <strong className="text-white">Browser Runtime Boundary:</strong> A browser web app cannot directly invoke Android AccessibilityService, launch installed Android packages, or run local desktop scripts. This center enforces SARA&apos;s disclosure, confirmation, revocation, and audit architecture now; real execution activates only when packaged via Capacitor Android native plugins or paired with an authorized local Computer Agent.
      </div>

      {emergencyHalted && (
        <div className="rounded-2xl border border-red-500/40 bg-red-950/40 p-4 text-xs text-red-200 flex items-center justify-between gap-3">
          <span>
            Emergency Stop engaged. All capability authorizations have been cleared and logged.
          </span>
          <button
            type="button"
            onClick={() => setEmergencyHalted(false)}
            className="underline whitespace-nowrap"
          >
            Acknowledge
          </button>
        </div>
      )}

      {/* Action Confirmation Inline Gate */}
      {pendingAction && (
        <div className="rounded-2xl border border-blue-500/40 bg-[#0B1325] p-5 space-y-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <h2 className="text-sm font-semibold text-white">
                Permission Disclosure & Confirmation Required
              </h2>
              <p className="text-xs text-slate-300">
                <strong>Capability:</strong> {pendingAction.name}
              </p>
              <p className="text-xs text-slate-300">
                <strong>Official Permission Required:</strong>{' '}
                <span className="font-mono text-cyan-300">
                  {pendingAction.permissionName}
                </span>
              </p>
              <p className="text-xs text-slate-400 leading-relaxed">
                <strong>Why it is needed:</strong> {pendingAction.whyNeeded}
              </p>
              {pendingAction.requiresConfirmation && (
                <p className="text-xs text-amber-300">
                  Sensitive action gate: SARA will always ask explicit confirmation before executing messages, posts, file deletions, purchases, or security changes.
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={async () => {
                await addAutomationLog({
                  target: pendingAction.target,
                  action: `Cancelled permission request: ${pendingAction.name}`,
                  status: 'cancelled',
                  details: 'User declined permission disclosure.',
                });
                setPendingAction(null);
              }}
              className="rounded-lg border border-white/[0.12] px-3.5 py-1.5 text-xs text-slate-300 hover:bg-white/[0.05]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmCapabilityDisclosure}
              className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
            >
              Acknowledge Disclosure (Bridge Pending)
            </button>
          </div>
        </div>
      )}

      {/* Automation Governance Settings */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0C101A] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Settings2 className="w-4 h-4 text-cyan-400" />
          <h2 className="text-sm font-semibold text-white">
            Automation Safety Settings
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={uiSettings.confirmSensitiveActions}
              onChange={(e) =>
                updateUiSettings({confirmSensitiveActions: e.target.checked})
              }
              className="mt-0.5 rounded border-slate-700 bg-[#05070D]"
            />
            <span className="text-xs text-slate-300 leading-relaxed">
              Require explicit user confirmation before any message send, file write/delete, or script execution.
            </span>
          </label>
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={uiSettings.autoLogDeviceActions}
              onChange={(e) =>
                updateUiSettings({autoLogDeviceActions: e.target.checked})
              }
              className="mt-0.5 rounded border-slate-700 bg-[#05070D]"
            />
            <span className="text-xs text-slate-300 leading-relaxed">
              Record every permission disclosure, revocation, and bridge check into persistent Audit History.
            </span>
          </label>
        </div>
      </section>

      {/* Section A: Android Device Control */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-blue-400" />
            <h2 className="text-lg font-display font-semibold text-white">
              Android Device Control
            </h2>
          </div>
          <span className="text-xs font-mono text-amber-300">
            {systemStatus?.androidBridgeAvailable
              ? 'Native Capacitor Bridge Active'
              : 'Web Preview (Capacitor APK Not Packaged Yet)'}
          </span>
        </div>
        {renderCapabilityRows(androidCapabilities)}
      </section>

      {/* Section B: Computer Connection */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Laptop className="w-4 h-4 text-violet-400" />
            <h2 className="text-lg font-display font-semibold text-white">
              Computer Connection & Desktop Agent
            </h2>
          </div>
          <span className="text-xs font-mono text-amber-300">
            {systemStatus?.computerAgentConfigured
              ? 'Agent Endpoint Configured'
              : 'No Computer Paired (Set COMPUTER_AGENT_URL)'}
          </span>
        </div>
        {renderCapabilityRows(computerCapabilities)}
      </section>

      {/* Persistent Automation & Audit History */}
      <section className="space-y-4">
        <h2 className="text-lg font-display font-semibold text-white">
          Action & Permission Audit History
        </h2>
        {automationLogs.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0C101A] p-6 text-xs text-slate-400">
            No permission events or automation confirmations logged yet.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#0C101A]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.08] text-slate-400">
                <tr>
                  <th className="py-3 px-4 font-medium">Time</th>
                  <th className="py-3 px-4 font-medium">Target</th>
                  <th className="py-3 px-4 font-medium">Action</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {automationLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-3 px-4 font-mono text-slate-400 whitespace-nowrap tabular-nums">
                      {new Date(log.createdAt).toLocaleTimeString()}
                    </td>
                    <td className="py-3 px-4 capitalize text-slate-300 whitespace-nowrap">
                      {log.target}
                    </td>
                    <td className="py-3 px-4 text-slate-200">
                      <p className="font-medium">{log.action}</p>
                      <p className="text-slate-500 mt-0.5">{log.details}</p>
                    </td>
                    <td className="py-3 px-4 font-mono whitespace-nowrap">
                      <span
                        className={
                          log.status === 'emergency_stopped' ||
                          log.status === 'revoked'
                            ? 'text-red-400'
                            : log.status === 'confirmed'
                              ? 'text-emerald-400'
                              : 'text-amber-300'
                        }
                      >
                        {log.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
