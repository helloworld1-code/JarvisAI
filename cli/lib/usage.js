// How much of your two limits is used: 5 hours and a week (the server's /api/usage)
const percent = ({ used, cap }) => (cap ? Math.min(100, Math.round((used / cap) * 100)) : 0);
const time = (date) => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const day = (date) => date.toLocaleDateString([], { weekday: 'long' });

/** For the line under the message box */
export function usageShort(usage) {
  return usage.week ? `${percent(usage)}% of 5h, ${percent(usage.week)}% of week used` : `${percent(usage)}% of 5h used`;
}

/** For /usage: a sentence for each limit */
export function usageLines(usage) {
  const { week, resetsAt } = usage;
  const lines = [`You’ve used ${percent(usage)}% of your 5-hour Jarvis limit.${resetsAt ? ` It resets at ${time(new Date(resetsAt))}.` : ''}`];
  if (week) {
    const reset = week.resetsAt ? new Date(week.resetsAt) : null;
    lines.push(`You’ve used ${percent(week)}% of your weekly Jarvis limit.${reset ? ` It resets ${day(reset)} at ${time(reset)}.` : ''}`);
  }
  return lines;
}
