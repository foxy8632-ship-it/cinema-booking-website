export async function writeAudit(connection, actorId, action, resourceType, resourceId, details = {}) {
  await connection.execute(
    `INSERT INTO audit_logs (actor_user_id, action, resource_type, resource_id, details_json)
     VALUES (?, ?, ?, ?, ?)`,
    [actorId || null, action, resourceType, String(resourceId ?? ""), JSON.stringify(details)],
  );
}
