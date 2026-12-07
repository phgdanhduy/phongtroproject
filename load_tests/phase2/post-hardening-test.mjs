import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const { SplitStrategyFactory } = require('../../backend/src/strategies/splitStrategy');
const roommateRequestRepo = require('../../backend/src/repositories/roommateRequestRepository');
const profileRepo = require('../../backend/src/repositories/profileRepository');
const userRepo = require('../../backend/src/repositories/userRepository');
const roomRepo = require('../../backend/src/repositories/roomRepository');
const roommateService = require('../../backend/src/services/roommateService');
const roomService = require('../../backend/src/services/roomService');
const expenseService = require('../../backend/src/services/expenseService');
const expenseRepo = require('../../backend/src/repositories/expenseRepository');
const notificationRepo = require('../../backend/src/repositories/notificationRepository');
const notificationService = require('../../backend/src/services/notificationService');
const { emitDomainEvent, EVENTS } = require('../../backend/src/utils/eventBus');
const { createRateLimiter } = require('../../backend/src/middlewares/rateLimiter');
const metrics = require('../../backend/src/utils/metrics');
const app = require('../../backend/src/app');

const results = [];

async function runTest(id, description, fn) {
  const start = performance.now();
  try {
    const details = await fn();
    const durationMs = Number((performance.now() - start).toFixed(2));
    results.push({ id, description, status: 'PASS', durationMs, details });
    console.log(`PASS [${id}] (${durationMs} ms) - ${description}`);
  } catch (err) {
    const durationMs = Number((performance.now() - start).toFixed(2));
    results.push({ id, description, status: 'FAIL', durationMs, error: err.message });
    console.error(`FAIL [${id}] - ${description}:`, err.message);
    throw err;
  }
}

function createMockRes() {
  const headers = {};
  let statusCode = 200;
  let body = null;
  return {
    headers,
    get statusCode() { return statusCode; },
    get body() { return body; },
    setHeader(k, v) { headers[k] = v; },
    status(code) { statusCode = code; return this; },
    json(payload) { body = payload; return this; },
  };
}

