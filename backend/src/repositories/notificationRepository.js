const { query } = require('../config/db');

async function createMany(items) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const created = [];
  for (const item of items) {
    const res = await query(
      `INSERT INTO notifications (user_id, type, title, message, link)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, user_id AS "userId", type, title, message, link, is_read AS "isRead", created_at AS "createdAt"`,
      [item.userId, item.type, item.title, item.message, item.link || null]
    );
    if (res.rows[0]) created.push(res.rows[0]);
  }
  return created;
}

async function findByUserId(userId, limit = 30) {
  const result = await query(
    `SELECT id, user_id AS "userId", type, title, message, link,
            is_read AS "isRead", created_at AS "createdAt"
     FROM notifications
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [userId, limit]
  );
  return result.rows;
}

async function countUnread(userId) {
  const result = await query(
    `SELECT COUNT(*)::int AS "unreadCount"
     FROM notifications
     WHERE user_id = $1 AND is_read = FALSE`,
    [userId]
  );
  return result.rows[0]?.unreadCount || 0;
}

async function markAsRead(notificationId, userId) {
  const result = await query(
    `UPDATE notifications
     SET is_read = TRUE
     WHERE id = $1 AND user_id = $2
     RETURNING id, is_read AS "isRead"`,
    [notificationId, userId]
  );
  return result.rows[0] || null;
}

async function markAllAsRead(userId) {
  const result = await query(
    `UPDATE notifications
     SET is_read = TRUE
     WHERE user_id = $1 AND is_read = FALSE`,
    [userId]
  );
  return result.rowCount || 0;
}

module.exports = {
  createMany,
  findByUserId,
  countUnread,
  markAsRead,
  markAllAsRead,
};
