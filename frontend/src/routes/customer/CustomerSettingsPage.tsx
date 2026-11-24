import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { KeyRound, Link2, LogOut, ShieldCheck, Unlink } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CustomerShell,
  FormField,
  Modal,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import { ApiClientError, type LinkedIdentity } from "../../api/types";
import { formatTimestampUtc } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import "../../features/customer/customer.css";

export const CustomerSettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, refreshAuth, logout, logoutAll } = useAuth();

  const [displayName, setDisplayName] = useState(user?.name || "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<{ message: string; requestId?: string } | null>(null);

  const [unlinkTarget, setUnlinkTarget] = useState<LinkedIdentity | null>(null);
  const [unlinking, setUnlinking] = useState(false);
  const [identityError, setIdentityError] = useState<{ message: string; requestId?: string } | null>(null);

  const [showLogoutAllModal, setShowLogoutAllModal] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (user?.name !== undefined) {
      setDisplayName(user.name || "");
    }
  }, [user?.name]);

  const identities = user?.identities ?? [];
  const canUnlink = identities.length > 1;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileNotice(null);
    setProfileError(null);
    const trimmed = displayName.trim();
    if (!trimmed) {
      setProfileError({ message: "Display name cannot be empty." });
      return;
    }
    setSavingProfile(true);
    try {
      await apiClient.updateAccountProfile({ name: trimmed });
      await refreshAuth();
      setProfileNotice("Display name updated.");
    } catch (err) {
      if (err instanceof ApiClientError) {
        setProfileError({ message: err.message, requestId: err.requestId });
      } else {
        setProfileError({ message: "Could not update profile right now." });
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleConfirmUnlink = async () => {
    if (!unlinkTarget || !canUnlink || unlinking) return;
    setIdentityError(null);
    setUnlinking(true);
    try {
      await apiClient.unlinkIdentity({ identity_id: unlinkTarget.id });
      setUnlinkTarget(null);
      await refreshAuth();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setIdentityError({ message: err.message, requestId: err.requestId });
      } else {
        setIdentityError({ message: "Could not unlink this sign-in method." });
      }
    } finally {
      setUnlinking(false);
    }
  };

  const handleLogoutCurrent = async () => {
    setSigningOut(true);
    try {
      await logout();
      navigate("/login", { replace: true });
    } finally {
      setSigningOut(false);
    }
  };

  const handleLogoutAll = async () => {
    setSigningOut(true);
    try {
      await logoutAll();
      setShowLogoutAllModal(false);
      navigate("/login", { replace: true });
    } finally {
      setSigningOut(false);
    }
  };

  const hasGoogle = identities.some((i) => i.provider === "google");
  const hasGithub = identities.some((i) => i.provider === "github");

  return (
    <CustomerShell
      title="Account & security settings"
      subtitle="Manage your developer profile, linked OAuth sign-in methods, and active sessions."
      breadcrumbs={[
        { label: "My Apps", href: "/app" },
        { label: "Settings" }
      ]}
    >
      <div className="gt-stack-lg">
        {/* PROFILE CARD */}
        <Card title="Developer profile">
          <form onSubmit={handleSaveProfile} noValidate className="gt-stack-md">
            {profileNotice ? <AlertBanner tone="success" message={profileNotice} /> : null}
            {profileError ? (
              <AlertBanner tone="error" message={profileError.message} requestId={profileError.requestId} />
            ) : null}

            <div className="gt-grid-2">
              <FormField id="settings-name" label="Display name" required>
                <input
                  id="settings-name"
                  type="text"
                  className="gt-input"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </FormField>

              <div className="gt-stack-xs">
                <span className="gt-small gt-label-block">Email address</span>
                <div className="gt-row">
                  <span className="gt-mono">{user?.email || "—"}</span>
                  <StatusChip
                    status={Number(user?.email_verified) === 1 ? "verified" : "pending"}
                    label={Number(user?.email_verified) === 1 ? "Verified" : "Unverified"}
                    tone={Number(user?.email_verified) === 1 ? "success" : "warning"}
                  />
                </div>
                <span className="gt-small gt-muted">
                  Account role: {user?.role || "customer"} · Last login: {formatTimestampUtc(user?.last_login_at)}
                </span>
              </div>
            </div>

            <div>
              <Button type="submit" variant="primary" loading={savingProfile} disabled={savingProfile}>
                Save profile
              </Button>
            </div>
          </form>
        </Card>

        {/* LINKED IDENTITIES */}
        <Card
          title="Linked sign-in methods"
          subtitle="Keep at least one active login method at all times to prevent account lockout."
        >
          <div className="gt-stack-md">
            {identityError ? (
              <AlertBanner tone="error" message={identityError.message} requestId={identityError.requestId} />
            ) : null}

            {identities.length > 0 ? (
              <div className="gt-table-region" role="region" aria-label="Linked identities" tabIndex={0}>
                <table className="gt-table">
                  <caption className="gt-sr-only">Linked authentication providers</caption>
                  <thead>
                    <tr>
                      <th scope="col">Provider</th>
                      <th scope="col">Email</th>
                      <th scope="col">Verification</th>
                      <th scope="col">Connected (UTC)</th>
                      <th scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {identities.map((ident) => (
                      <tr key={ident.id}>
                        <td><strong>{ident.provider.toUpperCase()}</strong></td>
                        <td className="gt-mono">{ident.provider_email || user?.email || "—"}</td>
                        <td>
                          <StatusChip
                            status={ident.email_verified ? "verified" : "unverified"}
                            tone={ident.email_verified ? "success" : "warning"}
                          />
                        </td>
                        <td>{formatTimestampUtc(ident.created_at)}</td>
                        <td>
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={!canUnlink}
                            onClick={() => setUnlinkTarget(ident)}
                          >
                            <Unlink size={14} aria-hidden="true" />
                            <span>{canUnlink ? "Unlink" : "Primary method"}</span>
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="gt-small gt-muted gt-m-0">
                Primary sign-in provider: <strong>{user?.auth_provider || "email"}</strong>.
              </p>
            )}

            <div className="gt-row">
              {!hasGoogle ? (
                <a href="/api/auth/google/start?link=1&next=%2Fapp%2Fsettings" className="gt-cta-link gt-cta-secondary">
                  <Link2 size={15} aria-hidden="true" />
                  <span>Link Google account</span>
                </a>
              ) : null}
              {!hasGithub ? (
                <a href="/api/auth/github/start?link=1&next=%2Fapp%2Fsettings" className="gt-cta-link gt-cta-secondary">
                  <Link2 size={15} aria-hidden="true" />
                  <span>Link GitHub account</span>
                </a>
              ) : null}
            </div>
          </div>
        </Card>

        {/* SESSIONS & SECURITY */}
        <Card title="Sessions & security">
          <div className="gt-stack-md">
            <div className="gt-row">
              <ShieldCheck size={17} className="gt-pill-icon" aria-hidden="true" />
              <span className="gt-small">
                Sessions use HttpOnly, Secure, SameSite cookies and hashed server tokens. No session tokens are stored in browser web storage.
              </span>
            </div>
            <div className="gt-row">
              <Link to="/forgot-password" className="gt-cta-link gt-cta-secondary">
                <KeyRound size={15} aria-hidden="true" />
                <span>Reset password</span>
              </Link>
              <Button variant="secondary" loading={signingOut} disabled={signingOut} onClick={() => void handleLogoutCurrent()}>
                <LogOut size={15} aria-hidden="true" />
                <span>Sign out this device</span>
              </Button>
              <Button variant="destructive" disabled={signingOut} onClick={() => setShowLogoutAllModal(true)}>
                Sign out all devices
              </Button>
            </div>
          </div>
        </Card>

        {/* DEVELOPER CI SUBLINK */}
        <Card
          muted
          title="Optional: Developer API & CI releases"
          subtitle="Create scoped one-time gt_live_ API keys to register Android releases automatically from CI pipelines."
          actions={
            <Link to="/app/integrations" className="gt-cta-link gt-cta-secondary">
              Open Developer API / CI
            </Link>
          }
        >
          <p className="gt-small gt-muted gt-m-0">
            CI integration is completely optional and is never required to run Google Play Closed Testing.
          </p>
        </Card>

        <Modal
          open={Boolean(unlinkTarget)}
          title={`Unlink ${unlinkTarget?.provider.toUpperCase() || ""} sign-in?`}
          description="Unlinking revokes existing sessions for security. You will keep access through your remaining sign-in method."
          destructive
          onClose={() => setUnlinkTarget(null)}
          footer={
            <div className="gt-row">
              <Button variant="secondary" onClick={() => setUnlinkTarget(null)}>Cancel</Button>
              <Button variant="destructive" loading={unlinking} disabled={unlinking} onClick={() => void handleConfirmUnlink()}>
                Confirm unlink
              </Button>
            </div>
          }
        >
          <p className="gt-small gt-muted">
            Only unlink this provider if you can still sign in with another verified method on your account.
          </p>
        </Modal>

        <Modal
          open={showLogoutAllModal}
          title="Sign out from all devices?"
          description="This immediately revokes every active browser session for your account."
          destructive
          onClose={() => setShowLogoutAllModal(false)}
          footer={
            <div className="gt-row">
              <Button variant="secondary" onClick={() => setShowLogoutAllModal(false)}>Cancel</Button>
              <Button variant="destructive" loading={signingOut} disabled={signingOut} onClick={() => void handleLogoutAll()}>
                Revoke all sessions
              </Button>
            </div>
          }
        >
          <p className="gt-small gt-muted">
            You will need to sign in again on this browser and any other active devices.
          </p>
        </Modal>
      </div>
    </CustomerShell>
  );
};
