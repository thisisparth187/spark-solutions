async function request(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "Request failed");
    error.data = data;
    throw error;
  }
  return data;
}

export const api = {
  state: () => request("/api/state"),
  book: (payload, token) =>
    request("/api/bookings", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    }),
  confirm: (id, vehicle) => request(`/api/bookings/${id}/confirm`, { method: "POST", body: JSON.stringify({ vehicle }) }),
  release: (id, vehicle) => request(`/api/bookings/${id}/release`, { method: "POST", body: JSON.stringify({ vehicle }) }),
  revise: (id, payload) =>
    request(`/api/bookings/${id}/revise`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  move: (id, slotId) =>
    request(`/api/bookings/${id}/move`, {
      method: "POST",
      body: JSON.stringify({ slotId }),
    }),
  register: (payload) =>
    request("/api/auth/register", { method: "POST", body: JSON.stringify(payload) }),
  login: (payload) =>
    request("/api/auth/login", { method: "POST", body: JSON.stringify(payload) }),
  logout: (token) =>
    request("/api/auth/logout", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    }),
  checkin: (payload, gate) =>
    request("/api/checkin", { method: "POST", body: JSON.stringify({ payload, gate }) }),
  checkinManual: (vehicle, gate) =>
    request("/api/checkin/manual", { method: "POST", body: JSON.stringify({ vehicle, gate }) }),
  adminRemove: (id) => request(`/api/admin/bookings/${id}`, { method: "DELETE" }),
  reset: () => request("/api/reset", { method: "POST" }),
};

export function timeToMinutes(value) {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToTime(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
