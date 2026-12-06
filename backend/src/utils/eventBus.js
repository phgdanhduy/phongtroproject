/**
 * Observer Pattern: Internal Domain Event Bus
 * Tách rời (decouple) các Service nghiệp vụ (Matching, Room, Expense) khỏi Notification Service.
 * Khi cần nâng cấp lên WebSocket / Redis Pub-Sub (Realtime), chỉ cần đăng ký thêm Observer mới vào bus này.
 */

const { EventEmitter } = require('events');

const EVENTS = {
  MATCH_INVITE_SENT: 'match.invite_sent',
  MATCH_REQUEST_RESPONDED: 'match.request_responded',
  ROOM_INVITE_SENT: 'room.invite_sent',
  ROOM_MEMBER_LEFT: 'room.member_left',
  ROOM_MEMBER_REMOVED: 'room.member_removed',
  EXPENSE_CREATED: 'expense.created',
  EXPENSE_UPDATED: 'expense.updated',
  EXPENSE_DELETED: 'expense.deleted',
  SETTLEMENT_REQUESTED: 'settlement.requested',
  SETTLEMENT_CONFIRMED: 'settlement.confirmed',
  SETTLEMENT_REJECTED: 'settlement.rejected',
};

const eventBus = new EventEmitter();
eventBus.setMaxListeners(20);

function emitDomainEvent(eventName, payload) {
  try {
    eventBus.emit(eventName, payload);
  } catch (err) {
    console.error(`[EventBus Error] (${eventName}):`, err.message);
  }
}

module.exports = {
  EVENTS,
  eventBus,
  emitDomainEvent,
};
