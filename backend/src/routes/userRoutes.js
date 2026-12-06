const express = require('express');
const { getMe, updateProfile, updatePaymentQr } = require('../controllers/userController');
const { authenticate } = require('../middlewares/authMiddleware');

const router = express.Router();

router.get('/me', authenticate, getMe);
router.put('/profile', authenticate, updateProfile);
router.put('/payment-qr', authenticate, updatePaymentQr);

module.exports = router;
