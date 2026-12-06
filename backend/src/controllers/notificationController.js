const notificationService = require('../services/notificationService');

async function getMyNotifications(req, res, next) {
  try {
    const data = await notificationService.getMyNotifications(req.user.id, req.query.limit);
    return res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    next(err);
  }
}

async function markAsRead(req, res, next) {
  try {
    const data = await notificationService.markAsRead(req.user.id, req.params.id);
    return res.status(200).json({
      success: true,
      message: 'Đã đánh dấu thông báo đã đọc',
      data,
    });
  } catch (err) {
    next(err);
  }
}

async function markAllAsRead(req, res, next) {
  try {
    const data = await notificationService.markAllAsRead(req.user.id);
    return res.status(200).json({
      success: true,
      message: 'Đã đánh dấu tất cả thông báo đã đọc',
      data,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getMyNotifications,
  markAsRead,
  markAllAsRead,
};
