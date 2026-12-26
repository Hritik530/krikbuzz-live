import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatRelativeTimestamp(iso: string | null): string {
  if (!iso) return "Unavailable";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Unavailable";
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 10) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function formatPublishedDateTime(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatMatchStart(iso: string | null): string {
  if (!iso) return "Schedule pending";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Schedule pending";
  return date.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatMatchStatusLabel(status: string): string {
  switch (status) {
    case "INNINGS_BREAK":
      return "INNINGS BREAK";
    case "LIVE":
      return "LIVE";
    case "UPCOMING":
      return "UPCOMING";
    case "COMPLETED":
      return "COMPLETED";
    case "DELAYED":
      return "DELAYED";
    case "ABANDONED":
      return "ABANDONED";
    default:
      return status.replace(/_/g, " ");
  }
}
