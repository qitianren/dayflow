// Deltas are valid only for a continuous revision history under one access policy.
export function cursor(snapshot) {
  if (!snapshot || snapshot.access.mode) return null
  const { epoch, policy, seq } = snapshot
  return { epoch, policy, seq }
}

// Keep the existing reference for stale replies. A missing base requires a full read.
export function reconcile(previous, next) {
  if (
    previous &&
    previous.epoch === next.epoch &&
    (next.policy < previous.policy || (next.policy === previous.policy && next.seq < previous.seq))
  )
    return previous
  if (!next.changes) return next
  const base = cursor(previous)
  if (
    !base ||
    next.access.mode ||
    next.epoch !== base.epoch ||
    next.policy !== base.policy ||
    next.from > base.seq
  )
    return null
  const { changes, from, ...meta } = next
  if (base.seq === next.seq) return { ...meta, records: previous.records }
  const changed = new Set(changes.map((item) => item.id))
  return { ...meta, records: [...changes, ...previous.records.filter((item) => !changed.has(item.id))] }
}