async function main() {
  metrics.resetMetrics();
  notificationRepo.createMany = async (items) => items.map((it, idx) => ({ id: idx + 1, isRead: false, ...it }));

  await runTest('HARDEN01-BUG01-RESEND', 'Allow resending invitation after REJECTED and block bidirectional PENDING/ACCEPTED', async () => {
    userRepo.findById = async (id) => ({ id, fullName: `User ${id}` });
    roomRepo.findMemberAnyRoom = async () => null;
    roommateRequestRepo.create = async (data) => ({ id: 101, ...data });

    roommateRequestRepo.findActiveRelationshipBetween = async () => null;
    const resent = await roommateService.createRequest(1, { receiverId: 2, message: 'Gửi lại lời mời' });
    assert.equal(resent.data.status, 'PENDING');

    roommateRequestRepo.findActiveRelationshipBetween = async () => ({ id: 10, senderId: 1, receiverId: 2, status: 'PENDING' });
    await assert.rejects(() => roommateService.createRequest(1, { receiverId: 2 }), (e) => e.errorCode === 'REQUEST_ALREADY_PENDING');

    roommateRequestRepo.findActiveRelationshipBetween = async () => ({ id: 11, senderId: 2, receiverId: 1, status: 'PENDING' });
    await assert.rejects(() => roommateService.createRequest(1, { receiverId: 2 }), (e) => e.errorCode === 'REQUEST_ALREADY_PENDING');

    roommateRequestRepo.findActiveRelationshipBetween = async () => ({ id: 12, senderId: 2, receiverId: 1, status: 'ACCEPTED' });
    await assert.rejects(() => roommateService.createRequest(1, { receiverId: 2 }), (e) => e.errorCode === 'ALREADY_MATCHED');

    return { resendAfterRejected: 'ALLOWED', bidirectionalPending: 'BLOCKED', alreadyMatched: 'BLOCKED' };
  });

  await runTest('HARDEN02-PRIVACY-NULL', 'Mutual Privacy Gate returns null instead of fake hardcoded phone/zalo', async () => {
    profileRepo.findRoommates = async () => [
      { userId: 2, fullName: 'No Contact', campus: 'HOA_LAC', phone: null, zalo: null },
      { userId: 3, fullName: 'Masked Contact', campus: 'HOA_LAC', phone: '0912345678', zalo: '0912345678' },
    ];
    profileRepo.findByUserId = async () => ({ userId: 1, campus: 'HOA_LAC' });
    roommateRequestRepo.findAllRelationshipsForUser = async () => new Map([[2, 'ACCEPTED'], [3, 'NONE']]);

    const list = await roommateService.getRoommates({ currentUserId: 1 });
    const u2 = list.find((c) => c.userId === 2);
    const u3 = list.find((c) => c.userId === 3);

    assert.equal(u2.contact.isUnlocked, true);
    assert.equal(u2.contact.phone, null);
    assert.equal(u2.contact.zalo, null);
    assert.equal(u3.contact.isUnlocked, false);
    assert.ok(u3.contact.phone.startsWith('0912***'));
    assert.equal(u3.contact.zalo, null);

    return { unlockedMissingPhone: u2.contact.phone, lockedMaskedPhone: u3.contact.phone };
  });

  await runTest('HARDEN03-METERED-VALIDATE', 'Server-side METERED validation rejects tampered totalAmount', async () => {
    const metered = SplitStrategyFactory.getStrategy('METERED');
    const members = [{ userId: 1 }, { userId: 2 }];
    const valid = metered.calculate(450000, members, {
      meterDetails: { oldReading: 120, newReading: 220, unitPrice: 4500 },
    });
    assert.equal(valid[0].splitAmount + valid[1].splitAmount, 450000);

    let rejectedMessage = null;
    try {
      metered.calculate(500000, members, {
        meterDetails: { oldReading: 120, newReading: 220, unitPrice: 4500 },
      });
    } catch (e) {
      rejectedMessage = e.message;
    }
    assert.ok(rejectedMessage && rejectedMessage.includes('không khớp'));

    return { validTotal: 450000, tamperedTotal: 500000, rejectedMessage };
  });

  await runTest('HARDEN04-RATELIMIT-MEMORY-FALLBACK', 'Rate Limiter falls back to memory Map when Redis is offline and blocks > max with HTTP 429', async () => {
    const limiter = createRateLimiter({ scope: 'test_mem', windowMs: 60000, max: 3 });
    let passed = 0;
    let blocked = 0;
    let lastStore = null;

    for (let i = 0; i < 5; i++) {
      const req = { ip: '10.0.0.1' };
      const res = createMockRes();
      let nextCalled = false;
      await limiter(req, res, () => { nextCalled = true; });
      lastStore = res.headers['X-RateLimit-Store'];
      if (nextCalled) passed += 1;
      else if (res.statusCode === 429) blocked += 1;
    }

    assert.equal(passed, 3);
    assert.equal(blocked, 2);
    assert.equal(lastStore, 'memory');

    return { store: lastStore, passed, blocked };
  });

  await runTest('HARDEN05-METRICS-OBSERVABILITY', 'GET /api/metrics returns live HTTP, Cache, RateLimit, and OptimisticLock counters', async () => {
    metrics.recordCacheMiss();
    metrics.recordCacheHit();
    metrics.recordCacheHit();
    metrics.recordCacheInvalidation();
    metrics.recordOptimisticLockConflict();

    const server = app.listen(0);
    const port = server.address().port;
    try {
      const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.json());
      assert.equal(healthRes.success, true);

      const metricsRes = await fetch(`http://127.0.0.1:${port}/api/metrics`).then((r) => r.json());
      assert.equal(metricsRes.success, true);
      assert.equal(metricsRes.data.cache.hits, 2);
      assert.equal(metricsRes.data.cache.misses, 1);
      assert.equal(metricsRes.data.cache.invalidations, 1);
      assert.equal(metricsRes.data.cache.hitRatePercent, 66.67);
      assert.equal(metricsRes.data.security.rateLimitBlocked, 2);
      assert.equal(metricsRes.data.integrity.optimisticLockConflicts, 1);
      assert.ok(metricsRes.data.http.totalRequests >= 1);

      return metricsRes.data;
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  await runTest('HARDEN06-LOCKFILE-REDIS', 'backend/package-lock.json includes redis dependency for reproducible npm ci', async () => {
    const lock = require('../../backend/package-lock.json');
    const redisPkg = lock.packages?.['node_modules/redis'];
    assert.ok(redisPkg && redisPkg.version);
    return { redisVersionInLockfile: redisPkg.version };
  });

  await runTest('HARDEN07-ADMIN-REMOVE-MEMBER', 'Admin can remove settled member, blocked for non-admin/self/unsettled debt (409)', async () => {
    let removedCalled = false;
    roomRepo.findMember = async (roomId, uid) => {
      if (uid === 1) return { id: 1, roomId, userId: 1, role: 'ADMIN' };
      if (uid === 2) return { id: 2, roomId, userId: 2, role: 'MEMBER' };
      if (uid === 3) return { id: 3, roomId, userId: 3, role: 'MEMBER' };
      return null;
    };
    roomRepo.removeMember = async () => { removedCalled = true; };
    roomRepo.findById = async (id) => ({ id, name: 'Phòng 301' });
    expenseRepo.findPendingSettlementsForUser = async () => [];
    expenseRepo.clearUnconfirmedSettlementsForUser = async () => {};
    expenseRepo.getTotalsPaidByRoomId = async () => [{ payer_id: 1, totalPaid: 600000 }];
    expenseRepo.getTotalsOwedByRoomId = async () => [{ user_id: 2, totalOwed: 300000 }];
    roommateRequestRepo.disconnectRoomMember = async () => {};

    // Non-admin cannot kick
    await assert.rejects(() => roomService.removeMember(2, 1, 3), (e) => e.errorCode === 'FORBIDDEN_NOT_ADMIN');

    // Admin cannot kick self
    await assert.rejects(() => roomService.removeMember(1, 1, 1), (e) => e.errorCode === 'CANNOT_REMOVE_SELF');

    // Unsettled debt (user 2 owes 300k) -> blocked with 409 UNSETTLED_BALANCE
    await assert.rejects(() => roomService.removeMember(1, 1, 2), (e) => e.errorCode === 'UNSETTLED_BALANCE' && e.statusCode === 409);

    // Settled member (user 3 has 0 paid / 0 owed) -> removed cleanly
    const res = await roomService.removeMember(1, 1, 3);
    assert.equal(removedCalled, true);
    assert.equal(res.data.removedUserId, 3);

    return { nonAdmin: 'BLOCKED_403', selfRemove: 'BLOCKED_400', unsettledDebt: 'BLOCKED_409', settledMember: 'REMOVED_200' };
  });

  await runTest('HARDEN08-OBSERVER-NOTIFICATIONS', 'Observer eventBus persists notifications for invites, room removal, and expenses', async () => {
    const saved = [];
    notificationRepo.createMany = async (items) => {
      saved.push(...items);
      return items.map((it, idx) => ({ id: idx + 1, isRead: false, ...it }));
    };

    notificationService.registerNotificationObservers();
    emitDomainEvent(EVENTS.MATCH_INVITE_SENT, { senderName: 'Nguyễn Văn A', receiverId: 3, message: 'Ở ghép nhé' });
    emitDomainEvent(EVENTS.ROOM_MEMBER_REMOVED, { adminName: 'Nguyễn Văn A', removedUserId: 3, roomName: 'Phòng 301' });
    emitDomainEvent(EVENTS.EXPENSE_CREATED, { actorName: 'Nguyễn Văn A', title: 'Tiền nước', amount: 120000, splitType: 'EQUAL', recipientIds: [2, 3] });

    await new Promise((r) => setTimeout(r, 20));
    assert.equal(saved.length, 4);
    assert.equal(saved[0].type, 'MATCH_INVITE');
    assert.equal(saved[1].type, 'ROOM_MEMBER_REMOVED');
    assert.equal(saved[2].type, 'EXPENSE_CREATED');
    assert.equal(saved[2].link, '/expenses');

    return { emittedEvents: 3, generatedNotifications: saved.length, types: saved.map((x) => x.type) };
  });

  await runTest('HARDEN09-SETTLEMENT-TWO-PHASE', 'Two-phase settlement confirmation notifies creditor, supports REJECT (repay) and CONFIRM (settle debt)', async () => {
    const eventsNotified = [];
    notificationRepo.createMany = async (items) => {
      eventsNotified.push(...items);
      return items.map((it, idx) => ({ id: idx + 1, isRead: false, ...it }));
    };

    roomRepo.findMembersByRoomId = async () => [
      { userId: 1, fullName: 'Nguyễn Văn A' },
      { userId: 2, fullName: 'Trần Văn B' },
    ];
    expenseRepo.findPendingSettlementBetween = async () => null;
    expenseRepo.createSettlementRequest = async (d) => ({ id: 50, status: 'PENDING', ...d });
    expenseRepo.findSettlementById = async () => ({
      id: 50, roomId: 1, fromUserId: 2, toUserId: 1, fromName: 'Trần Văn B', toName: 'Nguyễn Văn A', amount: 300000, status: 'PENDING',
    });
    expenseRepo.rejectSettlement = async (id, roomId, note) => ({ id, roomId, fromUserId: 2, toUserId: 1, amount: 300000, status: 'REJECTED', note });
    expenseRepo.confirmSettlementWithExpense = async ({ settlementId, roomId, fromUserId, toUserId, amount }) => ({
      id: settlementId, roomId, fromUserId, toUserId, amount, status: 'CONFIRMED', expenseId: 999,
    });

    // 1. Debtor (user 2) reports transfer -> notifies creditor (user 1)
    const reqRes = await expenseService.requestSettlement(2, 1, { toUserId: 1, amount: 300000, note: 'Đã CK' });
    assert.equal(reqRes.status, 'PENDING');

    // 2. Debtor cannot self-confirm (403)
    await assert.rejects(() => expenseService.respondSettlement(2, 1, 50, { action: 'CONFIRM' }), (e) => e.statusCode === 403);

    // 3. Creditor rejects (not received) -> notifies debtor to repay
    const rejRes = await expenseService.respondSettlement(1, 1, 50, { action: 'REJECT', note: 'Chưa thấy tiền vào' });
    assert.equal(rejRes.data.status, 'REJECTED');

    // 4. Creditor confirms -> records SETTLEMENT expense & notifies debtor
    const confRes = await expenseService.respondSettlement(1, 1, 50, { action: 'CONFIRM' });
    assert.equal(confRes.data.status, 'CONFIRMED');
    assert.equal(confRes.data.expenseId, 999);

    await new Promise((r) => setTimeout(r, 20));
    const types = eventsNotified.map((x) => x.type);
    assert.deepEqual(types, ['SETTLEMENT_REQUESTED', 'SETTLEMENT_REJECTED', 'SETTLEMENT_CONFIRMED']);

    return { notificationsEmitted: types, selfConfirmBlocked: 403, confirmedExpenseId: 999 };
  });

  await runTest('HARDEN10-PAYMENT-QR-UPDATE', 'User can update VietQR bank info and custom QR image with XSS validation and debtSimplifier dual-QR output', async () => {
    const userRepo = require('../../backend/src/repositories/userRepository');
    const userService = require('../../backend/src/services/userService');
    const { simplifyDebtsWithVietQR } = require('../../backend/src/utils/debtSimplifier');

    // 1. Reject unsafe SVG data URL (XSS guard)
    await assert.rejects(
      () => userService.updatePaymentQr(1, { qrImageUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }),
      (e) => e.statusCode === 400 && e.errorCode === 'INVALID_QR_IMAGE'
    );

    // 2. Reject incomplete bank info (BIN without account)
    await assert.rejects(
      () => userService.updatePaymentQr(1, { bankBin: '970422', bankAccount: '' }),
      (e) => e.statusCode === 400 && e.errorCode === 'INVALID_BANK_INFO'
    );

    // 3. Valid update stores both bank info + custom PNG Data URL and invalidates room cache
    let savedPayment = null;
    userRepo.updatePaymentInfo = async (_uid, data) => {
      savedPayment = data;
      return data;
    };
    roomRepo.findMemberAnyRoom = async () => ({ roomId: 1 });

    const samplePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const updated = await userService.updatePaymentQr(1, {
      bankBin: '970422',
      bankAccount: '0391234567',
      bankAccountName: 'NGUYEN VAN A',
      qrImageUrl: samplePng,
    });
    assert.equal(updated.bankBin, '970422');
    assert.equal(updated.bankAccount, '0391234567');
    assert.equal(updated.qrImageUrl, samplePng);

    // 4. Debt simplifier returns both dynamic VietQR (bank-safe transfer note with active expense titles) and customQrUrl
    const txs = simplifyDebtsWithVietQR(
      [
        { userId: 1, fullName: 'Nguyễn Văn A', netBalance: 200000, ...savedPayment },
        { userId: 2, fullName: 'Trần Văn B', netBalance: -200000 },
      ],
      'Phong 301',
      [
        { title: 'Tiền điện', payerId: 1, debtorId: 2 },
        { title: 'Tiền nước', payerId: 1, debtorId: 2 },
      ]
    );
    assert.equal(txs.length, 1);
    assert.equal(txs[0].description, 'Tran Van B tra tien phong Tien dien va Tien nuoc');
    assert.ok(txs[0].vietQrUrl.includes('970422-0391234567'));
    assert.ok(txs[0].vietQrUrl.includes('accountName=NGUYEN%20VAN%20A'));
    assert.ok(txs[0].vietQrUrl.includes(encodeURIComponent('Tran Van B tra tien phong Tien dien va Tien nuoc')));
    assert.equal(txs[0].customQrUrl, samplePng);

    return { svgRejected: 400, incompleteBankRejected: 400, dualQrGenerated: true };
  });

  await runTest('HARDEN11-LEAVE-ROOM-DEBT-AND-REINVITE', 'leaveRoom blocks pending settlement / unsettled balance (409) and resets ACCEPTED relation on exit so user can be reinvited', async () => {
    let disconnected = null;
    let removedUser = null;
    let clearedUserSettlements = null;
    let clearedRoomSettlements = null;
    roomRepo.findMember = async (roomId, uid) => ({ id: uid, roomId, userId: uid, role: uid === 1 ? 'ADMIN' : 'MEMBER' });
    roomRepo.findMembersByRoomId = async () => [
      { userId: 1, fullName: 'Nguyễn Văn A', role: 'ADMIN' },
      { userId: 4, fullName: 'Phạm Văn D', role: 'MEMBER' },
    ];
    roomRepo.findById = async (id) => ({ id, name: 'Phòng 301' });
    roomRepo.removeMember = async (_roomId, uid) => { removedUser = uid; };
    expenseRepo.clearUnconfirmedSettlementsForUser = async (roomId, uid) => { clearedUserSettlements = { roomId, uid }; };
    expenseRepo.clearUnconfirmedSettlementsByRoom = async (roomId) => { clearedRoomSettlements = roomId; };
    roommateRequestRepo.disconnectRoomMember = async (roomId, uid) => { disconnected = { roomId, uid }; };

    // 1. Pending settlement -> blocked with 409 PENDING_SETTLEMENT
    expenseRepo.findPendingSettlementsForUser = async () => [{ id: 88, fromUserId: 4, toUserId: 1, amount: 250000 }];
    expenseRepo.getTotalsPaidByRoomId = async () => [];
    expenseRepo.getTotalsOwedByRoomId = async () => [];
    await assert.rejects(() => roomService.leaveRoom(4, 1), (e) => e.statusCode === 409 && e.errorCode === 'PENDING_SETTLEMENT');

    // 2. Unsettled balance (no pending settlement, still owes 250k) -> blocked with 409 UNSETTLED_BALANCE
    expenseRepo.findPendingSettlementsForUser = async () => [];
    expenseRepo.getTotalsPaidByRoomId = async () => [{ payer_id: 1, totalPaid: 500000 }];
    expenseRepo.getTotalsOwedByRoomId = async () => [{ user_id: 4, totalOwed: 250000 }];
    await assert.rejects(() => roomService.leaveRoom(4, 1), (e) => e.statusCode === 409 && e.errorCode === 'UNSETTLED_BALANCE');

    // 3. Settled balance & no pending settlement -> allowed, removes member, clears stale settlements and resets ACCEPTED status
    expenseRepo.getTotalsPaidByRoomId = async () => [{ payer_id: 1, totalPaid: 250000 }, { payer_id: 4, totalPaid: 250000 }];
    expenseRepo.getTotalsOwedByRoomId = async () => [{ user_id: 1, totalOwed: 250000 }, { user_id: 4, totalOwed: 250000 }];
    const res = await roomService.leaveRoom(4, 1);
    assert.ok(res.message.includes('rời khỏi phòng'));
    assert.equal(removedUser, 4);
    assert.deepEqual(disconnected, { roomId: 1, uid: 4 });
    assert.deepEqual(clearedUserSettlements, { roomId: 1, uid: 4 });

    // 4. Deleting an expense clears obsolete PENDING/REJECTED settlement requests in that room
    expenseRepo.findById = async () => ({ id: 77, title: 'Khoản test' });
    expenseRepo.deleteById = async () => ({ id: 77 });
    await expenseService.deleteExpense(1, 1, 77);
    assert.equal(clearedRoomSettlements, 1);

    return { pendingBlocked: 409, debtBlocked: 409, leftAndDisconnected: disconnected, clearedRoomSettlements };
  });

  await runTest('HARDEN12-PROFILE-DISTANCE-RADIUS', 'Profile stores distanceKm accurately and Matching filters candidates by radiusKm and exposes distanceKm', async () => {
    const userService = require('../../backend/src/services/userService');

    // 1. Invalid distanceKm rejected with 400
    await assert.rejects(
      () => userService.updateProfile(4, { faculty: 'Ngoại ngữ', campus: 'NOI_THANH', district: 'Cầu Giấy', distanceKm: -3 }),
      (e) => e.statusCode === 400 && e.errorCode === 'INVALID_DISTANCE_KM'
    );

    // 2. Valid NOI_THANH profile saves distanceKm and clears dormBuilding
    let upsertedPayload = null;
    profileRepo.upsert = async (_uid, data) => {
      upsertedPayload = data;
      return { updatedAt: new Date().toISOString() };
    };
    await userService.updateProfile(4, {
      faculty: 'Trường Ngoại ngữ',
      cohort: 'K67',
      campus: 'NOI_THANH',
      dormBuilding: 'A1',
      district: 'Cầu Giấy',
      distanceKm: 1.5,
      phone: '0934567894',
      zalo: '0934567894',
      budget: 2500000,
    });
    assert.equal(upsertedPayload.dormBuilding, null);
    assert.equal(upsertedPayload.district, 'Cầu Giấy');
    assert.equal(upsertedPayload.distanceKm, 1.5);

    // 3. Matching filters by radiusKm=2 (keeps 1.5km, excludes 3.0km & null) and returns distanceKm
    profileRepo.findByUserId = async () => ({
      user_id: 1, campus: 'NOI_THANH', budget: 2000000, sleep_schedule: 'NIGHT_OWL', cleanliness: 4, noise_level: 'QUIET',
    });
    roommateRequestRepo.findAllRelationshipsForUser = async () => new Map();
    profileRepo.findRoommates = async () => [
      { userId: 4, fullName: 'Phạm Văn D', campus: 'NOI_THANH', district: 'Cầu Giấy', distanceKm: '1.50', budget: 2500000, sleepSchedule: 'NIGHT_OWL', cleanliness: 4, noiseLevel: 'NORMAL' },
      { userId: 5, fullName: 'Hoàng Minh E', campus: 'NOI_THANH', district: 'Nam Từ Liêm', distanceKm: '3.00', budget: 2000000, sleepSchedule: 'EARLY', cleanliness: 4, noiseLevel: 'QUIET' },
      { userId: 6, fullName: 'Sinh viên chưa nhập km', campus: 'NOI_THANH', district: 'Đống Đa', distanceKm: null, locationDetail: 'Đống Đa', budget: 2000000, sleepSchedule: 'EARLY', cleanliness: 4, noiseLevel: 'QUIET' },
    ];

    const matched = await roommateService.getRoommates({ campus: 'NOI_THANH', radiusKm: '2', currentUserId: 1 });
    assert.equal(matched.length, 1);
    assert.equal(matched[0].userId, 4);
    assert.equal(matched[0].distanceKm, 1.5);

    return { invalidDistanceBlocked: 400, savedDistanceKm: 1.5, filteredRadius2KmCount: matched.length };
  });

  const summary = {
    executedAt: new Date().toISOString(),
    nodeVersion: process.version,
    totalTests: results.length,
    passed: results.filter((r) => r.status === 'PASS').length,
    failed: results.filter((r) => r.status === 'FAIL').length,
    tests: results,
  };

  const outPath = path.join(__dirname, 'results', 'post_hardening_results.json');
  fs.writeFileSync(outPath, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(`\nSaved verification results to ${outPath}`);
  console.log(`SUMMARY: ${summary.passed}/${summary.totalTests} PASS, ${summary.failed} FAIL`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
