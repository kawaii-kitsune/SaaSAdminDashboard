import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  api,
  setAccessToken,
  getAccessToken,
  getStoredUser,
  setStoredUser
} from "../lib/api.js";
import { io } from "socket.io-client";

const baseViews = ["Users", "Organizations", "Insights", "Audit Logs", "Feature Flags"];

function useFormState(initial) {
  const [values, setValues] = useState(initial);
  const update = (key) => (event) =>
    setValues((prev) => ({ ...prev, [key]: event.target.value }));
  const reset = () => setValues(initial);
  return { values, update, reset, setValues };
}

export default function App() {
  const [session, setSession] = useState({ user: null, loading: true });
  const [activeView, setActiveView] = useState("Users");
  const [error, setError] = useState("");
  const [flags, setFlags] = useState({});
  const [flagsStatus, setFlagsStatus] = useState("idle");

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      setSession({ user: null, loading: false });
      return;
    }
    api
      .me()
      .then((res) => {
        setStoredUser(res.user);
        setSession({ user: res.user, loading: false });
      })
      .catch(() => {
        setAccessToken(null);
        setStoredUser(null);
        setSession({ user: null, loading: false });
      });
  }, []);

  const onLogin = (user) => {
    setStoredUser(user);
    setSession({ user, loading: false });
  };

  useEffect(() => {
    if (!session.user) return;
    setFlagsStatus("loading");
    api
      .listFlags()
      .then((res) => {
        const mapped = res.flags.reduce((acc, flag) => {
          acc[flag.key] = flag.enabled;
          return acc;
        }, {});
        setFlags(mapped);
        setFlagsStatus("idle");
      })
      .catch(() => setFlagsStatus("error"));
  }, [session.user]);

  useEffect(() => {
    if (activeView === "Insights" && flags.insightsDashboard === false) {
      setActiveView("Users");
    }
  }, [activeView, flags.insightsDashboard]);

  if (session.loading) {
    return (
      <div className="app-shell">
        <div className="card">Loading...</div>
      </div>
    );
  }

  if (!session.user) {
    return <AuthPanel onLogin={onLogin} setError={setError} error={error} />;
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">SaaS Admin Dashboard</p>
          <h1>Users & audit trail</h1>
          <p className="muted">Signed in as {session.user.email}</p>
        </div>
        <button
          className="ghost"
          onClick={async () => {
            await api.logout();
            setAccessToken(null);
            setStoredUser(null);
            setSession({ user: null, loading: false });
          }}
        >
          Sign out
        </button>
      </header>

      <div className="grid">
        <nav className="sidebar">
          {baseViews
            .filter((view) => (view === "Insights" ? flags.insightsDashboard !== false : true))
            .map((view) => (
            <button
              key={view}
              className={view === activeView ? "active" : ""}
              onClick={() => setActiveView(view)}
            >
              {view}
            </button>
          ))}
        </nav>
        <main className="content">
          {activeView === "Users" && <UsersView csvEnabled={flags.csvExports !== false} />}
          {activeView === "Organizations" && (
            <OrganizationsView csvEnabled={flags.csvExports !== false} />
          )}
          {activeView === "Insights" && <InsightsView />}
          {activeView === "Audit Logs" && (
            <AuditView
              realtimeEnabled={flags.realtimeAudit !== false}
              csvEnabled={flags.csvExports !== false}
            />
          )}
          {activeView === "Feature Flags" && (
            <FeatureFlagsView
              flags={flags}
              setFlags={setFlags}
              status={flagsStatus}
            />
          )}
        </main>
      </div>
    </div>
  );
}

