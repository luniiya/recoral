export function formatDuration(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}
// Date.toLocale*String(locale, options) builds a brand new Intl.DateTimeFormat
// on every call, which is slow (it was one of the top self-time entries while
// building the timeline/scrubber for ~1000 recordings at startup). Formatting
// through one cached formatter per options set gives identical output.
const formatters = new Map<string, Intl.DateTimeFormat>();
export function formatDate(date: Date, options: Intl.DateTimeFormatOptions) {
  const key = JSON.stringify(options);
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(undefined, options);
    formatters.set(key, formatter);
  }
  return formatter.format(date);
}
export function formatTimestamp(iso: string, now = new Date()) {
  const date = new Date(iso);
  const includeYear = date.getFullYear() !== now.getFullYear();
  return formatDate(date, {
    month: "short",
    day: "numeric",
    year: includeYear ? "numeric" : undefined,
    hour: "numeric",
    minute: "2-digit",
  });
}
// Same "blank title shows the date instead" convention used on the card and
// detail panel, kept here too so the browser tab / window title matches.
export function recordingDisplayTitle(recording: {
  title: string;
  createdAt: string;
}) {
  return recording.title || formatTimestamp(recording.createdAt);
}
// "July" for the current year, "2025 July" otherwise, same convention used
// throughout the app wherever a year needs to be disambiguated.
export function monthLabel(date: Date, now = new Date()) {
  const monthName = formatDate(date, { month: "long" });
  return date.getFullYear() === now.getFullYear()
    ? monthName
    : `${date.getFullYear()} ${monthName}`;
}
export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}
