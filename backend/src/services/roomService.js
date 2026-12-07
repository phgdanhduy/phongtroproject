const roomRepository = require('../repositories/roomRepository');
const userRepository = require('../repositories/userRepository');
const roommateRequestRepository = require('../repositories/roommateRequestRepository');
const expenseRepository = require('../repositories/expenseRepository');
const { deleteCache } = require('../config/redis');
const metrics = require('../utils/metrics');
const { emitDomainEvent, EVENTS } = require('../utils/eventBus');
const { AppError } = require('../utils/errors');

async function createRoom(userId, { name, campus = 'HOA_LAC', addressOrBlock }, userInfo) {
  if (!name || !name.trim()) {
    throw new AppError('Vui lòng nhập tên phòng trọ / KTX', 400, 'MISSING_NAME');
  }

  const existingMember = await roomRepository.findMemberAnyRoom(userId);
  if (existingMember) {
    throw new AppError(
      'Bạn đã thuộc một phòng trọ khác. Vui lòng rời phòng cũ trước khi tạo mới.',
      400,
      'USER_ALREADY_IN_ROOM'
    );
  }

  const newRoom = await roomRepository.create({
    name: name.trim(),
    campus,
    addressOrBlock: addressOrBlock ? addressOrBlock.trim() : null,
    createdBy: userId
  });

  await roomRepository.addMember(newRoom.id, userId, 'ADMIN');

  return {
    ...newRoom,
    members: [
      {
        userId,
        fullName: userInfo?.fullName,
        studentId: userInfo?.studentId,
        role: 'ADMIN'
      }
    ]
  };
}

async function getMyRoom(userId) {
  const room = await roomRepository.findByUserId(userId);
  if (!room) {
    throw new AppError('Bạn chưa tham gia phòng trọ nào', 404, 'ROOM_NOT_FOUND');
  }

  const members = await roomRepository.findMembersByRoomId(room.id);

  return {
    ...room,
    members
  };
}

async function addMember(currentUserId, roomId, studentEmail) {
  if (!studentEmail || !studentEmail.trim()) {
    throw new AppError('Vui lòng cung cấp email sinh viên cần thêm vào phòng', 400, 'MISSING_EMAIL');
  }

  const requesterRole = await roomRepository.findMember(roomId, currentUserId);
  if (!requesterRole) {
    throw new AppError('Bạn không thuộc phòng trọ này', 403, 'FORBIDDEN');
  }

  if (requesterRole.role !== 'ADMIN') {
    throw new AppError('Chỉ trưởng phòng (ADMIN) mới có quyền thêm thành viên', 403, 'FORBIDDEN_NOT_ADMIN');
  }

  const userToAdd = await userRepository.findByEmail(studentEmail.trim().toLowerCase());
  if (!userToAdd) {
    throw new AppError('Không tìm thấy người dùng với email này trong hệ thống', 404, 'USER_NOT_FOUND');
  }

  const userInRoom = await roomRepository.findMemberAnyRoom(userToAdd.id);
  if (userInRoom) {
    if (userInRoom.roomId === roomId) {
      throw new AppError('Sinh viên này đã là thành viên trong phòng rồi', 400, 'USER_ALREADY_MEMBER');
    }
    throw new AppError('Sinh viên này hiện đã thuộc một phòng trọ khác', 400, 'USER_ALREADY_IN_ROOM');
  }

  const pendingCheck = await roommateRequestRepository.findPendingRoomInvite(userToAdd.id, roomId);
  if (pendingCheck) {
    throw new AppError(
      'Đã gửi lời mời tham gia phòng tới sinh viên này trước đó, đang chờ bạn ấy phản hồi',
      400,
      'INVITATION_ALREADY_PENDING'
    );
  }

  const roomInfo = await roomRepository.findById(roomId);
  const roomName = roomInfo?.name || 'phòng trọ';

  await roommateRequestRepository.create({
    senderId: currentUserId,
    receiverId: userToAdd.id,
    roomId,
    message: `Trưởng phòng mời bạn tham gia vào ${roomName}`,
    status: 'PENDING'
  });

  const inviter = await userRepository.findById(currentUserId);
  emitDomainEvent(EVENTS.ROOM_INVITE_SENT, {
    inviterId: currentUserId,
    inviterName: inviter?.fullName,
    receiverId: userToAdd.id,
    roomId,
    roomName,
  });

  return {
    message: `Đã gửi lời mời tham gia phòng tới ${userToAdd.fullName} (${userToAdd.email}) thành công! Lời mời đã được chuyển tới mục "Lời mời đã nhận" của bạn ấy.`,
    data: {
      userId: userToAdd.id,
      fullName: userToAdd.fullName,
      studentId: userToAdd.studentId,
      status: 'PENDING'
    }
  };
}

