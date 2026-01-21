import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const mockApi = {
  me: vi.fn(),
  login: vi.fn(),
  bootstrap: vi.fn(),
  logout: vi.fn(),
  listUsers: vi.fn(),
  getUser: vi.fn(),
  createUser: vi.fn(),
  updateUser: vi.fn(),
  deleteUser: vi.fn(),
  resetUserPassword: vi.fn(),
  listAuditLogs: vi.fn(),
  exportAuditLogs: vi.fn(),
  listFlags: vi.fn(),
  updateFlag: vi.fn(),
  listOrgs: vi.fn(),
  createOrg: vi.fn(),
  getOrg: vi.fn(),
  updateOrg: vi.fn(),
  deleteOrg: vi.fn(),
  addOrgMember: vi.fn(),
  removeOrgMember: vi.fn()
};

vi.mock("../lib/api.js", () => ({
  api: mockApi,
  getAccessToken: vi.fn(),
  setAccessToken: vi.fn(),
  getStoredUser: vi.fn(),
  setStoredUser: vi.fn()
}));

vi.mock("socket.io-client", () => ({
  io: () => ({
    on: vi.fn(),
    disconnect: vi.fn()
  })
}));

afterEach(() => {
  vi.clearAllMocks();
});

function setupFlags() {
  mockApi.listFlags.mockResolvedValue({ flags: [] });
}

describe("App", () => {
  it("shows login screen when unauthenticated", async () => {
    setupFlags();
    const { default: App } = await import("./App.jsx");
    render(<App />);

    expect(screen.getByText("Welcome back")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
  });

  it("renders users list for authenticated admin", async () => {
    setupFlags();
    const apiModule = await import("../lib/api.js");
    apiModule.getAccessToken.mockReturnValue("token");

    mockApi.me.mockResolvedValue({
      user: { id: "u1", email: "admin@company.com", role: "ADMIN" }
    });
    mockApi.listUsers.mockResolvedValue({
      items: [
        {
          id: "u1",
          email: "admin@company.com",
          role: "ADMIN",
          isActive: true
        }
      ],
      total: 1,
      page: 1,
      pageSize: 10,
      totalPages: 1
    });

    const { default: App } = await import("./App.jsx");
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Users" })).toBeInTheDocument();
    await screen.findByText(/admin@company.com/);
  });

  it("switches to audit logs view", async () => {
    setupFlags();
    const apiModule = await import("../lib/api.js");
    apiModule.getAccessToken.mockReturnValue("token");

    mockApi.me.mockResolvedValue({
      user: { id: "u1", email: "admin@company.com", role: "ADMIN" }
    });
    mockApi.listUsers.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
      totalPages: 1
    });
    mockApi.listAuditLogs.mockResolvedValue({
      items: [
        {
          id: "log1",
          action: "USER_LOGIN",
          createdAt: new Date().toISOString(),
          targetId: "u1",
          actor: { email: "admin@company.com" }
        }
      ],
      total: 1,
      page: 1,
      pageSize: 10,
      totalPages: 1
    });

    const { default: App } = await import("./App.jsx");
    render(<App />);

    await screen.findByRole("heading", { name: "Users" });
    fireEvent.click(screen.getByRole("button", { name: "Audit Logs" }));

    await waitFor(() => {
      expect(screen.getByText("USER LOGIN")).toBeInTheDocument();
    });
  });
});
