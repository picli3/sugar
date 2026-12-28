import { matchTotp } from './totp.js'
import { matchesRecoveryCode } from './recovery.js'

export function attemptWindow(state, now) {
  const expired = now.getTime() - state.failures_since.getTime() >= 15 * 60 * 1000
  return { failures: expired ? 0 : state.failures, since: expired ? now : state.failures_since }
}

// Only call with locked, current account state. The caller persists consumption
// in its transaction, before returning any authenticated session or recovery codes.
export function matchFactor(secretBox, userId, state, code, recovery, now) {
  let step = null, recoveredHash = null
  if (recovery) {
    // Independent of seed encryption, so key loss cannot disable recovery codes.
    for (const candidate of state.recovery_hashes) if (matchesRecoveryCode(userId, code, candidate)) recoveredHash = candidate
  } else step = matchTotp(secretBox.decrypt(userId, state.secret_box), code, { now: now.getTime(), after: Number(state.last_step) })
  if (step === null && recoveredHash === null) return null
  return { lastStep: step ?? state.last_step, recoveryHashes: state.recovery_hashes.filter(value => value !== recoveredHash) }
}

// Second factor for other sensitive account changes. The caller holds the account lock
// and must COMMIT a returned denial, which carries the failure counter.
export async function consumeFactor(tx, secretBox, userId, { code, recovery = false }) {
  const state = (await tx('SELECT * FROM mfa_credentials WHERE user_id=$1 FOR UPDATE', [userId])).rows[0]
  if (!state?.enabled) return { enabled: false }
  if (!code) return { status: 400, message: 'mfaInvalid' }
  const now = (await tx('SELECT clock_timestamp() AS now')).rows[0].now, attempts = attemptWindow(state, now)
  if (attempts.failures >= 5) return { status: 429, message: 'mfaRateLimited' }
  const matched = matchFactor(secretBox, userId, state, code, recovery, now)
  if (!matched) return recordFailure(tx, userId, attempts, now)
  await tx('UPDATE mfa_credentials SET last_step=$2,recovery_hashes=$3,failures=0,failures_since=$4 WHERE user_id=$1',
    [userId, matched.lastStep, matched.recoveryHashes, now])
  return { enabled: true }
}

export async function recordFailure(tx, userId, attempts, now) {
  const failures = attempts.failures + 1
  await tx('UPDATE mfa_credentials SET failures=$2,failures_since=$3 WHERE user_id=$1', [userId, failures, attempts.failures === 0 ? now : attempts.since])
  // Return, never throw here: the transaction must COMMIT its failure counter.
  return { status: failures >= 5 ? 429 : 401, message: failures >= 5 ? 'mfaRateLimited' : 'mfaInvalid' }
}
