import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSettings, type Theme } from '../../stores/settingsStore';
import { useAuth } from '../../stores/authStore';
import { api, type ApiUser } from '../../services/api';
import { clearAll, requestPersistence, storageInfo, type StorageInfo } from '../../services/storage';
import { checkCompatibility } from '../../services/compat';
import { formatBytes } from '../../utils/format';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { toast } from '../../components/ui/toastStore';

export default function Settings() {
  const s = useSettings();
  const { user, logout } = useAuth();
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [delPass, setDelPass] = useState('');
  const [delOpen, setDelOpen] = useState(false);
  const compat = checkCompatibility();
  useEffect(() => { void storageInfo().then(setInfo).catch(() => setInfo(null)); }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Settings</h1>
      <Card title="Account & cloud sync">
        {!user ? (
          <Row label="Not signed in" hint="Local editing works offline. Sign in to sync project metadata across devices.">
            <Link to="/login" className="btn-secondary h-8 px-3 text-xs">Log in</Link>
          </Row>
        ) : (
          <>
            <Row label={user.email} hint={user.emailVerified ? 'Email verified' : 'Email not verified'}>
              <Button size="sm" onClick={() => void logout()}>Log out</Button>
            </Row>
            <AccountDetails key={user.id} user={user} />
            <Row label="Delete account" hint="Soft-deletes your cloud account and revokes all sessions. Local browser projects stay untouched.">
              <Button variant="danger" size="sm" onClick={() => setDelOpen(true)}>Delete account</Button>
            </Row>
          </>
        )}
      </Card>
      <Card title="Appearance">
        <Row label="Theme" hint="The editing workspace always uses the dark theme.">
          <select aria-label="Theme" className="field w-36 shrink-0" value={s.theme} onChange={(e) => s.setTheme(e.target.value as Theme)}>
            <option value="dark">Dark</option><option value="light">Light</option><option value="system">System</option>
          </select>
        </Row>
      </Card>
      <Card title="Editor">
        <Row label="Editor mode" hint="Beginner shows the essentials. Advanced adds crop, exposure, blur, extra tracks and precise values.">
          <select aria-label="Editor mode" className="field w-36 shrink-0" value={s.mode} onChange={(e) => s.setMode(e.target.value as 'beginner' | 'advanced')}>
            <option value="beginner">Beginner</option><option value="advanced">Advanced</option>
          </select>
        </Row>
        <Row label="Autosave" hint="Saves your project to this browser a second after every change.">
          <input type="checkbox" className="h-5 w-5 accent-ember-500" checked={s.autosave} onChange={(e) => s.setAutosave(e.target.checked)} aria-label="Autosave" />
        </Row>
        <Row label="Default export quality">
          <select aria-label="Default export quality" className="field w-36 shrink-0" value={s.defaultExport} onChange={(e) => s.setDefaultExport(e.target.value as '720p' | '1080p')}>
            <option value="720p">720p</option><option value="1080p">1080p</option>
          </select>
        </Row>
      </Card>
      <Card title="Storage">
        {info?.supported ? (
          <>
            <Row label="Used by Apni Editing" hint={`Your browser allows up to ${formatBytes(info.quota)} for this site.`}><span className="tabular-nums">{formatBytes(info.usage)}</span></Row>
            <Row label="Persistent storage" hint="Asks the browser not to auto-delete your projects when disk space is low.">
              {info.persisted ? <span className="text-sm text-lagoon-400">Enabled</span> : <Button size="sm" onClick={async () => { const ok = await requestPersistence(); toast[ok ? 'success' : 'info'](ok ? 'Persistent storage enabled' : 'The browser declined. Try again after using the editor more.'); setInfo(await storageInfo()); }}>Request</Button>}
            </Row>
          </>
        ) : <p className="text-sm text-ink-500">Storage information isn't available in this browser.</p>}
        <Row label="Delete all local data" hint="Removes every project and imported media from this browser.">
          <Button variant="danger" size="sm" onClick={() => setConfirm(true)}>Delete all</Button>
        </Row>
      </Card>
      <Card title="Browser compatibility">
        <p className="text-sm">{compat.ok ? 'Your browser supports everything Apni Editing needs, including MP4 export.' : `Missing: ${compat.missing.join(', ')}`}</p>
      </Card>
      <p className="text-center text-xs text-ink-400">Apni Editing v1.0.0-rc.1 · release candidate</p>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} title="Delete everything?" message="All projects and imported media stored in this browser will be permanently deleted." confirmLabel="Delete everything"
        onConfirm={async () => { await clearAll(); toast.success('All local data deleted'); setInfo(await storageInfo()); }} />
      {delOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" role="dialog" aria-label="Confirm account deletion">
          <div className="w-full max-w-sm space-y-3 rounded-xl border border-ink-700 bg-ink-900 p-5">
            <h2 className="text-sm font-semibold text-white">Delete cloud account?</h2>
            <p className="text-xs text-ink-400">Enter your password to confirm. Your local browser projects will not be deleted.</p>
            <input type="password" aria-label="Confirm password" className="field w-full" value={delPass} onChange={(e) => setDelPass(e.target.value)} placeholder="Password" />
            <div className="flex justify-end gap-2">
              <Button size="sm" onClick={() => { setDelOpen(false); setDelPass(''); }}>Cancel</Button>
              <Button variant="danger" size="sm" onClick={async () => {
                try {
                  await api.deleteMe(delPass);
                  await logout();
                  setDelOpen(false);
                  setDelPass('');
                  toast.success('Account deleted');
                } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not delete account'); }
              }}>Delete</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="rounded-lg border border-ink-200 bg-white p-6 dark:border-ink-800 dark:bg-ink-900"><h2 className="mb-4 font-semibold">{title}</h2><div className="divide-y divide-ink-200 dark:divide-ink-800">{children}</div></section>;
}
function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-6 py-3"><div><p className="text-sm font-medium">{label}</p>{hint && <p className="text-xs text-ink-500 dark:text-ink-400">{hint}</p>}</div>{children}</div>;
}

// Keyed by account so an earlier session cannot populate the next profile.
function AccountDetails({ user }: { user: ApiUser }) {
  const refreshUser = useAuth((s) => s.refreshUser);
  const [displayName, setDisplayName] = useState(user.profile?.displayName ?? user.displayName ?? '');
  const [sessions, setSessions] = useState<Awaited<ReturnType<typeof api.sessions>>['sessions']>();
  const [usage, setUsage] = useState<Awaited<ReturnType<typeof api.usage>>>();
  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (!navigator.onLine) return;
      api.sessions().then((r) => { if (active) setSessions(r.sessions); }).catch(() => { if (active) setSessions(undefined); });
      api.usage().then((r) => { if (active) setUsage(r); }).catch(() => { if (active) setUsage(undefined); });
    };
    refresh();
    window.addEventListener('online', refresh);
    return () => { active = false; window.removeEventListener('online', refresh); };
  }, []);
  return (
    <>
      <Row label="Display name">
        <div className="flex items-center gap-2">
          <input aria-label="Display name" className="field w-40" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          <Button size="sm" onClick={async () => { try { await api.updateMe({ displayName }); await refreshUser(); toast.success('Profile updated'); } catch { toast.error('Profile could not be saved. Check your connection and retry.'); } }}>Save</Button>
        </div>
      </Row>
      {usage && (
        <Row label={`Plan: ${usage.plan.name}`} hint={`${usage.usage.projects} cloud projects · ${formatBytes(usage.usage.storageUsedBytes)} of ${formatBytes(usage.usage.storageQuotaBytes)} used`}>
          <span className="text-xs text-ink-400">Billing inactive</span>
        </Row>
      )}
      <Row label="Active sessions" hint={sessions ? `${sessions.length} active session${sessions.length === 1 ? '' : 's'}` : 'Session details unavailable'}>
        <div className="flex flex-wrap gap-1.5">
          {sessions?.filter((x) => !x.current).slice(0, 3).map((x) => (
            <Button key={x.id} size="sm" onClick={async () => { try { await api.revokeSession(x.id); setSessions((cur) => cur?.filter((y) => y.id !== x.id)); toast.info('Session revoked'); } catch { toast.error('Could not revoke this session. Please retry.'); } }}>Revoke</Button>
          ))}
          {sessions?.every((x) => x.current) && <span className="text-xs text-ink-500">This device only</span>}
        </div>
      </Row>
    </>
  );
}
