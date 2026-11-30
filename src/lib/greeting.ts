import { useSyncExternalStore } from 'react';

export type DayPart = 'morning' | 'afternoon' | 'evening' | 'night';

/** Morning 5–12, afternoon 12–18, evening 18–22, night 22–5, by the device's own clock */
export function dayPart(hour: number): DayPart {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  if (hour >= 18 && hour < 22) return 'evening';
  return 'night';
}

// checked once a minute, so the greeting changes on its own when the time of day does
const subscribeMinute = (onChange: () => void) => {
  const timer = setInterval(onChange, 60_000);
  return () => clearInterval(timer);
};
const currentDayPart = () => dayPart(new Date().getHours());
// a web page is first drawn on the server, whose clock isn't yours; it greets without a time until it reaches you
const serverDayPart = () => null;

/** The current time of day on this device (null while a web page is still being drawn on the server) */
export function useDayPart(): DayPart | null {
  return useSyncExternalStore(subscribeMinute, currentDayPart, serverDayPart);
}

/** "Good morning, Dwen. What do we have today?" (without a name: "Good morning. What do we have today?") */
export function greeting(part: DayPart | null, firstName: string) {
  const name = firstName ? `, ${firstName}` : '';
  if (!part) return firstName ? `Hi${name}. What do we have today?` : 'What do we have today?';
  return `Good ${part}${name}. What do we have today?`;
}
