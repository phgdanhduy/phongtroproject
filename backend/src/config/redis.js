let redisClient = null;
let isConnected = false;

try {
  const { createClient } = require('redis');
  redisClient = createClient({
    url: process.env.REDIS_URL || 'redis://redis:6379'
  });
  redisClient.on('error', (err) => {
    console.error('[Redis Client Error]:', err.message);
  });
} catch (e) {
  // Redis optional dependency when running without redis npm package
}

async function connectRedis() {
  if (!redisClient) return;
  if (!isConnected) {
    try {
      await redisClient.connect();
      isConnected = true;
      console.log('✅ Redis connected successfully');
    } catch (err) {
      console.warn('[Redis] Connection skipped/failed, proceeding without cache:', err.message);
    }
  }
}

async function getCache(key) {
  try {
    if (!isConnected || !redisClient) return null;
    const raw = await redisClient.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.error('[Redis GET Error]:', err.message);
    return null;
  }
}

async function setCache(key, value, ttlSeconds = 300) {
  try {
    if (!isConnected || !redisClient) return;
    await redisClient.setEx(key, ttlSeconds, JSON.stringify(value));
  } catch (err) {
    console.error('[Redis SET Error]:', err.message);
  }
}

async function deleteCache(key) {
  try {
    if (!isConnected || !redisClient) return;
    await redisClient.del(key);
  } catch (err) {
    console.error('[Redis DEL Error]:', err.message);
  }
}

async function clearBalanceCaches() {
  try {
    if (!isConnected || !redisClient) return;
    const keys = await redisClient.keys('room:*:balances');
    if (keys && keys.length > 0) {
      await redisClient.del(keys);
      console.log(`🧹 Đã xóa ${keys.length} cache công nợ cũ khi khởi động server.`);
    }
  } catch (err) {
    console.error('[Redis CLEAR Error]:', err.message);
  }
}

function isRedisConnected() {
  return Boolean(isConnected && redisClient);
}

/**
 * Bộ đếm phân tán cho Rate Limiter (INCR + EXPIRE trên Redis)
 * Trả về null nếu Redis không khả dụng để middleware tự fallback về Map RAM
 */
async function incrementRateLimit(key, windowSeconds) {
  try {
    if (!isConnected || !redisClient) return null;
    const count = await redisClient.incr(key);
    let ttlSeconds = windowSeconds;
    if (count === 1) {
      await redisClient.expire(key, windowSeconds);
    } else {
      const ttl = await redisClient.ttl(key);
      if (ttl > 0) ttlSeconds = ttl;
      else if (ttl === -1) await redisClient.expire(key, windowSeconds);
    }
    return { count, ttlSeconds };
  } catch (err) {
    console.error('[Redis RateLimit Error]:', err.message);
    return null;
  }
}

module.exports = {
  redisClient,
  connectRedis,
  isRedisConnected,
  getCache,
  setCache,
  deleteCache,
  clearBalanceCaches,
  incrementRateLimit
};