function AuthPanel({ onLogin, setError, error }) {
  const form = useFormState({ email: "", password: "" });
  const [mode, setMode] = useState("login");
  const title = mode === "login" ? "Welcome back" : "Bootstrap admin";

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    try {
      if (mode === "bootstrap") {
        await api.bootstrap(form.values);
      }
      const result = await api.login(form.values);
      setAccessToken(result.accessToken);
      setStoredUser(result.user);
      onLogin(result.user);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="auth-layout">
      <div className="auth-card">
        <div>
          <p className="eyebrow">SaaS Admin Dashboard</p>
          <h1>{title}</h1>
          <p className="muted">
            {mode === "login"
              ? "Sign in with your admin credentials."
              : "Create the first admin account."}
          </p>
        </div>
        <form className="stack" onSubmit={handleSubmit}>
          <label>
            Email
            <input
              type="email"
              value={form.values.email}
              onChange={form.update("email")}
              placeholder="admin@company.com"
              required
            />
          </label>
          <label>
            Password
            <input
              type="password"
              value={form.values.password}
              onChange={form.update("password")}
              placeholder="••••••••"
              required
            />
          </label>
          {error && <p className="error">{error}</p>}
          <button type="submit">Continue</button>
        </form>
        <button
          className="ghost"
          onClick={() => setMode(mode === "login" ? "bootstrap" : "login")}
          type="button"
        >
          {mode === "login" ? "First time setup" : "Back to sign in"}
        </button>
      </div>
    </div>
  );
}

