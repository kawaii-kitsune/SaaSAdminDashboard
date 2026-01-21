const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000/v1";

function getCookie(name) {
  return document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${name}=`))
    ?.split("=")[1];
}

export function getAccessToken() {
  return localStorage.getItem("accessToken");
}

export function setAccessToken(token) {
  if (token) {
    localStorage.setItem("accessToken", token);
  } else {
    localStorage.removeItem("accessToken");
  }
}

export function getStoredUser() {
  const value = localStorage.getItem("currentUser");
  return value ? JSON.parse(value) : null;
}

export function setStoredUser(user) {
  if (user) {
    localStorage.setItem("currentUser", JSON.stringify(user));
  } else {
    localStorage.removeItem("currentUser");
  }
}

async function request(path, { method = "GET", body, auth = false } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (auth) {
    const token = getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    credentials: "include",
    body: body ? JSON.stringify(body) : undefined
  });

  if (res.status === 401 && auth) {
    const refresh = await fetch(`${API_URL}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: {
        "x-csrf-token": getCookie("csrfToken") || ""
      }
    });
    if (refresh.ok) {
      const data = await refresh.json();
      setAccessToken(data.accessToken);
      return request(path, { method, body, auth });
    }
  }

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = payload.error || "Request failed";
    throw new Error(message);
  }
  return payload;
}

async function requestBlob(path, { auth = false } = {}) {
  const headers = {};
  if (auth) {
    const token = getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${API_URL}${path}`, {
    method: "GET",
    headers,
    credentials: "include"
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    throw new Error(payload.error || "Request failed");
  }
  return res.blob();
}

export const api = {
  login: (body) => request("/auth/login", { method: "POST", body }),
  bootstrap: (body) => request("/auth/bootstrap", { method: "POST", body }),
  logout: () => request("/auth/logout", { method: "POST" }),
  me: () => request("/auth/me", { auth: true }),
  listUsers: (params) =>
    request(`/users?${new URLSearchParams(params)}`, { auth: true }),
  exportUsers: (params) =>
    requestBlob(`/users/export?${new URLSearchParams(params)}`, { auth: true }),
  getUser: (id) => request(`/users/${id}`, { auth: true }),
  createUser: (body) => request("/users", { method: "POST", body, auth: true }),
  updateUser: (id, body) => request(`/users/${id}`, { method: "PUT", body, auth: true }),
  deleteUser: (id) => request(`/users/${id}`, { method: "DELETE", auth: true }),
  resetUserPassword: (id, body) =>
    request(`/users/${id}/reset-password`, { method: "POST", body, auth: true }),
  listAuditLogs: (params) =>
    request(`/audit-logs?${new URLSearchParams(params)}`, { auth: true }),
  exportAuditLogs: (params) =>
    requestBlob(`/audit-logs/export?${new URLSearchParams(params)}`, { auth: true }),
  analyticsOverview: (params) =>
    request(`/analytics/overview?${new URLSearchParams(params)}`, { auth: true }),
  listFlags: () => request("/flags", { auth: true }),
  updateFlag: (key, body) => request(`/flags/${key}`, { method: "PUT", body, auth: true }),
  listOrgs: (params) =>
    request(`/orgs?${new URLSearchParams(params)}`, { auth: true }),
  createOrg: (body) => request("/orgs", { method: "POST", body, auth: true }),
  getOrg: (id) => request(`/orgs/${id}`, { auth: true }),
  updateOrg: (id, body) => request(`/orgs/${id}`, { method: "PUT", body, auth: true }),
  deleteOrg: (id) => request(`/orgs/${id}`, { method: "DELETE", auth: true }),
  addOrgMember: (id, body) =>
    request(`/orgs/${id}/members`, { method: "POST", body, auth: true }),
  removeOrgMember: (orgId, memberId) =>
    request(`/orgs/${orgId}/members/${memberId}`, { method: "DELETE", auth: true }),
  exportOrgMembers: (id) =>
    requestBlob(`/orgs/${id}/members/export`, { auth: true })
};
