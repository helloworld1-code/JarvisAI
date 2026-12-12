/** "3:45 PM" in your own time format */
export function formatResetTime(date: Date) {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** "2h 14m" / "38m" until the window resets */
export function formatTimeLeft(date: Date, now = Date.now()) {
  const minutes = Math.max(1, Math.ceil((date.getTime() - now) / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

/** "Sunday 7:00 AM" in your own time format, for the weekly reset */
export function formatResetDay(date: Date) {
  return `${date.toLocaleDateString([], { weekday: 'long' })} ${formatResetTime(date)}`;
}
