const expenseRepository = require('../repositories/expenseRepository');
const roomRepository = require('../repositories/roomRepository');
const { SplitStrategyFactory } = require('../strategies/splitStrategy');
const { simplifyDebtsWithVietQR } = require('../utils/debtSimplifier');
const { getCache, setCache, deleteCache } = require('../config/redis');
const metrics = require('../utils/metrics');
const { emitDomainEvent, EVENTS } = require('../utils/eventBus');
const { AppError } = require('../utils/errors');

const getBalanceCacheKey = (roomId) => `room:${roomId}:balances`;

/**
 * 1. Tạo khoản chi tiêu mới với Strategy Pattern & Invalidate Redis Cache
 */
async function createExpense(currentUserId, roomId, {
  title, amount,
  category = 'LIVING',
  payerId,
  splitType, splitStrategy,
  splits, participantIds,
  meters, meterDetails,
  unitPrice
}) {
  if (!roomId || !title || !title.trim() || !amount || Number(amount) <= 0) {
    throw new AppError('Vui lòng nhập tên khoản chi và số tiền hợp lệ (> 0)', 400, 'INVALID_INPUT');
  }

  const memberCheck = await roomRepository.findMember(roomId, currentUserId);
  if (!memberCheck) {
    throw new AppError('Bạn không có quyền thao tác trên phòng này', 403, 'FORBIDDEN');
  }

  const members = await roomRepository.findMembersByRoomId(roomId);
  if (!members || members.length === 0) {
    throw new AppError('Phòng chưa có thành viên nào', 400, 'EMPTY_ROOM');
  }

  const hasExplicitPayer = payerId !== undefined && payerId !== null && payerId !== '';
  const effectivePayerId = hasExplicitPayer ? Number(payerId) : currentUserId;
  if (!Number.isInteger(effectivePayerId) || !members.some(m => Number(m.userId) === effectivePayerId)) {
    throw new AppError('Người trả tiền (payerId) không thuộc phòng trọ này', 400, 'INVALID_PAYER');
  }
  const numAmount = Number(amount);
  const effectiveSplitType = (splitStrategy || splitType || 'EQUAL').toUpperCase();

  // Áp dụng Strategy Pattern để tính toán số tiền phân chia
  const strategy = SplitStrategyFactory.getStrategy(effectiveSplitType);
  const calculatedSplits = strategy.calculate(numAmount, members, {
    splits,
    participantIds,
    meters,
    meterDetails,
    unitPrice
  });

  const newExpense = await expenseRepository.createExpenseWithSplits({
    roomId,
    title: title.trim(),
    amount: numAmount,
    category,
    payerId: effectivePayerId,
    splitType: effectiveSplitType,
    calculatedSplits
  });

  // Xóa các bản ghi REJECTED cũ đã lỗi thời sau khi phát sinh hóa đơn mới làm đổi số tiền nợ
  if (typeof expenseRepository.clearRejectedSettlementsByRoom === 'function') {
    await expenseRepository.clearRejectedSettlementsByRoom(roomId);
  }

  // Invalidate cache công nợ phòng sau khi phát sinh hóa đơn mới
  await deleteCache(getBalanceCacheKey(roomId));
  metrics.recordCacheInvalidation();

  const actor = members.find(m => m.userId === currentUserId);
  emitDomainEvent(EVENTS.EXPENSE_CREATED, {
    roomId,
    expenseId: newExpense.id,
    actorId: currentUserId,
    actorName: actor?.fullName,
    title: newExpense.title,
    amount: numAmount,
    splitType: effectiveSplitType,
    recipientIds: members.filter(m => m.userId !== currentUserId).map(m => m.userId),
  });

  return {
    ...newExpense,
    splitStrategy: effectiveSplitType,
    amount: Number(newExpense.amount),
    splits: calculatedSplits
  };
}

/**
 * 2. Cập nhật khoản chi tiêu với Khóa lạc quan (Optimistic Locking)
 */
