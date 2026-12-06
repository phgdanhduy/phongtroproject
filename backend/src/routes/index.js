const express = require('express');
const authRoutes = require('./authRoutes');
const userRoutes = require('./userRoutes');
const roommateRoutes = require('./roommateRoutes');
const roomRoutes = require('./roomRoutes');
const notificationRoutes = require('./notificationRoutes');
const metrics = require('../utils/metrics');
const { isRedisConnected } = require('../config/redis');

const router = express.Router();

router.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'VNU Living & Expense Hub API is healthy',
    timestamp: new Date().toISOString()
  });
});

router.get('/metrics', (req, res) => {
  res.status(200).json({
    success: true,
    data: metrics.getSnapshot({ redisConnected: isRedisConnected() })
  });
});

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/roommates', roommateRoutes);
router.use('/matching', roommateRoutes);
router.use('/rooms', roomRoutes);
router.use('/notifications', notificationRoutes);

module.exports = router;
