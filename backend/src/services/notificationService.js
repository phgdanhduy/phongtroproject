const notificationRepository = require('../repositories/notificationRepository');
const { eventBus, EVENTS } = require('../utils/eventBus');
const { AppError } = require('../utils/errors');

let observersRegistered = false;

function formatMoney(amount) {
  return `${Math.round(Number(amount) || 0).toLocaleString('vi-VN')}đ`;
}

async function safeNotify(items) {
  try {
    await notificationRepository.createMany(items);
  } catch (err) {
    console.error('[NotificationObserver Error]:', err.message);
  }
}

/**
 * Observer Pattern: Đăng ký lắng nghe các sự kiện từ Matching, Room, Expense Services
 */
function registerNotificationObservers() {
  if (observersRegistered) return;
  observersRegistered = true;

  eventBus.on(EVENTS.MATCH_INVITE_SENT, ({ senderName, receiverId, message }) => {
    void safeNotify([{
      userId: receiverId,
      type: 'MATCH_INVITE',
      title: 'Lời mời ghép phòng mới',
      message: `${senderName || 'Một sinh viên VNU'} đã gửi lời mời ghép phòng cho bạn${message ? `: "${message}"` : '.'}`,
      link: '/roommates',
    }]);
  });

  eventBus.on(EVENTS.MATCH_REQUEST_RESPONDED, ({ responderName, senderId, action }) => {
    const accepted = action === 'ACCEPT';
    void safeNotify([{
      userId: senderId,
      type: accepted ? 'MATCH_ACCEPTED' : 'MATCH_REJECTED',
      title: accepted ? 'Lời mời ghép phòng được chấp nhận' : 'Lời mời ghép phòng bị từ chối',
      message: accepted
        ? `${responderName || 'Sinh viên'} đã chấp nhận kết nối ghép phòng với bạn. Thông tin liên hệ và phòng chung đã sẵn sàng.`
        : `${responderName || 'Sinh viên'} đã từ chối lời mời ghép phòng của bạn.`,
      link: accepted ? '/room' : '/roommates',
    }]);
  });

  eventBus.on(EVENTS.ROOM_INVITE_SENT, ({ inviterName, receiverId, roomName }) => {
    void safeNotify([{
      userId: receiverId,
      type: 'ROOM_INVITE',
      title: 'Lời mời tham gia phòng trọ',
      message: `${inviterName || 'Trưởng phòng'} mời bạn tham gia vào phòng "${roomName}".`,
      link: '/roommates',
    }]);
  });

  eventBus.on(EVENTS.ROOM_MEMBER_LEFT, ({ leaverName, roomName, recipientIds }) => {
    const items = (recipientIds || []).map((userId) => ({
      userId,
      type: 'ROOM_MEMBER_LEFT',
      title: 'Thành viên rời phòng',
      message: `${leaverName || 'Một thành viên'} đã rời khỏi phòng "${roomName}".`,
      link: '/room',
    }));
    void safeNotify(items);
  });

  eventBus.on(EVENTS.ROOM_MEMBER_REMOVED, ({ adminName, removedUserId, roomName }) => {
    void safeNotify([{
      userId: removedUserId,
      type: 'ROOM_MEMBER_REMOVED',
      title: 'Bạn đã bị xóa khỏi phòng',
      message: `Trưởng phòng ${adminName || ''} đã xóa bạn khỏi phòng "${roomName}".`.trim(),
      link: '/room',
    }]);
  });

  eventBus.on(EVENTS.EXPENSE_CREATED, ({ actorName, title, amount, splitType, recipientIds }) => {
    const items = (recipientIds || []).map((userId) => ({
      userId,
      type: 'EXPENSE_CREATED',
      title: 'Có khoản chi tiêu mới',
      message: `${actorName || 'Thành viên'} vừa thêm khoản "${title}" (${formatMoney(amount)} · ${splitType || 'EQUAL'}).`,
      link: '/expenses',
    }));
    void safeNotify(items);
  });

  eventBus.on(EVENTS.EXPENSE_UPDATED, ({ actorName, title, amount, recipientIds }) => {
    const items = (recipientIds || []).map((userId) => ({
      userId,
      type: 'EXPENSE_UPDATED',
      title: 'Hóa đơn phòng vừa được cập nhật',
      message: `${actorName || 'Thành viên'} vừa chỉnh sửa khoản "${title}" (${formatMoney(amount)}).`,
      link: '/expenses',
    }));
    void safeNotify(items);
  });

  eventBus.on(EVENTS.EXPENSE_DELETED, ({ actorName, title, recipientIds }) => {
    const items = (recipientIds || []).map((userId) => ({
      userId,
      type: 'EXPENSE_DELETED',
      title: 'Hóa đơn phòng đã bị xóa',
      message: `${actorName || 'Thành viên'} vừa xóa khoản chi tiêu "${title || 'hóa đơn'}".`,
      link: '/expenses',
    }));
    void safeNotify(items);
  });

  eventBus.on(EVENTS.SETTLEMENT_REQUESTED, ({ fromUserName, toUserId, amount, note }) => {
    void safeNotify([{
      userId: toUserId,
      type: 'SETTLEMENT_REQUESTED',
      title: 'Yêu cầu xác nhận đã nhận tiền',
      message: `${fromUserName || 'Thành viên'} báo đã thanh toán ${formatMoney(amount)}${note ? ` (${note})` : ''}. Vui lòng vào mục Chi phí để xác nhận đã nhận tiền hay chưa.`,
      link: '/expenses',
    }]);
  });

  eventBus.on(EVENTS.SETTLEMENT_CONFIRMED, ({ toUserName, fromUserId, amount }) => {
    void safeNotify([{
      userId: fromUserId,
      type: 'SETTLEMENT_CONFIRMED',
      title: 'Đã xác nhận nhận tiền',
      message: `${toUserName || 'Người nhận'} đã xác nhận nhận được ${formatMoney(amount)}. Công nợ đã được quyết toán.`,
      link: '/expenses',
    }]);
  });

  eventBus.on(EVENTS.SETTLEMENT_REJECTED, ({ toUserName, fromUserId, amount, note }) => {
    void safeNotify([{
      userId: fromUserId,
      type: 'SETTLEMENT_REJECTED',
      title: 'Chưa nhận được tiền — Yêu cầu thanh toán lại',
      message: `${toUserName || 'Người nhận'} báo CHƯA nhận được khoản ${formatMoney(amount)}${note ? ` (${note})` : ''}. Vui lòng kiểm tra giao dịch và thanh toán lại.`,
      link: '/expenses',
    }]);
  });
}

async function getMyNotifications(userId, limit = 30) {
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 30, 1), 100);
  const [items, unreadCount] = await Promise.all([
    notificationRepository.findByUserId(userId, safeLimit),
    notificationRepository.countUnread(userId),
  ]);
  return { unreadCount, items };
}

async function markAsRead(userId, notificationId) {
  const id = parseInt(notificationId, 10);
  if (!id || Number.isNaN(id)) {
    throw new AppError('ID thông báo không hợp lệ', 400, 'INVALID_INPUT');
  }
  const updated = await notificationRepository.markAsRead(id, userId);
  if (!updated) {
    throw new AppError('Không tìm thấy thông báo', 404, 'NOT_FOUND');
  }
  return updated;
}

async function markAllAsRead(userId) {
  const updatedCount = await notificationRepository.markAllAsRead(userId);
  return { updatedCount };
}

module.exports = {
  registerNotificationObservers,
  getMyNotifications,
  markAsRead,
  markAllAsRead,
};
