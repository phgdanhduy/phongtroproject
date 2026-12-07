const { pool, query } = require('../config/db');

async function createExpenseWithSplits({ roomId, title, amount, category = 'LIVING', payerId, splitType = 'EQUAL', calculatedSplits }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const expenseRes = await client.query(
      `INSERT INTO expenses (room_id, title, amount, category, payer_id, split_type, version)
       VALUES ($1, $2, $3, $4, $5, $6, 1)
       RETURNING id, room_id AS "roomId", title, amount, category, payer_id AS "payerId",
                 split_type AS "splitType", version, created_at AS "createdAt"`,
      [roomId, title, amount, category, payerId, splitType.toUpperCase()]
    );

    const newExpense = expenseRes.rows[0];

    for (const split of calculatedSplits) {
      await client.query(
        `INSERT INTO expense_splits (expense_id, user_id, split_amount, metadata)
         VALUES ($1, $2, $3, $4)`,
        [newExpense.id, split.userId, split.splitAmount, JSON.stringify(split.metadata || {})]
      );
    }

    await client.query('COMMIT');
    return newExpense;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function updateExpenseWithSplits({ expenseId, roomId, title, amount, category, splitType, calculatedSplits, version }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const updateRes = await client.query(
      `UPDATE expenses
       SET title = COALESCE($1, title),
           amount = COALESCE($2, amount),
           category = COALESCE($3, category),
           split_type = COALESCE($4, split_type),
           version = version + 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $5 AND room_id = $6 AND version = $7
       RETURNING id, room_id AS "roomId", title, amount, category, payer_id AS "payerId",
                 split_type AS "splitType", version, updated_at AS "updatedAt", created_at AS "createdAt"`,
      [title ? title.trim() : null, amount ? Number(amount) : null, category || null, splitType ? splitType.toUpperCase() : null, expenseId, roomId, Number(version)]
    );

    if (updateRes.rowCount === 0) {
      await client.query('ROLLBACK');
      const conflictErr = new Error('Dữ liệu hóa đơn đã bị thành viên khác chỉnh sửa trước đó. Vui lòng tải lại trang và thử lại.');
      conflictErr.statusCode = 409;
      conflictErr.errorCode = 'OPTIMISTIC_LOCK_CONFLICT';
      throw conflictErr;
    }

    const updatedExpense = updateRes.rows[0];

    // Cập nhật lại chi tiết phân chia tiền
    if (calculatedSplits && calculatedSplits.length > 0) {
      await client.query('DELETE FROM expense_splits WHERE expense_id = $1', [expenseId]);
      for (const split of calculatedSplits) {
        await client.query(
          `INSERT INTO expense_splits (expense_id, user_id, split_amount, metadata)
           VALUES ($1, $2, $3, $4)`,
          [expenseId, split.userId, split.splitAmount, JSON.stringify(split.metadata || {})]
        );
      }
    }

    await client.query('COMMIT');
    return updatedExpense;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function findById(expenseId, roomId) {
  const result = await query(
    `SELECT e.id, e.room_id AS "roomId", e.title, e.amount, e.category,
            e.split_type AS "splitType", e.version, e.created_at AS "createdAt", e.updated_at AS "updatedAt",
            u.id AS "payerId", u.full_name AS "payerFullName"
     FROM expenses e
     LEFT JOIN users u ON u.id = e.payer_id
     WHERE e.id = $1 AND ($2::int IS NULL OR e.room_id = $2)`,
    [expenseId, roomId || null]
  );
  return result.rows[0] || null;
}

async function findByRoomId(roomId) {
  const result = await query(
    `SELECT e.id, e.title, e.amount, e.category, e.split_type AS "splitType", e.version,
            e.created_at AS "createdAt", e.updated_at AS "updatedAt",
            u.id AS "payerId", u.full_name AS "payerFullName"
     FROM expenses e
     LEFT JOIN users u ON u.id = e.payer_id
     WHERE e.room_id = $1
     ORDER BY e.created_at DESC`,
    [roomId]
  );
  return result.rows;
}

async function getTotalsPaidByRoomId(roomId) {
  const result = await query(
    `SELECT payer_id,
            COALESCE(SUM(amount), 0) AS "totalPaid",
            COALESCE(SUM(CASE WHEN category <> 'SETTLEMENT' THEN amount ELSE 0 END), 0) AS "nonSettlementPaid"
     FROM expenses
     WHERE room_id = $1
     GROUP BY payer_id`,
    [roomId]
  );
  return result.rows;
}

async function getTotalsOwedByRoomId(roomId) {
  const result = await query(
    `SELECT es.user_id,
            COALESCE(SUM(es.split_amount), 0) AS "totalOwed",
            COALESCE(SUM(CASE WHEN e.category <> 'SETTLEMENT' THEN es.split_amount ELSE 0 END), 0) AS "expenseOwed",
            COALESCE(SUM(CASE WHEN e.category = 'SETTLEMENT' THEN es.split_amount ELSE 0 END), 0) AS "settlementReceived"
     FROM expense_splits es
     JOIN expenses e ON e.id = es.expense_id
     WHERE e.room_id = $1
     GROUP BY es.user_id`,
    [roomId]
  );
  return result.rows;
}

async function getExpenseTitlesForBalances(roomId) {
  const result = await query(
    `SELECT e.id, e.title, e.payer_id AS "payerId", es.user_id AS "debtorId"
     FROM expenses e
     JOIN expense_splits es ON es.expense_id = e.id
     WHERE e.room_id = $1
       AND e.category <> 'SETTLEMENT'
       AND e.payer_id <> es.user_id
       AND e.id > COALESCE((
         SELECT MAX(s.id)
         FROM expenses s
         JOIN expense_splits ss ON ss.expense_id = s.id
         WHERE s.room_id = $1
           AND s.category = 'SETTLEMENT'
           AND (
             (s.payer_id = es.user_id AND ss.user_id = e.payer_id)
             OR (s.payer_id = e.payer_id AND ss.user_id = es.user_id)
           )
       ), 0)
     ORDER BY e.created_at ASC, e.id ASC`,
    [roomId]
  );
  return result.rows;
}

async function getSplitsByExpenseId(expenseId) {
  const result = await query(
    `SELECT es.id, es.user_id AS "userId", es.split_amount AS "splitAmount", es.metadata,
            u.full_name AS "fullName"
     FROM expense_splits es
     JOIN users u ON u.id = es.user_id
     WHERE es.expense_id = $1
     ORDER BY es.user_id ASC`,
    [expenseId]
  );
  return result.rows;
}

async function deleteById(expenseId, roomId) {
  const result = await query(
    'DELETE FROM expenses WHERE id = $1 AND room_id = $2 RETURNING id',
    [expenseId, roomId]
  );
  return result.rows[0] || null;
}

async function createSettlementRequest({ roomId, fromUserId, toUserId, amount, note }) {
  const result = await query(
    `INSERT INTO settlement_requests (room_id, from_user_id, to_user_id, amount, status, note)
     VALUES ($1, $2, $3, $4, 'PENDING', $5)
     RETURNING id, room_id AS "roomId", from_user_id AS "fromUserId", to_user_id AS "toUserId",
               amount, status, note, created_at AS "createdAt"`,
    [roomId, fromUserId, toUserId, amount, note || null]
  );
  return result.rows[0];
}

async function findPendingSettlementBetween(roomId, fromUserId, toUserId) {
  const result = await query(
    `SELECT id FROM settlement_requests
     WHERE room_id = $1 AND from_user_id = $2 AND to_user_id = $3 AND status = 'PENDING'
     LIMIT 1`,
    [roomId, fromUserId, toUserId]
  );
  return result.rows[0] || null;
}

async function findPendingSettlementsForUser(roomId, userId) {
  const result = await query(
    `SELECT id, from_user_id AS "fromUserId", to_user_id AS "toUserId", amount
     FROM settlement_requests
     WHERE room_id = $1 AND status = 'PENDING'
       AND (from_user_id = $2 OR to_user_id = $2)
     LIMIT 5`,
    [roomId, userId]
  );
  return result.rows;
}

async function findSettlementsByRoomId(roomId) {
  const result = await query(
    `SELECT sr.id, sr.room_id AS "roomId", sr.from_user_id AS "fromUserId", sr.to_user_id AS "toUserId",
            sr.amount, sr.status, sr.note, sr.created_at AS "createdAt", sr.responded_at AS "respondedAt",
            u1.full_name AS "fromName", u2.full_name AS "toName"
     FROM settlement_requests sr
     JOIN room_members rm1 ON rm1.room_id = sr.room_id AND rm1.user_id = sr.from_user_id
     JOIN room_members rm2 ON rm2.room_id = sr.room_id AND rm2.user_id = sr.to_user_id
     JOIN users u1 ON u1.id = sr.from_user_id
     JOIN users u2 ON u2.id = sr.to_user_id
     WHERE sr.room_id = $1
     ORDER BY sr.created_at DESC
     LIMIT 30`,
    [roomId]
  );
  return result.rows;
}

async function clearUnconfirmedSettlementsByRoom(roomId) {
  await query(
    `DELETE FROM settlement_requests
     WHERE room_id = $1 AND status IN ('PENDING', 'REJECTED')`,
    [roomId]
  );
}

async function clearRejectedSettlementsByRoom(roomId) {
  await query(
    `DELETE FROM settlement_requests
     WHERE room_id = $1 AND status = 'REJECTED'`,
    [roomId]
  );
}

async function clearUnconfirmedSettlementsForUser(roomId, userId) {
  await query(
    `DELETE FROM settlement_requests
     WHERE room_id = $1 AND status IN ('PENDING', 'REJECTED')
       AND (from_user_id = $2 OR to_user_id = $2)`,
    [roomId, userId]
  );
}

async function findSettlementById(settlementId, roomId) {
  const result = await query(
    `SELECT sr.id, sr.room_id AS "roomId", sr.from_user_id AS "fromUserId", sr.to_user_id AS "toUserId",
            sr.amount, sr.status, sr.note, sr.created_at AS "createdAt", sr.responded_at AS "respondedAt",
            u1.full_name AS "fromName", u2.full_name AS "toName"
     FROM settlement_requests sr
     JOIN users u1 ON u1.id = sr.from_user_id
     JOIN users u2 ON u2.id = sr.to_user_id
     WHERE sr.id = $1 AND sr.room_id = $2`,
    [settlementId, roomId]
  );
  return result.rows[0] || null;
}

async function confirmSettlementWithExpense({ settlementId, roomId, title, fromUserId, toUserId, amount }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const updateRes = await client.query(
      `UPDATE settlement_requests
       SET status = 'CONFIRMED', responded_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND room_id = $2 AND status = 'PENDING'
       RETURNING id, room_id AS "roomId", from_user_id AS "fromUserId", to_user_id AS "toUserId",
                 amount, status, note, created_at AS "createdAt", responded_at AS "respondedAt"`,
      [settlementId, roomId]
    );

    if (updateRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return null;
    }

    const expenseRes = await client.query(
      `INSERT INTO expenses (room_id, title, amount, category, payer_id, split_type, version)
       VALUES ($1, $2, $3, 'SETTLEMENT', $4, 'CUSTOM', 1)
       RETURNING id`,
      [roomId, title, amount, fromUserId]
    );

    await client.query(
      `INSERT INTO expense_splits (expense_id, user_id, split_amount, metadata)
       VALUES ($1, $2, $3, $4)`,
      [expenseRes.rows[0].id, toUserId, amount, JSON.stringify({ strategy: 'SETTLEMENT', settlementId })]
    );

    // Xóa các bản ghi REJECTED cũ giữa cùng cặp người trả - người nhận sau khi đã xác nhận thành công
    await client.query(
      `DELETE FROM settlement_requests
       WHERE room_id = $1 AND from_user_id = $2 AND to_user_id = $3 AND status = 'REJECTED'`,
      [roomId, fromUserId, toUserId]
    );

    await client.query('COMMIT');
    return {
      ...updateRes.rows[0],
      expenseId: expenseRes.rows[0].id
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function rejectSettlement(settlementId, roomId, note) {
  const result = await query(
    `UPDATE settlement_requests
     SET status = 'REJECTED',
         note = COALESCE($3, note),
         responded_at = CURRENT_TIMESTAMP
     WHERE id = $1 AND room_id = $2 AND status = 'PENDING'
     RETURNING id, room_id AS "roomId", from_user_id AS "fromUserId", to_user_id AS "toUserId",
               amount, status, note, created_at AS "createdAt", responded_at AS "respondedAt"`,
    [settlementId, roomId, note || null]
  );
  return result.rows[0] || null;
}

module.exports = {
  createExpenseWithSplits,
  updateExpenseWithSplits,
  findById,
  findByRoomId,
  getTotalsPaidByRoomId,
  getTotalsOwedByRoomId,
  getExpenseTitlesForBalances,
  getSplitsByExpenseId,
  deleteById,
  createSettlementRequest,
  findPendingSettlementBetween,
  findPendingSettlementsForUser,
  findSettlementsByRoomId,
  clearUnconfirmedSettlementsByRoom,
  clearRejectedSettlementsByRoom,
  clearUnconfirmedSettlementsForUser,
  findSettlementById,
  confirmSettlementWithExpense,
  rejectSettlement
};