function UsersView({ csvEnabled }) {
  const [data, setData] = useState({ items: [], total: 0, page: 1, pageSize: 10 });
  const [status, setStatus] = useState("idle");
  const [actionError, setActionError] = useState("");
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [userDetail, setUserDetail] = useState(null);
  const [detailStatus, setDetailStatus] = useState("idle");
  const [resetMessage, setResetMessage] = useState("");
  const [exporting, setExporting] = useState(false);
  const filters = useFormState({ query: "", role: "", isActive: "" });
  const createForm = useFormState({ email: "", password: "", role: "USER" });
  const resetForm = useFormState({ password: "" });

  const load = async (page = 1, params = {}) => {
    setStatus("loading");
    try {
      const payload = await api.listUsers({ page, pageSize: 10, ...params });
      setData(payload);
      setStatus("idle");
    } catch (err) {
      setStatus("error");
      setActionError(err.message);
    }
  };

  useEffect(() => {
    load(1, filters.values);
  }, []);

  useEffect(() => {
    if (!selectedUserId) return;
    setDetailStatus("loading");
    api
      .getUser(selectedUserId)
      .then((res) => {
        setUserDetail(res.user);
        setDetailStatus("idle");
      })
      .catch((err) => {
        setDetailStatus("error");
        setActionError(err.message);
      });
  }, [selectedUserId]);

  const applyFilters = async () => {
    setActionError("");
    await load(1, filters.values);
  };

  const onCreate = async (event) => {
    event.preventDefault();
    setActionError("");
    try {
      await api.createUser(createForm.values);
      createForm.reset();
      await load(1, filters.values);
    } catch (err) {
      setActionError(err.message);
    }
  };

  const onUpdate = async (id, patch) => {
    setActionError("");
    try {
      await api.updateUser(id, patch);
      await load(data.page, filters.values);
      if (selectedUserId === id) {
        const detail = await api.getUser(id);
        setUserDetail(detail.user);
      }
    } catch (err) {
      setActionError(err.message);
    }
  };

  const onExport = async () => {
    setActionError("");
    setExporting(true);
    try {
      const blob = await api.exportUsers(filters.values);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "users.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const onResetPassword = async (event) => {
    event.preventDefault();
    if (!selectedUserId) return;
    setActionError("");
    setResetMessage("");
    try {
      await api.resetUserPassword(selectedUserId, resetForm.values);
      resetForm.reset();
      setResetMessage("Temporary password set.");
    } catch (err) {
      setActionError(err.message);
    }
  };

  return (
    <section className="stack">
      <div className="panel">
        <div>
          <h2>Users</h2>
          <p className="muted">Manage access, roles, and active status.</p>
        </div>
        <form className="row" onSubmit={(event) => event.preventDefault()}>
          <input
            placeholder="Search email"
            value={filters.values.query}
            onChange={filters.update("query")}
          />
          <select value={filters.values.role} onChange={filters.update("role")}>
            <option value="">All roles</option>
            <option value="ADMIN">Admin</option>
            <option value="USER">User</option>
          </select>
          <select
            value={filters.values.isActive}
            onChange={filters.update("isActive")}
          >
            <option value="">All status</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>
          <button type="button" onClick={applyFilters}>
            Apply
          </button>
          <button
            type="button"
            className="ghost"
            onClick={onExport}
            disabled={!csvEnabled || exporting}
          >
            {exporting ? "Exporting..." : "Export CSV"}
          </button>
        </form>
      </div>

      <div className="panel">
        <h3>Add user</h3>
        <form className="row form-row" onSubmit={onCreate}>
          <input
            type="email"
            placeholder="user@company.com"
            value={createForm.values.email}
            onChange={createForm.update("email")}
            required
          />
          <input
            type="password"
            placeholder="Temporary password"
            value={createForm.values.password}
            onChange={createForm.update("password")}
            required
          />
          <select value={createForm.values.role} onChange={createForm.update("role")}>
            <option value="USER">User</option>
            <option value="ADMIN">Admin</option>
          </select>
          <button type="submit">Create</button>
        </form>
      </div>

      <div className="panel table">
        {status === "loading" ? (
          <p className="muted">Loading users...</p>
        ) : status === "error" ? (
          <p className="error">Failed to load users.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.items.length === 0 ? (
                <tr>
                  <td colSpan="4" className="muted">
                    No users found.
                  </td>
                </tr>
              ) : (
                data.items.map((user) => (
                  <tr key={user.id}>
                    <td>{user.email}</td>
                    <td>
                      <select
                        value={user.role}
                        onChange={(event) =>
                          onUpdate(user.id, { role: event.target.value })
                        }
                      >
                        <option value="ADMIN">Admin</option>
                        <option value="USER">User</option>
                      </select>
                    </td>
                    <td>
                      <button
                        className={user.isActive ? "pill active" : "pill"}
                        onClick={() => {
                          if (
                            window.confirm(
                              `Mark ${user.email} as ${user.isActive ? "inactive" : "active"}?`
                            )
                          ) {
                            onUpdate(user.id, { isActive: !user.isActive });
                          }
                        }}
                      >
                        {user.isActive ? "Active" : "Inactive"}
                      </button>
                    </td>
                    <td>
                      <button
                        className="ghost"
                        onClick={() => {
                          if (window.confirm(`Deactivate ${user.email}?`)) {
                            onUpdate(user.id, { isActive: false });
                          }
                        }}
                      >
                        Deactivate
                      </button>
                      <button className="ghost" onClick={() => setSelectedUserId(user.id)}>
                        View
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
        {actionError && <p className="error">{actionError}</p>}
        <Pagination data={data} onPageChange={(page) => load(page, filters.values)} />
      </div>
      {selectedUserId && (
        <UserDrawer
          user={userDetail}
          status={detailStatus}
          onClose={() => {
            setSelectedUserId(null);
            setUserDetail(null);
            setResetMessage("");
          }}
          resetForm={resetForm}
          onResetPassword={onResetPassword}
          resetMessage={resetMessage}
        />
      )}
    </section>
  );
}

function UserDrawer({ user, status, onClose, resetForm, onResetPassword, resetMessage }) {
  return (
    <div className="drawer-overlay" onClick={onClose}>
      <aside className="drawer" onClick={(event) => event.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <p className="eyebrow">User detail</p>
            <h3>{user?.email || "Loading..."}</h3>
          </div>
          <button className="ghost" onClick={onClose}>
            Close
          </button>
        </div>

        {status === "loading" ? (
          <p className="muted">Loading user...</p>
        ) : status === "error" ? (
          <p className="error">Failed to load user.</p>
        ) : (
          <div className="stack">
            <div className="panel">
              <h4>Profile</h4>
              <div className="detail-grid">
                <div>
                  <p className="muted">Role</p>
                  <p>{user?.role}</p>
                </div>
                <div>
                  <p className="muted">Status</p>
                  <p>{user?.isActive ? "Active" : "Inactive"}</p>
                </div>
                <div>
                  <p className="muted">Created</p>
                  <p>{formatDate(user?.createdAt)}</p>
                </div>
                <div>
                  <p className="muted">Last login</p>
                  <p>{formatDate(user?.lastLoginAt)}</p>
                </div>
              </div>
            </div>

            <div className="panel">
              <h4>Organizations</h4>
              {user?.memberships?.length ? (
                <ul className="list">
                  {user.memberships.map((membership) => (
                    <li key={membership.id}>
                      <span>{membership.org.name}</span>
                      <span className="muted">{membership.role}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No organization memberships.</p>
              )}
            </div>

            <div className="panel">
              <h4>Reset password</h4>
              <form className="row" onSubmit={onResetPassword}>
                <input
                  type="password"
                  placeholder="Temporary password"
                  value={resetForm.values.password}
                  onChange={resetForm.update("password")}
                  required
                />
                <button type="submit">Set password</button>
              </form>
              {resetMessage && <p className="muted">{resetMessage}</p>}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}

function OrganizationsView({ csvEnabled }) {
  const [data, setData] = useState({ items: [], total: 0, page: 1, pageSize: 10 });
  const [status, setStatus] = useState("idle");
  const [actionError, setActionError] = useState("");
  const [selectedOrgId, setSelectedOrgId] = useState(null);
  const [orgDetail, setOrgDetail] = useState(null);
  const [exportingMembers, setExportingMembers] = useState(false);
  const filters = useFormState({ query: "" });
  const createForm = useFormState({ name: "" });
  const memberForm = useFormState({ email: "", role: "MEMBER" });
  const renameForm = useFormState({ name: "" });

  const load = async (page = 1, params = {}) => {
    setStatus("loading");
    try {
      const payload = await api.listOrgs({ page, pageSize: 10, ...params });
      setData(payload);
      setStatus("idle");
    } catch (err) {
      setStatus("error");
      setActionError(err.message);
    }
  };

  const loadOrg = async (id) => {
    try {
      const detail = await api.getOrg(id);
      setOrgDetail(detail.org);
      renameForm.setValues({ name: detail.org.name });
    } catch (err) {
      setActionError(err.message);
    }
  };

  useEffect(() => {
    load(1, filters.values);
  }, []);

  useEffect(() => {
    if (!selectedOrgId) return;
    loadOrg(selectedOrgId);
  }, [selectedOrgId]);

  const onCreate = async (event) => {
    event.preventDefault();
    setActionError("");
    try {
      await api.createOrg(createForm.values);
      createForm.reset();
      await load(1, filters.values);
    } catch (err) {
      setActionError(err.message);
    }
  };

  const onAddMember = async (event) => {
    event.preventDefault();
    if (!selectedOrgId) return;
    setActionError("");
    try {
      await api.addOrgMember(selectedOrgId, memberForm.values);
      memberForm.reset();
      await loadOrg(selectedOrgId);
    } catch (err) {
      setActionError(err.message);
    }
  };

  const onRename = async (event) => {
    event.preventDefault();
    if (!selectedOrgId) return;
    setActionError("");
    try {
      await api.updateOrg(selectedOrgId, renameForm.values);
      await loadOrg(selectedOrgId);
      await load(data.page, filters.values);
    } catch (err) {
      setActionError(err.message);
    }
  };

  const onRemoveMember = async (memberId) => {
    if (!selectedOrgId) return;
    setActionError("");
    try {
      if (!window.confirm("Remove this member from the organization?")) return;
      await api.removeOrgMember(selectedOrgId, memberId);
      await loadOrg(selectedOrgId);
    } catch (err) {
      setActionError(err.message);
    }
  };

  const onDeleteOrg = async () => {
    if (!selectedOrgId) return;
    setActionError("");
    try {
      if (!window.confirm("Delete this organization? This cannot be undone.")) return;
      await api.deleteOrg(selectedOrgId);
      setSelectedOrgId(null);
      setOrgDetail(null);
      await load(1, filters.values);
    } catch (err) {
      setActionError(err.message);
    }
  };

  const onExportMembers = async () => {
    if (!selectedOrgId) return;
    setActionError("");
    setExportingMembers(true);
    try {
      const blob = await api.exportOrgMembers(selectedOrgId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "org-members.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setExportingMembers(false);
    }
  };

  return (
    <section className="stack">
      <div className="panel">
        <div>
          <h2>Organizations</h2>
          <p className="muted">Group users into teams and manage access.</p>
        </div>
        <form className="row" onSubmit={(event) => event.preventDefault()}>
          <input
            placeholder="Search organizations"
            value={filters.values.query}
            onChange={filters.update("query")}
          />
          <button type="button" onClick={() => load(1, filters.values)}>
            Apply
          </button>
        </form>
      </div>

      <div className="panel">
        <h3>Create organization</h3>
        <form className="row" onSubmit={onCreate}>
          <input
            placeholder="Organization name"
            value={createForm.values.name}
            onChange={createForm.update("name")}
            required
          />
          <button type="submit">Create</button>
        </form>
      </div>

      <div className="panel table">
        {status === "loading" ? (
          <p className="muted">Loading organizations...</p>
        ) : status === "error" ? (
          <p className="error">Failed to load organizations.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.items.length === 0 ? (
                <tr>
                  <td colSpan="3" className="muted">
                    No organizations found.
                  </td>
                </tr>
              ) : (
                data.items.map((org) => (
                  <tr key={org.id}>
                    <td>{org.name}</td>
                    <td>{formatDate(org.createdAt)}</td>
                    <td>
                      <button className="ghost" onClick={() => setSelectedOrgId(org.id)}>
                        View
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
        {actionError && <p className="error">{actionError}</p>}
        <Pagination data={data} onPageChange={(page) => load(page, filters.values)} />
      </div>

      {selectedOrgId && orgDetail && (
        <div className="panel">
          <div className="row between">
            <div>
              <p className="eyebrow">Organization</p>
              <h3>{orgDetail.name}</h3>
            </div>
            <div className="row">
              <button
                className="ghost"
                onClick={() => {
                  setSelectedOrgId(null);
                  setOrgDetail(null);
                }}
              >
                Close
              </button>
              <button className="ghost" onClick={onDeleteOrg}>
                Delete
              </button>
            </div>
          </div>

          <form className="row" onSubmit={onRename}>
            <input
              value={renameForm.values.name}
              onChange={renameForm.update("name")}
              required
            />
            <button type="submit">Rename</button>
          </form>

          <div className="panel">
            <h4>Add member</h4>
            <form className="row" onSubmit={onAddMember}>
              <input
                type="email"
                placeholder="user@company.com"
                value={memberForm.values.email}
                onChange={memberForm.update("email")}
                required
              />
              <select value={memberForm.values.role} onChange={memberForm.update("role")}>
                <option value="MEMBER">Member</option>
                <option value="ADMIN">Admin</option>
                <option value="OWNER">Owner</option>
              </select>
              <button type="submit">Add</button>
            </form>
          </div>

          <div className="panel table">
            <table>
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {orgDetail.members.length === 0 ? (
                  <tr>
                    <td colSpan="4" className="muted">
                      No members yet.
                    </td>
                  </tr>
                ) : (
                  orgDetail.members.map((member) => (
                    <tr key={member.id}>
                      <td>{member.user.email}</td>
                      <td>{member.role}</td>
                      <td>{member.user.isActive ? "Active" : "Inactive"}</td>
                      <td>
                        <button className="ghost" onClick={() => onRemoveMember(member.id)}>
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="row">
            <button
              type="button"
              className="ghost"
              onClick={onExportMembers}
              disabled={!csvEnabled || exportingMembers}
            >
              {exportingMembers ? "Exporting..." : "Export Members CSV"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function InsightsView() {
  const [data, setData] = useState({ totalEvents: 0, actionCounts: {}, dailyLogins: [] });
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    setStatus("loading");
    api
      .analyticsOverview({ days: 30 })
      .then((payload) => {
        setData(payload);
        setStatus("idle");
      })
      .catch((err) => {
        setError(err.message);
        setStatus("error");
      });
  }, []);

  const maxLogin = Math.max(1, ...data.dailyLogins.map((d) => d.count));
  const topActions = Object.entries(data.actionCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  return (
    <section className="stack">
      <div className="panel">
        <div>
          <h2>Insights</h2>
          <p className="muted">30-day activity across authentication and admin actions.</p>
        </div>
      </div>

      {status === "loading" ? (
        <div className="panel">
          <p className="muted">Loading analytics...</p>
        </div>
      ) : status === "error" ? (
        <div className="panel">
          <p className="error">{error || "Failed to load analytics."}</p>
        </div>
      ) : (
        <>
          <div className="stats-grid">
            <div className="panel stat-card">
              <p className="muted">Total events</p>
              <h3>{data.totalEvents}</h3>
            </div>
            <div className="panel stat-card">
              <p className="muted">Logins (30d)</p>
              <h3>{data.actionCounts.USER_LOGIN || 0}</h3>
            </div>
            <div className="panel stat-card">
              <p className="muted">User changes</p>
              <h3>
                {(data.actionCounts.USER_CREATED || 0) +
                  (data.actionCounts.USER_UPDATED || 0) +
                  (data.actionCounts.USER_DELETED || 0)}
              </h3>
            </div>
            <div className="panel stat-card">
              <p className="muted">Org actions</p>
              <h3>
                {(data.actionCounts.ORG_CREATED || 0) +
                  (data.actionCounts.ORG_UPDATED || 0) +
                  (data.actionCounts.ORG_DELETED || 0)}
              </h3>
            </div>
          </div>

          <div className="panel">
            <h3>Daily logins</h3>
            <div className="bar-chart">
              {data.dailyLogins.map((item) => (
                <div key={item.date} className="bar" title={`${item.date}: ${item.count}`}>
                  <div style={{ height: `${(item.count / maxLogin) * 100}%` }} />
                </div>
              ))}
            </div>
          </div>

          <div className="panel">
            <h3>Top actions</h3>
            {topActions.length ? (
              <ul className="list">
                {topActions.map(([action, count]) => (
                  <li key={action}>
                    <span>{action.replace(/_/g, " ")}</span>
                    <span className="muted">{count}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">No actions recorded.</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function FeatureFlagsView({ flags, setFlags, status }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .listFlags()
      .then((res) => setItems(res.flags))
      .catch((err) => setError(err.message));
  }, [status]);

  const onToggle = async (flag) => {
    setError("");
    try {
      const updated = await api.updateFlag(flag.key, { enabled: !flag.enabled });
      setItems((prev) =>
        prev.map((item) => (item.key === flag.key ? updated.flag : item))
      );
      setFlags((prev) => ({ ...prev, [flag.key]: updated.flag.enabled }));
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section className="stack">
      <div className="panel">
        <div>
          <h2>Feature flags</h2>
          <p className="muted">Toggle UI and behavior flags for experimentation.</p>
        </div>
      </div>

      <div className="panel">
        {error && <p className="error">{error}</p>}
        {items.length === 0 ? (
          <p className="muted">No flags configured.</p>
        ) : (
          <ul className="list">
            {items.map((flag) => (
              <li key={flag.key}>
                <div>
                  <strong>{flag.key}</strong>
                  <p className="muted">{flag.description || "No description"}</p>
                </div>
                <button className="ghost" onClick={() => onToggle(flag)}>
                  {(flags[flag.key] ?? flag.enabled) ? "Enabled" : "Disabled"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function AuditView({ realtimeEnabled, csvEnabled }) {
  const [data, setData] = useState({ items: [], total: 0, page: 1, pageSize: 10 });
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const filters = useFormState({ action: "" });
  const [exporting, setExporting] = useState(false);
  const socketRef = useRef(null);

  const load = async (page = 1, params = {}) => {
    setStatus("loading");
    try {
      const payload = await api.listAuditLogs({ page, pageSize: 10, ...params });
      setData(payload);
      setStatus("idle");
    } catch (err) {
      setStatus("error");
      setError(err.message);
    }
  };

  useEffect(() => {
    load(1, filters.values);
  }, []);

  useEffect(() => {
    if (!realtimeEnabled) return;
    socketRef.current = io("http://localhost:4000", {
      withCredentials: true
    });
    socketRef.current.on("audit:new", (log) => {
      setData((prev) => ({
        ...prev,
        items: [log, ...prev.items].slice(0, prev.pageSize)
      }));
    });
    return () => {
      socketRef.current?.disconnect();
    };
  }, [realtimeEnabled]);

  const onExport = async () => {
    setError("");
    setExporting(true);
    try {
      const blob = await api.exportAuditLogs(filters.values);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "audit-logs.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <section className="stack">
      <div className="panel">
        <div>
          <h2>Audit logs</h2>
          <p className="muted">Every authentication and user change event.</p>
        </div>
        <div className="row">
          <select value={filters.values.action} onChange={filters.update("action")}>
            <option value="">All actions</option>
            <option value="USER_CREATED">User created</option>
            <option value="USER_UPDATED">User updated</option>
            <option value="USER_DELETED">User deactivated</option>
            <option value="USER_PASSWORD_RESET">User password reset</option>
            <option value="USER_LOGIN">User login</option>
            <option value="USER_LOGOUT">User logout</option>
            <option value="TOKEN_REFRESH">Token refresh</option>
            <option value="ORG_CREATED">Organization created</option>
            <option value="ORG_UPDATED">Organization updated</option>
            <option value="ORG_DELETED">Organization deleted</option>
            <option value="ORG_MEMBER_ADDED">Organization member added</option>
            <option value="ORG_MEMBER_REMOVED">Organization member removed</option>
          </select>
          <button type="button" onClick={() => load(1, filters.values)}>
            Apply
          </button>
          <button
            type="button"
            className="ghost"
            onClick={onExport}
            disabled={!csvEnabled || exporting}
          >
            {exporting ? "Exporting..." : "Export CSV"}
          </button>
        </div>
        {error && status !== "error" && <p className="error">{error}</p>}
      </div>

      <div className="panel table">
        {status === "error" ? (
          <p className="error">{error || "Failed to load audit logs."}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Target</th>
              </tr>
            </thead>
            <tbody>
              {data.items.length === 0 ? (
                <tr>
                  <td colSpan="4" className="muted">
                    No audit logs found.
                  </td>
                </tr>
              ) : (
                data.items.map((log) => (
                  <tr key={log.id}>
                    <td>{new Date(log.createdAt).toLocaleString()}</td>
                    <td>{log.actor?.email || "System"}</td>
                    <td>{log.action.replace(/_/g, " ")}</td>
                    <td>{log.targetId || "-"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
        <Pagination data={data} onPageChange={(page) => load(page, filters.values)} />
      </div>
    </section>
  );
}

function Pagination({ data, onPageChange }) {
  const pages = useMemo(() => {
    const totalPages = Math.max(data.totalPages || 1, 1);
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }, [data.totalPages]);

  if (!pages.length) return null;

  return (
    <div className="pagination">
      {pages.map((page) => (
        <button
          key={page}
          className={page === data.page ? "active" : ""}
          onClick={() => onPageChange(page)}
        >
          {page}
        </button>
      ))}
    </div>
  );
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}
