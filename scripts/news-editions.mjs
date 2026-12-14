export const isHealthySource = (source) => source.status === 'ok' && !source.warning;

export function sourceHealthKey(runs = []) {
  return runs.map(({ id, status, warning, error }) => [id, status, warning || '', error || '']);
}

export function coverageStatus(runs) {
  return runs.every(isHealthySource) ? 'complete' : 'partial';
}

export function mergeEditions(existing, edition, limit) {
  const editions = new Map((existing.editions || []).map(item => [item.id, item]));
  if (existing.latest) editions.set(existing.latest.id, existing.latest);
  editions.set(edition.id, edition);
  return [...editions.values()].sort((a, b) => b.id.localeCompare(a.id)).slice(0, limit);
}

export function assignEmergencyTime(item, previous, now, currentEasternDate, archiveOnly) {
  const { detected_at: detectedAt, ...rest } = item;
  if (!item.emergency_push && item.priority !== 'critical') return item;
  const publicationAge = now.getTime() - Date.parse(item.published_at || '');
  const recentPublication = item.published_at
    ? publicationAge >= 0 && publicationAge <= 24 * 3600000
    : item.published_date_et === currentEasternDate;
  const verifiedActive = item.status === 'active_alert' ||
    (item.active_until && item.active_until.slice(0, 10) >= currentEasternDate);
  if (archiveOnly || (!verifiedActive && !recentPublication)) {
    return { ...rest, emergency_push: false, priority: item.priority === 'critical' ? 'high' : item.priority };
  }
  return { ...item, detected_at: previous?.detected_at || detectedAt || now.toISOString() };
}
