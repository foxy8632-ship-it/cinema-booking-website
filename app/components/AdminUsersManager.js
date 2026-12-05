"use client";

import { useEffect, useState } from "react";
import { readApiResponse } from "@/lib/api-response";

export default function AdminUsersManager() {
  const [users, setUsers] = useState([]);
  const [cinemas, setCinemas] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [currentUserId, setCurrentUserId] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [savingId, setSavingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  async function load() {
    const response = await fetch("/api/admin/users");
    const data = await readApiResponse(response, "Could not load users.");
    setUsers(data.users);
    setCinemas(data.cinemas);
    setCurrentUserId(String(data.currentUserId));
    setDrafts(Object.fromEntries(data.users.map((user) => [user.id, {
      role: user.role,
      status: user.status,
      assignedCinemaId: user.assigned_cinema_id || "",
    }])));
  }

  useEffect(() => { load().catch((err) => setError(err.message)); }, []);

  function update(id, key, value) {
    setDrafts((old) => ({
      ...old,
      [id]: {
        ...old[id],
        [key]: value,
        ...(key === "role" && value !== "cinema_staff" ? { assignedCinemaId: "" } : {}),
      },
    }));
  }

  async function save(id) {
    setError("");
    setMessage("");
    setSavingId(id);
    try {
      const response = await fetch(`/api/admin/users/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(drafts[id]),
      });
      await readApiResponse(response, "Could not update user access.");
      setMessage("User access updated.");
      await load();
    } catch (err) { setError(err.message); }
    finally { setSavingId(null); }
  }

  async function remove(user) {
    const confirmed = window.confirm(
      `Permanently delete ${user.fullname} (${user.email})? This removes the account, all bookings owned by this user, their tickets, payment/refund records, and reviews. This cannot be undone.`,
    );
    if (!confirmed) return;

    setError("");
    setMessage("");
    setDeletingId(user.id);
    try {
      const response = await fetch(`/api/admin/users/${user.id}`, { method: "DELETE" });
      const data = await readApiResponse(response, "Could not delete this user.");
      setMessage(`Permanently deleted ${user.fullname}, including ${data.deleted.bookings} owned booking(s), ${data.deleted.payments} payment record(s), and ${data.deleted.reviews} review(s).`);
      await load();
    } catch (err) { setError(err.message); }
    finally { setDeletingId(null); }
  }

  return <section className="admin-panel">
    <p className="admin-note">Public registration always creates Customers. Assign staff to a cinema. Keep at least one active Admin account. Deleting a user also permanently removes their owned booking history.</p>
    {error && <div className="notice notice-error">{error}</div>}
    {message && <div className="notice notice-success">{message}</div>}
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead><tr><th>User</th><th>Role</th><th>Assigned cinema</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{users.map((user) => <tr key={user.id}>
          <td><strong>{user.fullname}</strong><br /><small>{user.email}</small></td>
          <td><select value={drafts[user.id]?.role || user.role} onChange={(event) => update(user.id, "role", event.target.value)}>
            <option value="customer">Customer</option><option value="cinema_staff">Cinema Staff</option><option value="admin">Admin</option>
          </select></td>
          <td>{(drafts[user.id]?.role || user.role) === "cinema_staff" ? <select value={drafts[user.id]?.assignedCinemaId || ""} onChange={(event) => update(user.id, "assignedCinemaId", event.target.value)}>
            <option value="">Select cinema</option>{cinemas.map((cinema) => <option value={cinema.id} key={cinema.id}>{cinema.name} · {cinema.city}</option>)}
          </select> : <span>{user.role === "cinema_staff" ? user.cinema_name : "—"}</span>}</td>
          <td><select value={drafts[user.id]?.status || user.status} onChange={(event) => update(user.id, "status", event.target.value)}>
            <option value="active">Active</option><option value="disabled">Disabled</option>
          </select></td>
          <td className="user-actions">
            <button className="button button-small" disabled={savingId === user.id || deletingId === user.id} onClick={() => save(user.id)}>{savingId === user.id ? "Saving…" : "Save"}</button>
            {String(user.id) !== currentUserId && <button className="button button-small button-danger" disabled={deletingId === user.id || savingId === user.id} onClick={() => remove(user)}>{deletingId === user.id ? "Deleting…" : "Delete"}</button>}
          </td>
        </tr>)}</tbody>
      </table>
      {!users.length && <p className="muted">No user accounts found.</p>}
    </div>
  </section>;
}
