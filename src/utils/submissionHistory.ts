const CLEARED_REJECTED_PREFIX = 'diadikasia_cleared_rejected_subs_v1:';

function getStorageKey(userKey: string): string {
  const normalized = (userKey || 'anon').trim().toLowerCase();
  return `${CLEARED_REJECTED_PREFIX}${normalized}`;
}

export function getClearedRejectedSubmissionIds(userKey: string): number[] {
  if (typeof window === 'undefined' || !userKey) return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(userKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((n) => Number(n))
      .filter((n) => Number.isFinite(n) && n > 0);
  } catch {
    return [];
  }
}

export function saveClearedRejectedSubmissionIds(
  userKey: string,
  ids: Iterable<number>,
): void {
  if (typeof window === 'undefined' || !userKey) return;
  try {
    const unique = Array.from(
      new Set(
        Array.from(ids)
          .map((n) => Number(n))
          .filter((n) => Number.isFinite(n) && n > 0),
      ),
    );
    window.localStorage.setItem(getStorageKey(userKey), JSON.stringify(unique));
  } catch {
    // Ignore storage write errors
  }
}