async function updateExpense(currentUserId, roomId, expenseId, {
  title,
  amount,
  category,
  splitType,
  splitStrategy,
  splits,
  participantIds,
  meters,
  meterDetails,
  unitPrice,
  version
}) {
  if (!roomId || !expenseId) {
    throw new AppError('Thiếu thông tin phòng hoặc hóa đơn', 400, 'INVALID_INPUT');
  }

  if (version === undefined || version === null) {
    throw new AppError('Thiếu phiên bản (version) để kiểm tra xung đột Optimistic Lock', 400, 'MISSING_VERSION');
  }

  const memberCheck = await roomRepository.findMember(roomId, currentUserId);
  if (!memberCheck) {
    throw new AppError('Bạn không có quyền thao tác trên phòng này', 403, 'FORBIDDEN');
  }

  const existingExpense = await expenseRepository.findById(expenseId, roomId);
  if (!existingExpense) {
    throw new AppError('Khoản chi tiêu không tồn tại trong phòng này', 404, 'NOT_FOUND');
  }

  const members = await roomRepository.findMembersByRoomId(roomId);
  const targetAmount = amount ? Number(amount) : Number(existingExpense.amount);
  const targetSplitType = (splitStrategy || splitType || existingExpense.splitType || 'EQUAL').toUpperCase();

  const strategy = SplitStrategyFactory.getStrategy(targetSplitType);
  const calculatedSplits = strategy.calculate(targetAmount, members, {
    splits,
    participantIds,
    meters,
    meterDetails,
    unitPrice
  });

  const updatedExpense = await expenseRepository.updateExpenseWithSplits({
    expenseId,
    roomId,
    title,
    amount: targetAmount,
    category,
    splitType: targetSplitType,
    calculatedSplits,
    version: Number(version)
  });

  // Xóa các yêu cầu đối soát chưa xác nhận (PENDING/REJECTED) đã lỗi thời sau khi sửa hóa đơn
  if (typeof expenseRepository.clearUnconfirmedSettlementsByRoom === 'function') {
    await expenseRepository.clearUnconfirmedSettlementsByRoom(roomId);
  }

  // Invalidate cache công nợ
  await deleteCache(getBalanceCacheKey(roomId));
  metrics.recordCacheInvalidation();

  const actor = members.find(m => m.userId === currentUserId);
  emitDomainEvent(EVENTS.EXPENSE_UPDATED, {
    roomId,
    expenseId,
    actorId: currentUserId,
    actorName: actor?.fullName,
    title: updatedExpense.title,
    amount: targetAmount,
    recipientIds: members.filter(m => m.userId !== currentUserId).map(m => m.userId),
  });

  return {
    ...updatedExpense,
    splitStrategy: targetSplitType,
    amount: Number(updatedExpense.amount),
    splits: calculatedSplits
  };
}

/**
 * 3. Lấy danh sách chi tiêu của phòng
 */
async function getExpenses(currentUserId, roomId) {
  const memberCheck = await roomRepository.findMember(roomId, currentUserId);
  if (!memberCheck) {
    throw new AppError('Bạn không thuộc phòng trọ này', 403, 'FORBIDDEN');
  }

  const rows = await expenseRepository.findByRoomId(roomId);

  return rows.map(row => ({
    id: row.id,
    title: row.title,
    amount: Number(row.amount),
    category: row.category,
    splitType: row.splitType || 'EQUAL',
    splitStrategy: row.splitType || 'EQUAL',
    version: row.version || 1,
    payer: {
      id: row.payerId,
      fullName: row.payerFullName
    },
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  }));
}

/**
 * 4. Xem công nợ phòng: Cache-Aside Redis + Min-Cash-Flow + VietQR động
 */
async function getBalances(currentUserId, roomId) {
  const memberCheck = await roomRepository.findMember(roomId, currentUserId);
  if (!memberCheck) {
    throw new AppError('Bạn không thuộc phòng trọ này', 403, 'FORBIDDEN');
  }

  const cacheKey = getBalanceCacheKey(roomId);

  // Bước 1 (Cache-Aside): Đọc từ Redis trước
  const cachedData = await getCache(cacheKey);
  if (cachedData) {
    metrics.recordCacheHit();
    return {
      source: 'REDIS_CACHE',
      ...cachedData
    };
  }

  metrics.recordCacheMiss();

  // Bước 2 (Cache Miss): Truy vấn PostgreSQL
  const room = await roomRepository.findById(roomId);
  const roomName = room?.name || `Phòng ${roomId}`;

  const members = await roomRepository.findMembersByRoomId(roomId);
  const paidRows = await expenseRepository.getTotalsPaidByRoomId(roomId);
  const owedRows = await expenseRepository.getTotalsOwedByRoomId(roomId);
  const expenseItems = typeof expenseRepository.getExpenseTitlesForBalances === 'function'
    ? await expenseRepository.getExpenseTitlesForBalances(roomId)
    : [];

  const paidMap = {};
  let totalRoomExpense = 0;
  paidRows.forEach(r => {
    const amt = Number(r.totalPaid);
    const realExpense = r.nonSettlementPaid !== undefined ? Number(r.nonSettlementPaid) : amt;
    paidMap[r.payer_id] = amt;
    totalRoomExpense += realExpense;
  });

  const owedMap = {};
  const settlementReceivedMap = {};
  owedRows.forEach(r => {
    const rawOwed = Number(r.totalOwed || 0);
    owedMap[r.user_id] = r.expenseOwed !== undefined ? Number(r.expenseOwed) : rawOwed;
    settlementReceivedMap[r.user_id] = r.settlementReceived !== undefined ? Number(r.settlementReceived) : 0;
  });

  const memberBalances = members.map(m => {
    const grossPaid = paidMap[m.userId] || 0;
    const receivedBack = settlementReceivedMap[m.userId] || 0;
    const paid = grossPaid - receivedBack;
    const owed = owedMap[m.userId] || 0;
    return {
      userId: m.userId,
      fullName: m.fullName,
      totalPaid: paid,
      totalOwed: owed,
      netBalance: paid - owed,
      bankBin: m.bankBin || null,
      bankAccount: m.bankAccount || null,
      bankAccountName: m.bankAccountName || null,
      qrImageUrl: m.qrImageUrl || null
    };
  });

  // Thuật toán Min-Cash-Flow rút gọn giao dịch tối đa (N - 1) & sinh URL VietQR động
  const simplifiedTransactions = simplifyDebtsWithVietQR(memberBalances, roomName, expenseItems);
  const settlementTransactions = simplifiedTransactions.map((t) => ({
    fromUserId: t.fromUser.userId,
    fromName: t.fromUser.fullName,
    toUserId: t.toUser.userId,
    toName: t.toUser.fullName,
    amount: t.amount,
    vietQrUrl: t.vietQrUrl,
    customQrUrl: t.customQrUrl || null,
    bankBin: t.toUser.bankBin || null,
    bankAccount: t.toUser.bankAccount || null,
    bankAccountName: t.toUser.bankAccountName || null
  }));

  const responsePayload = {
    totalRoomExpense,
    memberBalances: memberBalances.map(({ bankBin, bankAccount, bankAccountName, qrImageUrl, ...rest }) => rest),
    settlementTransactions,
    simplifiedTransactions
  };

  // Bước 3: Ghi ngược lại vào Redis (TTL = 300 giây = 5 phút)
  await setCache(cacheKey, responsePayload, 300);

  return {
    source: 'POSTGRES_DB',
    ...responsePayload
  };
}

