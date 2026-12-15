// Admin Settings → ATS reports: how long what visitors leave on the public ATS
// page is kept. Stored in minutes; shown in whichever unit fits. Client-safe.

export interface AtsConfig {
  /** Nobody signed up: from the upload. */
  holdMinutes: number;
  /** Signed up, email not confirmed yet: from the sign-up. */
  confirmMinutes: number;
}

export const ATS_CONFIG_DEFAULTS: AtsConfig = { holdMinutes: 180, confirmMinutes: 10_080 };

/** Allowed ranges, in minutes (the database checks them too). */
export const ATS_CONFIG_RANGES: Record<keyof AtsConfig, readonly [number, number]> = {
  holdMinutes: [5, 10_080],
  confirmMinutes: [60, 43_200],
};

export const TIME_UNITS = { minutes: 1, hours: 60, days: 1440 } as const;
export type TimeUnit = keyof typeof TIME_UNITS;

/** 180 → 3 hours: the biggest unit that divides evenly. */
export function splitMinutes(m: number): { value: number; unit: TimeUnit } {
  const unit: TimeUnit = m % 1440 === 0 ? "days" : m % 60 === 0 ? "hours" : "minutes";
  return { value: m / TIME_UNITS[unit], unit };
}

/** "3 hours", "1 day". */
export function durationText(m: number): string {
  const { value, unit } = splitMinutes(m);
  return `${value.toLocaleString("en-IN")} ${value === 1 ? unit.slice(0, -1) : unit}`;
}
