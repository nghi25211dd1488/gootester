import React, { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, ShieldAlert } from "lucide-react";
import {
  AdminShell,
  AlertBanner,
  Button,
  Card,
  DataTable,
  Drawer,
  StatCard,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import type { AdminOverviewResponse } from "../../api/types";
import { formatTimestampUtc } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import {
  OpsErrorState,
  OpsLoadingState,
  OpsStepUpBar,
  StepUpActionModal,
  formatStatusLabel,
  getOpsStatusTone
} from "../../features/ops";

type AdminUserRow = AdminOverviewResponse["users"][number];

const PAGE_SIZE = 25;

export const AdminUsersPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [offset, setOffset] = useState(0);
  const [roleFilter, setRoleFilter] = useState("all");
  const [verifiedFilter, setVerifiedFilter] = useState("all");
  const [searchText, setSearchText] = useState("");
  const [selectedUser, setSelectedUser] = useState<AdminUserRow | null>(null);
  const [roleTarget, setRoleTarget] = useState<{ account: AdminUserRow; nextRole: "customer" | "admin" } | null>(null);
  const [banner, setBanner] = useState<{ tone: "success" | "warning" | "error"; message: string } | null>(null);

  const overviewQuery = useQuery({
    queryKey: ["admin", user?.id, "overview", PAGE_SIZE, offset],
    queryFn: ({ signal }) => apiClient.getAdminOverview({ limit: PAGE_SIZE, offset }, signal),
    enabled: Boolean(user?.id),
    retry: 1
  });

  const users = overviewQuery.data?.users ?? [];
  const verifiedAdminCount = useMemo(
    () => users.filter((u) => u.role === "admin" && Number(u.email_verified) === 1).length,
    [users]
  );

  const filteredUsers = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      const isVerified = Number(u.email_verified) === 1;
      if (verifiedFilter === "verified" && !isVerified) return false;
      if (verifiedFilter === "unverified" && isVerified) return false;
      if (
        q &&
        !u.email.toLowerCase().includes(q) &&
        !(u.name || "").toLowerCase().includes(q) &&
        !u.id.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [users, roleFilter, verifiedFilter, searchText]);

  if (!user?.id || overviewQuery.isLoading) {
    return (
      <AdminShell title="Users & RBAC" subtitle="Loading user directory and role assignments...">
        <OpsLoadingState cards={3} lines={6} />
      </AdminShell>
    );
  }

  if (overviewQuery.isError || !overviewQuery.data) {
    return (
      <AdminShell title="Users & RBAC">
        <OpsErrorState error={overviewQuery.error} onRetry={() => void overviewQuery.refetch()} />
      </AdminShell>
    );
  }

  const totalUsers = overviewQuery.data.metrics.total_users_count;

  return (
    <AdminShell
      title="Users & RBAC"
      subtitle="Verified identity directory, role governance, and last-admin lockout protection"
      actions={
        <Button variant="secondary" size="sm" onClick={() => void overviewQuery.refetch()}>
          <RefreshCw size={15} aria-hidden="true" />
          Refresh
        </Button>
      }
    >
      <div className="ops-page">
        <OpsStepUpBar serverStepUpVerified={overviewQuery.data.stepup_verified} />

        <AlertBanner
          tone="info"
          title="RBAC & identity protection"
          message="Role transitions require step-up verification, an explicit audit reason, and a verified email identity. Demoting the last verified administrator is blocked on the server, and role changes automatically revoke target active sessions."
        />

        {banner ? (
          <AlertBanner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} />
        ) : null}

        <div className="gt-grid-3">
          <StatCard label="Total Accounts" value={totalUsers} />
          <StatCard label="Verified Admins (Page)" value={verifiedAdminCount} tone="info" />
          <StatCard
            label="Unverified Accounts (Page)"
            value={users.filter((u) => Number(u.email_verified) !== 1).length}
            tone="warning"
          />
        </div>

        <div className="ops-toolbar">
          <div className="ops-toolbar-group">
            <label htmlFor="users-role-filter" className="gt-small">
              Role
            </label>
            <select
              id="users-role-filter"
              className="ops-select ops-select-compact"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="all">All roles</option>
              <option value="admin">Admin</option>
              <option value="customer">Customer</option>
            </select>

            <label htmlFor="users-verified-filter" className="gt-small">
              Verification
            </label>
            <select
              id="users-verified-filter"
              className="ops-select ops-select-compact"
              value={verifiedFilter}
              onChange={(e) => setVerifiedFilter(e.target.value)}
            >
              <option value="all">All accounts</option>
              <option value="verified">Email verified</option>
              <option value="unverified">Pending verification</option>
            </select>
          </div>

          <div className="ops-search-wrap">
            <label htmlFor="users-search" className="gt-sr-only">
              Search users by email, name, or ID
            </label>
            <input
              id="users-search"
              type="search"
              className="ops-input"
              placeholder="Search email, name, or user ID..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
          </div>
        </div>

        <Card padding="sm">
          <DataTable
            caption="Paginated user accounts and roles"
            rows={filteredUsers}
            rowKey={(u) => u.id}
            emptyTitle="No user accounts match filters"
            emptyDescription="Adjust role or verification filters to inspect accounts."
            pagination={{
              offset,
              limit: PAGE_SIZE,
              total: totalUsers,
              hasNext: offset + users.length < totalUsers,
              onPrev: () => setOffset((p) => Math.max(0, p - PAGE_SIZE)),
              onNext: () => setOffset((p) => p + PAGE_SIZE)
            }}
            columns={[
              {
                key: "user",
                header: "User",
                render: (u) => (
                  <div className="gt-stack-xs">
                    <strong>{u.name || "Unnamed account"}</strong>
                    <span className="gt-small gt-muted">{u.email}</span>
                    <span className="gt-mono gt-small gt-muted">{u.id}</span>
                  </div>
                )
              },
              {
                key: "provider",
                header: "Auth Provider",
                render: (u) => formatStatusLabel(u.auth_provider)
              },
              {
                key: "verified",
                header: "Email Status",
                render: (u) => {
                  const verified = Number(u.email_verified) === 1;
                  return (
                    <StatusChip
                      status={verified ? "verified" : "pending"}
                      label={verified ? "Verified" : "Unverified"}
                      tone={verified ? "success" : "warning"}
                    />
                  );
                }
              },
              {
                key: "role",
                header: "Role",
                render: (u) => (
                  <StatusChip
                    status={u.role}
                    label={formatStatusLabel(u.role)}
                    tone={u.role === "admin" ? "info" : "neutral"}
                  />
                )
              },
              {
                key: "login",
                header: "Last Login UTC",
                render: (u) => formatTimestampUtc(u.last_login_at)
              },
              {
                key: "actions",
                header: "Actions",
                render: (u) => {
                  const isVerified = Number(u.email_verified) === 1;
                  const isLastAdmin = u.role === "admin" && verifiedAdminCount <= 1;
                  return (
                    <div className="ops-toolbar-group">
                      <Button variant="secondary" size="sm" onClick={() => setSelectedUser(u)}>
                        Inspect
                      </Button>
                      {u.role === "customer" ? (
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={!isVerified}
                          title={!isVerified ? "Unverified accounts cannot be granted admin role." : undefined}
                          onClick={() => setRoleTarget({ account: u, nextRole: "admin" })}
                        >
                          Grant Admin
                        </Button>
                      ) : (
                        <Button
                          variant="destructive"
                          size="sm"
                          disabled={isLastAdmin}
                          title={isLastAdmin ? "Cannot demote the last verified administrator." : undefined}
                          onClick={() => setRoleTarget({ account: u, nextRole: "customer" })}
                        >
                          Demote
                        </Button>
                      )}
                    </div>
                  );
                }
              }
            ]}
          />
        </Card>

        <Drawer open={Boolean(selectedUser)} title="Account Security Profile" onClose={() => setSelectedUser(null)}>
          {selectedUser ? (
            <div className="gt-stack-md">
              <dl className="ops-kv-list">
                <dt>User ID</dt>
                <dd className="gt-mono">{selectedUser.id}</dd>
                <dt>Name</dt>
                <dd>{selectedUser.name || "—"}</dd>
                <dt>Email</dt>
                <dd>{selectedUser.email}</dd>
                <dt>Auth Provider</dt>
                <dd>{formatStatusLabel(selectedUser.auth_provider)}</dd>
                <dt>Email Verified</dt>
                <dd>{Number(selectedUser.email_verified) === 1 ? "Yes" : "No (blocked from elevated roles)"}</dd>
                <dt>Current Role</dt>
                <dd>
                  <StatusChip
                    status={selectedUser.role}
                    label={formatStatusLabel(selectedUser.role)}
                    tone={getOpsStatusTone(selectedUser.role)}
                  />
                </dd>
                <dt>Created UTC</dt>
                <dd>{formatTimestampUtc(selectedUser.created_at)}</dd>
                <dt>Last Login UTC</dt>
                <dd>{formatTimestampUtc(selectedUser.last_login_at)}</dd>
              </dl>

              <AlertBanner
                tone="info"
                message="Changing an account's role immediately invalidates all existing sessions for that user on the server."
              />
            </div>
          ) : null}
        </Drawer>

        <StepUpActionModal
          open={Boolean(roleTarget)}
          title={
            roleTarget?.nextRole === "admin"
              ? `Grant Administrator Role — ${roleTarget.account.email}`
              : `Demote Administrator — ${roleTarget?.account.email ?? ""}`
          }
          description="Modifies RBAC privileges, revokes all active sessions for the target user, and writes an append-only security audit event."
          confirmLabel={roleTarget?.nextRole === "admin" ? "Grant Admin Role" : "Demote to Customer"}
          destructive={roleTarget?.nextRole === "customer"}
          reasonLabel="RBAC authorization justification"
          reasonPlaceholder="e.g. Owner-approved ops team onboarding / offboarding..."
          extraFields={
            <div className="ops-toolbar-group gt-small">
              <ShieldAlert size={16} aria-hidden="true" />
              <span>
                Target user ID: <strong className="gt-mono">{roleTarget?.account.id}</strong>
              </span>
            </div>
          }
          onClose={() => setRoleTarget(null)}
          onConfirm={async ({ reason }) => {
            if (!roleTarget) return;
            await apiClient.updateAdminUserRole({
              user_id: roleTarget.account.id,
              role: roleTarget.nextRole,
              reason
            });
            setBanner({
              tone: "success",
              message: `Updated role for ${roleTarget.account.email} to '${roleTarget.nextRole}' and revoked prior sessions.`
            });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "overview"] });
          }}
        />
      </div>
    </AdminShell>
  );
};
