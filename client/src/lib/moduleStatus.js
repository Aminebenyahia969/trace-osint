const LABELS = {
  pending: 'Queued',
  loading: 'Running',
  running: 'Running',
  success: 'Complete',
  error: 'Failed',
  cancelled: 'Cancelled',
  skipped: 'Skipped',
};

export function moduleStatusLabel(status) {
  return LABELS[status] || LABELS.pending;
}