/**
 * 5. Xóa khoản chi tiêu & Invalidate Redis Cache
 */
async function deleteExpense(currentUserId, roomId, expenseId) {
  if (!roomId || !expenseId) {
    throw new AppError('Thiếu thông tin phòng hoặc hóa đơn', 400, 'INVALID_INPUT');
  }

  const memberCheck = await roomRepository.findMember(roomId, currentUserId);
  if (!memberCheck) {
    throw new AppError('Bạn không có quyền thao tác trên phòng này', 403, 'FORBIDDEN');
  }

  const existing = await expenseRepository.findById(expenseId, roomId);
  const deleted = await expenseRepository.deleteById(expenseId, roomId);
  if (!deleted) {
    throw new AppError('Không tìm thấy khoản chi tiêu', 404, 'NOT_FOUND');
  }

  // Xóa các yêu cầu đối soát chưa xác nhận (PENDING/REJECTED) đã lỗi thời sau khi xóa hóa đơn
  if (typeof expenseRepository.clearUnconfirmedSettlementsByRoom === 'function') {
    await expenseRepository.clearUnconfirmedSettlementsByRoom(roomId);
  }

  // Xóa cache công nợ phòng sau khi xóa hóa đơn
  await deleteCache(getBalanceCacheKey(roomId));
  metrics.recordCacheInvalidation();

  const members = await roomRepository.findMembersByRoomId(roomId);
  const actor = members.find(m => m.userId === currentUserId);
  emitDomainEvent(EVENTS.EXPENSE_DELETED, {
    roomId,
    expenseId: deleted.id,
    actorId: currentUserId,
    actorName: actor?.fullName,
    title: existing?.title,
    recipientIds: members.filter(m => m.userId !== currentUserId).map(m => m.userId),
  });

  return { deletedId: deleted.id };
}

/**
 * 6. Danh sách yêu cầu xác nhận thanh toán công nợ của phòng
 */
async function getSettlements(currentUserId, roomId) {
  const memberCheck = await roomRepository.findMember(roomId, currentUserId);
  if (!memberCheck) {
    throw new AppError('Bạn không thuộc phòng trọ này', 403, 'FORBIDDEN');
  }

  const rows = await expenseRepository.findSettlementsByRoomId(roomId);
  return rows.map(r => ({
    ...r,
    amount: Number(r.amount)
  }));
}

/**
 * 7. Người nợ báo đã chuyển khoản (chờ người nhận xác nhận)
 */
