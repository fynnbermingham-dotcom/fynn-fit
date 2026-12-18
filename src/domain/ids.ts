/** Random ids for records. */
export function newId(prefix = ''): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
  return prefix ? `${prefix}_${random}` : random;
}

/** Short ids for steps and blocks inside one workout. */
export function stepId(): string {
  return Math.random().toString(36).slice(2, 9);
}
