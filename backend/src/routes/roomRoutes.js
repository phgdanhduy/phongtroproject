const express = require('express');
const {
  createRoom,
  getMyRoom,
  updateRoom,
  addMember,
  removeMember,
  deleteRoom,
  leaveRoom,
  getRoomInvitations
} = require('../controllers/roomController');
const {
  createExpense,
  updateExpense,
  deleteExpense,
  getExpenses,
  getBalances,
  getSettlements,
  requestSettlement,
  respondSettlement
} = require('../controllers/expenseController');
const { authenticate } = require('../middlewares/authMiddleware');

const router = express.Router();

// Tất cả các route phòng và chi tiêu đều yêu cầu đăng nhập
router.use(authenticate);

// Room routes
router.post('/', createRoom);
router.get('/my-room', getMyRoom);
router.get('/my', getMyRoom);
router.put('/:roomId', updateRoom);
router.get('/:roomId/invitations', getRoomInvitations);
router.post('/:roomId/members', addMember);
router.delete('/:roomId/members/:userId', removeMember);
router.delete('/:roomId', deleteRoom);
router.post('/:roomId/leave', leaveRoom);

// Expense & Settlement routes
router.post('/:roomId/expenses', createExpense);
router.put('/:roomId/expenses/:expenseId', updateExpense);
router.delete('/:roomId/expenses/:expenseId', deleteExpense);
router.get('/:roomId/expenses', getExpenses);
router.get('/:roomId/balances', getBalances);
router.get('/:roomId/settlements', getSettlements);
router.post('/:roomId/settlements', requestSettlement);
router.put('/:roomId/settlements/:settlementId', respondSettlement);

module.exports = router;
