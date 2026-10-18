/**
 * How a chat message time is shown: "9:21 PM" today, "Oct 16, 9:21 PM" on another day (Michael's time zone), with the
 * full date and time as the hover text. Never a raw ISO stamp. The page script (public/rick-chat-ux.js) uses the same rule.
 */
export const CHAT_TIME_ZONE = "America/New_York";

function parts(date, opts) {
  return new Intl.DateTimeFormat("en-US", { timeZone: CHAT_TIME_ZONE, ...opts }).format(date);
}

export function chatClock(iso, now = new Date()) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return { text: "", full: "" };
  const day = (x) => parts(x, { year: "numeric", month: "2-digit", day: "2-digit" });
  const time = parts(d, { hour: "numeric", minute: "2-digit" });
  const sameDay = day(d) === day(now);
  const text = sameDay ? time : `${parts(d, { month: "short", day: "numeric" })}, ${time}`;
  const full = parts(d, { dateStyle: "medium", timeStyle: "medium" });
  return { text, full };
}

/** "today", "yesterday" or "earlier" (Michael's time zone), for the group headings in the chats list. */
export function chatDayGroup(iso, now = new Date()) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "earlier";
  const key = (x) => parts(x, { year: "numeric", month: "2-digit", day: "2-digit" });
  if (key(d) === key(now)) return "today";
  if (key(d) === key(new Date(now.getTime() - 86_400_000))) return "yesterday";
  return "earlier";
}
