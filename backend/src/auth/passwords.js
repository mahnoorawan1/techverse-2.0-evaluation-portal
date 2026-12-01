import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';

// A random process-local hash makes unknown-login attempts perform an Argon2id
// verification too, reducing username-existence timing differences.
const dummyHashPromise = argon2.hash(randomBytes(32).toString('hex'), {
  type: argon2.argon2id,
});

export async function verifyPassword(passwordHash, password) {
  try {
    const hashToCheck = passwordHash || await dummyHashPromise;
    const matched = await argon2.verify(hashToCheck, password);
    return Boolean(passwordHash) && matched;
  } catch {
    return false;
  }
}
