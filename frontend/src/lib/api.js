const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const TOKEN_KEY = "lifeline_auth_token";
const USER_KEY = "lifeline_auth_user";

export function getStoredAuth() {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    const rawUser = localStorage.getItem(USER_KEY);
    const user = rawUser ? JSON.parse(rawUser) : null;
    if (token && user) return { token, user };
  } catch {
    // Ignore storage parse error
  }
  return { token: null, user: null };
}

export function saveAuth(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuth() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

async function request(path, options = {}, { auth = true } = {}) {
  const url = `${API_BASE}${path}`;
  const { token } = getStoredAuth();
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  if (auth && token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (response.status === 401 && auth) {
    clearAuth();
    const err = new Error("Your session has expired. Please sign in again.");
    err.code = "UNAUTHORIZED";
    throw err;
  }

  if (!response.ok) {
    const message =
      typeof data === "object" && data?.detail
        ? data.detail
        : "Unable to complete request right now.";
    throw new Error(message);
  }

  return data;
}

export function fetchHealth() {
  return request("/api/health", {}, { auth: false });
}

export function loginUser({ email, password }) {
  return request(
    "/api/login",
    {
      method: "POST",
      body: JSON.stringify({ email, password }),
    },
    { auth: false }
  );
}

export function registerUser(payload) {
  return request(
    "/api/register",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    { auth: false }
  );
}

export function fetchCurrentUser() {
  return request("/api/me");
}

export function submitDonorRequest({ blood_type, product, radius_km }) {
  const body = { blood_type, product };
  if (radius_km) {
    body.radius_km = Number(radius_km);
  }
  return request("/api/request-donor", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function fetchDonorsMap({ blood_type = "", radius_km = 50 } = {}) {
  const params = new URLSearchParams({ radius_km: String(radius_km) });
  if (blood_type) {
    params.set("blood_type", blood_type);
  }
  return request(`/api/donors/map?${params.toString()}`);
}

export function fetchAuditLogs({
  range = "30d",
  start_date = "",
  end_date = "",
  search = "",
  limit = 300,
} = {}) {
  const params = new URLSearchParams({
    range,
    limit: String(limit),
  });
  if (start_date) params.set("start_date", start_date);
  if (end_date) params.set("end_date", end_date);
  if (search) params.set("search", search);
  return request(`/api/audit-logs?${params.toString()}`);
}

export function fetchDonorMe() {
  return request("/api/donor/me");
}

export function updateDonorConsent({ consent_active, consented_components }) {
  const body = { consent_active };
  if (consented_components !== undefined) {
    body.consented_components = consented_components;
  }
  return request("/api/donor/consent", {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function triggerLegacyBot({ blood_type, product, destination }) {
  return request("/api/legacy-bot", {
    method: "POST",
    body: JSON.stringify({ blood_type, product, destination }),
  });
}