async function requestSettlement(currentUserId, roomId, { toUserId, amount, note }) {
  const targetId = parseInt(toUserId, 10);
  const numAmount = Math.round(Number(amount));
  if (!roomId || !targetId || Number.isNaN(targetId) || !numAmount || numAmount <= 0) {
    throw new AppError('Thông tin người nhận hoặc số tiền thanh toán không hợp lệ', 400, 'INVALID_INPUT');
  }

  if (targetId === currentUserId) {
    throw new AppError('Không thể tự gửi xác nhận thanh toán cho chính mình', 400, 'INVALID_INPUT');
  }

  const members = await roomRepository.findMembersByRoomId(roomId);
  const fromMember = members.find(m => m.userId === currentUserId);
  const toMember = members.find(m => m.userId === targetId);
  if (!fromMember) {
    throw new AppError('Bạn không thuộc phòng trọ này', 403, 'FORBIDDEN');
  }
  if (!toMember) {
    throw new AppError('Người nhận tiền không thuộc phòng trọ này', 404, 'MEMBER_NOT_FOUND');
  }

  const pending = await expenseRepository.findPendingSettlementBetween(roomId, currentUserId, targetId);
  if (pending) {
    throw new AppError('Bạn đã gửi yêu cầu xác nhận thanh toán tới thành viên này, đang chờ họ xác nhận.', 400, 'SETTLEMENT_ALREADY_PENDING');
  }

  const created = await expenseRepository.createSettlementRequest({
    roomId,
    fromUserId: currentUserId,
    toUserId: targetId,
    amount: numAmount,
    note: note ? String(note).trim() : null
  });

  emitDomainEvent(EVENTS.SETTLEMENT_REQUESTED, {
    roomId,
    settlementId: created.id,
    fromUserId: currentUserId,
    fromUserName: fromMember.fullName,
    toUserId: targetId,
    toUserName: toMember.fullName,
    amount: numAmount,
    note: created.note
  });

  return {
    ...created,
    amount: Number(created.amount),
    fromName: fromMember.fullName,
    toName: toMember.fullName
  };
}

/**
 * 8. Người nhận tiền xác nhận đã nhận (CONFIRM) hoặc báo chưa nhận yêu cầu thanh toán lại (REJECT)
 */
async function respondSettlement(currentUserId, roomId, settlementId, { action, note }) {
  const normalizedAction = String(action || '').toUpperCase();
  if (!['CONFIRM', 'REJECT'].includes(normalizedAction)) {
    throw new AppError('Hành động không hợp lệ. Chỉ chấp nhận CONFIRM hoặc REJECT', 400, 'INVALID_ACTION');
  }

  const settlement = await expenseRepository.findSettlementById(settlementId, roomId);
  if (!settlement) {
    throw new AppError('Không tìm thấy yêu cầu xác nhận thanh toán', 404, 'NOT_FOUND');
  }

  if (settlement.toUserId !== currentUserId) {
    throw new AppError('Chỉ người nhận tiền mới có quyền xác nhận hoặc từ chối giao dịch này', 403, 'FORBIDDEN');
  }

  if (settlement.status !== 'PENDING') {
    throw new AppError('Yêu cầu xác nhận thanh toán này đã được xử lý trước đó', 400, 'ALREADY_HANDLED');
  }

  const numAmount = Number(settlement.amount);

  if (normalizedAction === 'CONFIRM') {
    const confirmed = await expenseRepository.confirmSettlementWithExpense({
      settlementId,
      roomId,
      title: `Quyết toán công nợ: ${settlement.fromName} → ${settlement.toName}`,
      fromUserId: settlement.fromUserId,
      toUserId: settlement.toUserId,
      amount: numAmount
    });

    if (!confirmed) {
      throw new AppError('Yêu cầu thanh toán đã được xử lý bởi thao tác khác', 409, 'ALREADY_HANDLED');
    }

    await deleteCache(getBalanceCacheKey(roomId));
    metrics.recordCacheInvalidation();

    emitDomainEvent(EVENTS.SETTLEMENT_CONFIRMED, {
      roomId,
      settlementId,
      fromUserId: settlement.fromUserId,
      toUserId: currentUserId,
      toUserName: settlement.toName,
      amount: numAmount
    });

    return {
      message: `Đã xác nhận nhận được ${numAmount.toLocaleString('vi-VN')}đ từ ${settlement.fromName}. Công nợ đã được quyết toán!`,
      data: { ...confirmed, amount: numAmount }
    };
  }

  const rejected = await expenseRepository.rejectSettlement(settlementId, roomId, note ? String(note).trim() : null);
  emitDomainEvent(EVENTS.SETTLEMENT_REJECTED, {
    roomId,
    settlementId,
    fromUserId: settlement.fromUserId,
    toUserId: currentUserId,
    toUserName: settlement.toName,
    amount: numAmount,
    note: note ? String(note).trim() : null
  });

  return {
    message: `Đã báo chưa nhận được tiền và gửi thông báo yêu cầu ${settlement.fromName} thanh toán lại.`,
    data: { ...rejected, amount: numAmount }
  };
}

module.exports = {
  createExpense,
  updateExpense,
  deleteExpense,
  getExpenses,
  getBalances,
  getSettlements,
  requestSettlement,
  respondSettlement
};
