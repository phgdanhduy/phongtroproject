/**
 * Pipes and Filters Pattern: Distributed Rate Limiting Middleware
 * Hỗ trợ bộ đếm phân tán trên Redis (INCR + EXPIRE) để scale ngang nhiều instance,
 * tự động fallback về Map trong RAM nếu Redis không khả dụng.
 * Thuộc tính chất lượng: Security & Availability (chống brute-force & DoS spam)
 * Môn: Kiến trúc phần mềm - Giảng viên: Võ Đình Hiếu
 */

const { incrementRateLimit } = require('../config/redis');
const metrics = require('../utils/metrics');

function createRateLimiter({
  scope = 'global',
  windowMs = 60 * 1000,
  max = 30,
  message = 'Quá nhiều yêu cầu. Vui lòng thử lại sau ít phút.',
  errorCode = 'TOO_MANY_REQUESTS',
} = {}) {
  const store = new Map();
  const windowSeconds = Math.max(1, Math.ceil(windowMs / 1000));

  // Dọn dẹp bộ nhớ fallback định kỳ sau mỗi 5 phút
  setInterval(() => {
    const now = Date.now();
    for (const [key, record] of store.entries()) {
      if (now > record.resetTime) {
        store.delete(key);
      }
    }
  }, 5 * 60 * 1000).unref();

  return async function rateLimiterMiddleware(req, res, next) {
    try {
      // Nhận diện client qua user ID (nếu đã xác thực) hoặc địa chỉ IP
      const ip = req.ip || req.socket?.remoteAddress || '127.0.0.1';
      const clientKey = req.user?.id ? `user_${req.user.id}` : `ip_${ip}`;
      const redisKey = `ratelimit:${scope}:${clientKey}`;

      let count;
      let resetSeconds;
      let backendStore = 'memory';

      // Ưu tiên bộ đếm phân tán trên Redis (hỗ trợ multi-instance)
      const redisResult = await incrementRateLimit(redisKey, windowSeconds);
      if (redisResult) {
        count = redisResult.count;
        resetSeconds = redisResult.ttlSeconds;
        backendStore = 'redis';
      } else {
        // Fallback an toàn về bộ nhớ cục bộ khi Redis tắt hoặc lỗi kết nối
        const now = Date.now();
        let record = store.get(clientKey);

        if (!record || now > record.resetTime) {
          record = {
            count: 1,
            resetTime: now + windowMs,
          };
          store.set(clientKey, record);
        } else {
          record.count += 1;
        }

        count = record.count;
        resetSeconds = Math.max(1, Math.ceil((record.resetTime - now) / 1000));
      }

      metrics.recordRateLimitStore(backendStore);

      const remaining = Math.max(0, max - count);

      // Chuẩn hóa header RateLimit theo IETF draft
      res.setHeader('RateLimit-Limit', max);
      res.setHeader('RateLimit-Remaining', remaining);
      res.setHeader('RateLimit-Reset', resetSeconds);
      res.setHeader('X-RateLimit-Store', backendStore);

      if (count > max) {
        metrics.recordRateLimitBlocked();
        res.setHeader('Retry-After', resetSeconds);
        return res.status(429).json({
          success: false,
          message,
          error: errorCode,
        });
      }

      return next();
    } catch (err) {
      return next(err);
    }
  };
}

// 1. Giới hạn đăng nhập: tối đa 10 lần / 1 phút (chống tấn công dò mật khẩu brute-force)
const authRateLimiter = createRateLimiter({
  scope: 'auth',
  windowMs: 60 * 1000,
  max: 10,
  message: 'Bạn đã thử đăng nhập quá nhiều lần. Vui lòng chờ 1 phút trước khi thử lại.',
  errorCode: 'AUTH_RATE_LIMIT_EXCEEDED',
});

// 2. Giới hạn ghép phòng & tìm kiếm: tối đa 40 yêu cầu / 1 phút (chống spam lời mời và quét dữ liệu)
const matchingRateLimiter = createRateLimiter({
  scope: 'matching',
  windowMs: 60 * 1000,
  max: 40,
  message: 'Hệ thống đang tiếp nhận quá nhiều yêu cầu ghép phòng từ bạn. Vui lòng thử lại sau ít phút.',
  errorCode: 'MATCHING_RATE_LIMIT_EXCEEDED',
});

module.exports = {
  createRateLimiter,
  authRateLimiter,
  matchingRateLimiter,
};
