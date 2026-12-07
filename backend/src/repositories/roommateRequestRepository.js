const { query } = require('../config/db');

async function findPendingRequest(senderId, receiverId) {
  const result = await query(
    `SELECT id FROM roommate_requests
     WHERE sender_id = $1 AND receiver_id = $2 AND status = 'PENDING'`,
    [senderId, receiverId]
  );
  return result.rows[0] || null;
}

const SAME_ROOM_EXISTS_SQL = `
  EXISTS (
    SELECT 1
    FROM room_members rm1
    JOIN room_members rm2 ON rm1.room_id = rm2.room_id
    WHERE rm1.user_id = rr.sender_id AND rm2.user_id = rr.receiver_id
  )
`;

async function findActiveRelationshipBetween(userAId, userBId) {
  const result = await query(
    `SELECT rr.id, rr.sender_id AS "senderId", rr.receiver_id AS "receiverId", rr.status
     FROM roommate_requests rr
     WHERE ((rr.sender_id = $1 AND rr.receiver_id = $2) OR (rr.sender_id = $2 AND rr.receiver_id = $1))
       AND (
         rr.status = 'PENDING'
         OR (rr.status = 'ACCEPTED' AND ${SAME_ROOM_EXISTS_SQL})
       )
     ORDER BY CASE rr.status WHEN 'ACCEPTED' THEN 1 ELSE 2 END, rr.created_at DESC
     LIMIT 1`,
    [userAId, userBId]
  );
  return result.rows[0] || null;
}

async function findPendingRoomInvite(receiverId, roomId) {
  const result = await query(
    `SELECT id FROM roommate_requests
     WHERE receiver_id = $1 AND room_id = $2 AND status = 'PENDING'`,
    [receiverId, roomId]
  );
  return result.rows[0] || null;
}

async function findById(id) {
  const result = await query(
    'SELECT id, sender_id AS "senderId", receiver_id AS "receiverId", room_id AS "roomId", status, message, created_at AS "createdAt" FROM roommate_requests WHERE id = $1',
    [id]
  );
  return result.rows[0] || null;
}

async function create({ senderId, receiverId, roomId, message, status = 'PENDING' }) {
  const result = await query(
    `INSERT INTO roommate_requests (sender_id, receiver_id, room_id, message, status)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, sender_id AS "senderId", receiver_id AS "receiverId", room_id AS "roomId", status, message, created_at AS "createdAt"`,
    [senderId, receiverId, roomId, message, status]
  );
  return result.rows[0];
}

async function findReceivedRequests(receiverId) {
  const result = await query(
    `SELECT rr.id,
            CASE
              WHEN rr.status = 'ACCEPTED' AND NOT ${SAME_ROOM_EXISTS_SQL} THEN 'LEFT'
              ELSE rr.status
            END AS status,
            rr.message, rr.created_at AS "createdAt",
            u.id AS "senderId", u.full_name AS "senderName", u.student_id AS "senderStudentId", u.email AS "senderEmail",
            p.faculty AS "senderFaculty", p.cohort AS "senderCohort", p.campus AS "senderCampus",
            p.phone AS "senderPhone", p.zalo AS "senderZalo",
            COALESCE(r.id, cur_rm.room_id) AS "roomId",
            COALESCE(r.name, cur_r.name) AS "roomName"
     FROM roommate_requests rr
     JOIN users u ON u.id = rr.sender_id
     LEFT JOIN profiles p ON p.user_id = u.id
     LEFT JOIN rooms r ON r.id = rr.room_id
     LEFT JOIN room_members cur_rm ON (cur_rm.user_id = rr.receiver_id AND rr.status = 'ACCEPTED')
     LEFT JOIN rooms cur_r ON cur_r.id = cur_rm.room_id
     WHERE rr.receiver_id = $1
     ORDER BY rr.created_at DESC`,
    [receiverId]
  );
  return result.rows;
}

