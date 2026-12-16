// Per-instance throttle for sign-in, registration and account administration requests.
const attempts = new Map<string, { count: number; resetAt: number }>();
export function allowAuthAttempt(key: string, now = Date.now()) {
  for (const [id, bucket] of attempts)
    if (bucket.resetAt <= now) attempts.delete(id);
  if (attempts.size >= 2000 && !attempts.has(key)) return false;
  const bucket = attempts.get(key) || { count: 0, resetAt: now + 600000 };
  bucket.count++;
  attempts.set(key, bucket);
  return bucket.count <= 20;
}
