/**
 * Lightweight In-Process Observability Metrics Collector
 * Theo dõi: HTTP traffic, tỷ lệ Redis Cache Hit/Miss, Rate Limit 429, Optimistic Lock 409, tài nguyên tiến trình
 */

const state = {
  startedAt: new Date().toISOString(),
  totalRequests: 0,
  totalLatencyMs: 0,
  statusCounts: {
    '2xx': 0,
    '3xx': 0,
    '4xx': 0,
    '5xx': 0,
  },
  cache: {
    hits: 0,
    misses: 0,
    invalidations: 0,
  },
  security: {
    rateLimitBlocked: 0,
    rateLimitRedisHits: 0,
    rateLimitMemoryFallbacks: 0,
  },
  integrity: {
    optimisticLockConflicts: 0,
  },
};

function recordRequest(statusCode, durationMs) {
  state.totalRequests += 1;
  state.totalLatencyMs += durationMs;
  if (statusCode >= 500) state.statusCounts['5xx'] += 1;
  else if (statusCode >= 400) state.statusCounts['4xx'] += 1;
  else if (statusCode >= 300) state.statusCounts['3xx'] += 1;
  else state.statusCounts['2xx'] += 1;
}

function recordCacheHit() {
  state.cache.hits += 1;
}

function recordCacheMiss() {
  state.cache.misses += 1;
}

function recordCacheInvalidation() {
  state.cache.invalidations += 1;
}

function recordRateLimitBlocked() {
  state.security.rateLimitBlocked += 1;
}

function recordRateLimitStore(store) {
  if (store === 'redis') state.security.rateLimitRedisHits += 1;
  else state.security.rateLimitMemoryFallbacks += 1;
}

function recordOptimisticLockConflict() {
  state.integrity.optimisticLockConflicts += 1;
}

function getSnapshot({ redisConnected = false } = {}) {
  const cacheTotal = state.cache.hits + state.cache.misses;
  const hitRatePercent = cacheTotal > 0 ? Number(((state.cache.hits / cacheTotal) * 100).toFixed(2)) : 0;
  const avgLatencyMs = state.totalRequests > 0
    ? Number((state.totalLatencyMs / state.totalRequests).toFixed(2))
    : 0;
  const mem = process.memoryUsage();

  return {
    startedAt: state.startedAt,
    uptimeSeconds: Math.round(process.uptime()),
    redisConnected,
    http: {
      totalRequests: state.totalRequests,
      avgLatencyMs,
      statusCounts: { ...state.statusCounts },
    },
    cache: {
      ...state.cache,
      hitRatePercent,
    },
    security: {
      ...state.security,
    },
    integrity: {
      ...state.integrity,
    },
    process: {
      memoryRssMB: Number((mem.rss / (1024 * 1024)).toFixed(2)),
      heapUsedMB: Number((mem.heapUsed / (1024 * 1024)).toFixed(2)),
    },
  };
}

function resetMetrics() {
  state.totalRequests = 0;
  state.totalLatencyMs = 0;
  state.statusCounts = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
  state.cache = { hits: 0, misses: 0, invalidations: 0 };
  state.security = { rateLimitBlocked: 0, rateLimitRedisHits: 0, rateLimitMemoryFallbacks: 0 };
  state.integrity = { optimisticLockConflicts: 0 };
}

module.exports = {
  recordRequest,
  recordCacheHit,
  recordCacheMiss,
  recordCacheInvalidation,
  recordRateLimitBlocked,
  recordRateLimitStore,
  recordOptimisticLockConflict,
  getSnapshot,
  resetMetrics,
};