async function updateRoom(currentUserId, roomId, { name, campus, addressOrBlock }) {
  const requesterRole = await roomRepository.findMember(roomId, currentUserId);
  if (!requesterRole || requesterRole.role !== 'ADMIN') {
    throw new AppError('Chỉ trưởng phòng (ADMIN) mới có quyền chỉnh sửa thông số phòng', 403, 'FORBIDDEN_NOT_ADMIN');
  }

  const updated = await roomRepository.updateRoom(roomId, {
    name: name ? name.trim() : null,
    campus: campus || null,
    addressOrBlock: addressOrBlock ? addressOrBlock.trim() : null
  });

  return updated;
}

async function deleteRoom(currentUserId, roomId) {
  const requesterRole = await roomRepository.findMember(roomId, currentUserId);
  if (!requesterRole) {
    throw new AppError('Bạn không thuộc phòng trọ này', 403, 'FORBIDDEN');
  }

  if (requesterRole.role !== 'ADMIN') {
    throw new AppError('Chỉ trưởng phòng (ADMIN) mới có quyền giải tán/xóa phòng', 403, 'FORBIDDEN_NOT_ADMIN');
  }

  if (typeof roommateRequestRepository.disconnectRoom === 'function') {
    await roommateRequestRepository.disconnectRoom(roomId);
  }
  await roomRepository.deleteRoom(roomId);
  return { message: 'Đã giải tán phòng trọ thành công' };
}

async function assertUserCanExitRoom(roomId, userId, actionLabel) {
  const pendingSettlements = typeof expenseRepository.findPendingSettlementsForUser === 'function'
    ? await expenseRepository.findPendingSettlementsForUser(roomId, userId)
    : [];
  if (pendingSettlements && pendingSettlements.length > 0) {
    const amt = Number(pendingSettlements[0].amount || 0).toLocaleString('vi-VN');
    throw new AppError(
      `Không thể ${actionLabel} khi đang có yêu cầu thanh toán chờ xác nhận (${amt}đ). Vui lòng hoàn tất xác nhận thanh toán trước.`,
      409,
      'PENDING_SETTLEMENT'
    );
  }

  const [paidRows, owedRows] = await Promise.all([
    expenseRepository.getTotalsPaidByRoomId(roomId),
    expenseRepository.getTotalsOwedByRoomId(roomId)
  ]);
  const paid = Number(paidRows.find(r => Number(r.payer_id) === userId)?.totalPaid || 0);
  const owed = Number(owedRows.find(r => Number(r.user_id) === userId)?.totalOwed || 0);
  const netBalance = Math.round(paid - owed);

  if (Math.abs(netBalance) > 1) {
    throw new AppError(
      `Không thể ${actionLabel} khi đang còn công nợ chưa quyết toán (${netBalance.toLocaleString('vi-VN')}đ). Vui lòng thanh toán và chờ xác nhận trước.`,
      409,
      'UNSETTLED_BALANCE'
    );
  }
}