async function findSentRequests(senderId) {
  const result = await query(
    `SELECT rr.id,
            CASE
              WHEN rr.status = 'ACCEPTED' AND NOT ${SAME_ROOM_EXISTS_SQL} THEN 'LEFT'
              ELSE rr.status
            END AS status,
            rr.message, rr.created_at AS "createdAt",
            u.id AS "receiverId", u.full_name AS "receiverName", u.student_id AS "receiverStudentId", u.email AS "receiverEmail",
            p.faculty AS "receiverFaculty", p.cohort AS "receiverCohort", p.campus AS "receiverCampus",
            p.phone AS "receiverPhone", p.zalo AS "receiverZalo",
            COALESCE(r.id, cur_rm.room_id) AS "roomId",
            COALESCE(r.name, cur_r.name) AS "roomName"
     FROM roommate_requests rr
     JOIN users u ON u.id = rr.receiver_id
     LEFT JOIN profiles p ON p.user_id = u.id
     LEFT JOIN rooms r ON r.id = rr.room_id
     LEFT JOIN room_members cur_rm ON (cur_rm.user_id = rr.sender_id AND rr.status = 'ACCEPTED')
     LEFT JOIN rooms cur_r ON cur_r.id = cur_rm.room_id
     WHERE rr.sender_id = $1
     ORDER BY rr.created_at DESC`,
    [senderId]
  );
  return result.rows;
}

async function findAllRelationshipsForUser(userId) {
  const result = await query(
    `SELECT
       CASE WHEN rr.sender_id = $1 THEN rr.receiver_id ELSE rr.sender_id END AS "targetUserId",
       CASE
         WHEN rr.status = 'ACCEPTED' AND NOT ${SAME_ROOM_EXISTS_SQL} THEN 'NONE'
         WHEN rr.status = 'LEFT' THEN 'NONE'
         ELSE rr.status
       END AS status
     FROM roommate_requests rr
     WHERE rr.sender_id = $1 OR rr.receiver_id = $1
     ORDER BY CASE
       WHEN rr.status = 'ACCEPTED' AND ${SAME_ROOM_EXISTS_SQL} THEN 1
       WHEN rr.status = 'PENDING' THEN 2
       ELSE 3 END, rr.created_at DESC`,
    [userId]
  );
  const map = new Map();
  for (const row of result.rows) {
    if (!map.has(row.targetUserId)) {
      map.set(row.targetUserId, row.status);
    }
  }
  return map;
}

async function findRoomPendingInvitations(roomId) {
  const result = await query(
    `SELECT rr.id, rr.receiver_id AS "receiverId", rr.status, rr.created_at AS "createdAt",
            u.full_name AS "receiverName", u.email AS "receiverEmail", u.student_id AS "receiverStudentId"
     FROM roommate_requests rr
     JOIN users u ON u.id = rr.receiver_id
     WHERE rr.room_id = $1 AND rr.status = 'PENDING'
     ORDER BY rr.created_at DESC`,
    [roomId]
  );
  return result.rows;
}

async function updateStatus(id, status, roomId = null) {
  if (roomId) {
    const result = await query(
      `UPDATE roommate_requests SET status = $1, room_id = $2 WHERE id = $3
       RETURNING id, status, room_id AS "roomId"`,
      [status, roomId, id]
    );
    return result.rows[0];
  } else {
    const result = await query(
      `UPDATE roommate_requests SET status = $1 WHERE id = $2
       RETURNING id, status`,
      [status, id]
    );
    return result.rows[0];
  }
}

async function disconnectRoomMember(roomId, userId) {
  await query(
    `UPDATE roommate_requests
     SET status = 'LEFT'
     WHERE status = 'ACCEPTED'
       AND (
         (room_id = $1 AND (sender_id = $2 OR receiver_id = $2))
         OR (sender_id = $2 AND receiver_id IN (SELECT user_id FROM room_members WHERE room_id = $1))
         OR (receiver_id = $2 AND sender_id IN (SELECT user_id FROM room_members WHERE room_id = $1))
       )`,
    [roomId, userId]
  );
}

async function disconnectRoom(roomId) {
  await query(
    `UPDATE roommate_requests
     SET status = 'LEFT'
     WHERE status = 'ACCEPTED' AND room_id = $1`,
    [roomId]
  );
}

module.exports = {
  findPendingRequest,
  findActiveRelationshipBetween,
  findPendingRoomInvite,
  findById,
  create,
  findReceivedRequests,
  findSentRequests,
  findAllRelationshipsForUser,
  findRoomPendingInvitations,
  updateStatus,
  disconnectRoomMember,
  disconnectRoom
};
