export const RATE_LIMIT_INCR_SCRIPT = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[1]))
end
local ttl = redis.call('PTTL', KEYS[1])
return { current, ttl }
`;

export const ACQUIRE_COOLDOWN_SCRIPT = `
if redis.call('SET', KEYS[1], '1', 'NX', 'PX', tonumber(ARGV[1])) then
  return 0
end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 1 then
  return 1
end
return ttl
`;

export const RELEASE_LOCK_SCRIPT = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

export interface ParsedRedisConnection {
  host: string;
  port: number;
  username?: string;
  password?: string;
  db?: number;
  tls?: Record<string, never>;
}

/** Parses a redis:// or rediss:// URL into host/port/auth options shared by ioredis and BullMQ. */
export function parseRedisConnection(redisUrl: string): ParsedRedisConnection | null {
  const trimmed = redisUrl.trim();
  if (!trimmed) return null;
  const parsed = URL.parse(trimmed);
  if (!parsed || (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:')) {
    return null;
  }

  const dbPath = parsed.pathname.replace(/^\//, '').trim();
  const parsedDb = dbPath ? Number.parseInt(dbPath, 10) : Number.NaN;

  return {
    host: parsed.hostname || '127.0.0.1',
    port: parsed.port ? Number.parseInt(parsed.port, 10) : 6379,
    username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    db: Number.isInteger(parsedDb) && parsedDb >= 0 ? parsedDb : undefined,
    tls: parsed.protocol === 'rediss:' ? {} : undefined,
  };
}