async function leaveRoom(currentUserId, roomId) {
  const memberCheck = await roomRepository.findMember(roomId, currentUserId);
  if (!memberCheck) {
    throw new AppError('Bạn không thuộc phòng trọ này', 403, 'FORBIDDEN');
  }

  const allMembers = await roomRepository.findMembersByRoomId(roomId);
  if (allMembers.length <= 1) {
    if (typeof roommateRequestRepository.disconnectRoom === 'function') {
      await roommateRequestRepository.disconnectRoom(roomId);
    }
    await roomRepository.deleteRoom(roomId);
    return { message: 'Bạn là thành viên duy nhất, phòng đã được giải tán thành công' };
  }

  await assertUserCanExitRoom(roomId, currentUserId, 'rời phòng');

  if (memberCheck.role === 'ADMIN') {
    const nextAdmin = allMembers.find(m => m.userId !== currentUserId);
    if (nextAdmin) {
      await roomRepository.updateMemberRole(roomId, nextAdmin.userId, 'ADMIN');
    }
  }

  await roomRepository.removeMember(roomId, currentUserId);
  if (typeof expenseRepository.clearUnconfirmedSettlementsForUser === 'function') {
    await expenseRepository.clearUnconfirmedSettlementsForUser(roomId, currentUserId);
  }
  if (typeof roommateRequestRepository.disconnectRoomMember === 'function') {
    await roommateRequestRepository.disconnectRoomMember(roomId, currentUserId);
  }
  await deleteCache(`room:${roomId}:balances`);
  metrics.recordCacheInvalidation();

  const leaver = allMembers.find(m => m.userId === currentUserId);
  const roomInfo = await roomRepository.findById(roomId);
  emitDomainEvent(EVENTS.ROOM_MEMBER_LEFT, {
    leaverId: currentUserId,
    leaverName: leaver?.fullName,
    roomId,
    roomName: roomInfo?.name || `Phòng ${roomId}`,
    recipientIds: allMembers.filter(m => m.userId !== currentUserId).map(m => m.userId),
  });

  return { message: 'Đã rời khỏi phòng thành công' };
}

async function removeMember(currentUserId, roomId, targetUserId) {
  if (!roomId || !targetUserId || Number.isNaN(targetUserId)) {
    throw new AppError('Thiếu thông tin phòng hoặc thành viên cần xóa', 400, 'INVALID_INPUT');
  }

  const requesterRole = await roomRepository.findMember(roomId, currentUserId);
  if (!requesterRole) {
    throw new AppError('Bạn không thuộc phòng trọ này', 403, 'FORBIDDEN');
  }

  if (requesterRole.role !== 'ADMIN') {
    throw new AppError('Chỉ trưởng phòng (ADMIN) mới có quyền xóa thành viên khỏi phòng', 403, 'FORBIDDEN_NOT_ADMIN');
  }

  if (targetUserId === currentUserId) {
    throw new AppError('Bạn không thể tự xóa chính mình. Hãy dùng chức năng Rời phòng hoặc Giải tán phòng.', 400, 'CANNOT_REMOVE_SELF');
  }

  const targetMember = await roomRepository.findMember(roomId, targetUserId);
  if (!targetMember) {
    throw new AppError('Thành viên này không thuộc phòng trọ', 404, 'MEMBER_NOT_FOUND');
  }

  // Bảo toàn dữ liệu công nợ: chặn xóa nếu đang chờ xác nhận thanh toán hoặc còn số dư != 0đ
  await assertUserCanExitRoom(roomId, targetUserId, 'xóa thành viên');

  await roomRepository.removeMember(roomId, targetUserId);
  if (typeof expenseRepository.clearUnconfirmedSettlementsForUser === 'function') {
    await expenseRepository.clearUnconfirmedSettlementsForUser(roomId, targetUserId);
  }
  if (typeof roommateRequestRepository.disconnectRoomMember === 'function') {
    await roommateRequestRepository.disconnectRoomMember(roomId, targetUserId);
  }
  await deleteCache(`room:${roomId}:balances`);
  metrics.recordCacheInvalidation();

  const [adminUser, roomInfo] = await Promise.all([
    userRepository.findById(currentUserId),
    roomRepository.findById(roomId),
  ]);
  emitDomainEvent(EVENTS.ROOM_MEMBER_REMOVED, {
    adminId: currentUserId,
    adminName: adminUser?.fullName,
    removedUserId: targetUserId,
    roomId,
    roomName: roomInfo?.name || `Phòng ${roomId}`,
  });

  return {
    message: 'Đã xóa thành viên khỏi phòng thành công',
    data: { roomId, removedUserId: targetUserId }
  };
}

async function getRoomInvitations(roomId) {
  return await roommateRequestRepository.findRoomPendingInvitations(roomId);
}

module.exports = {
  createRoom,
  getMyRoom,
  addMember,
  updateRoom,
  deleteRoom,
  leaveRoom,
  removeMember,
  getRoomInvitations
};
