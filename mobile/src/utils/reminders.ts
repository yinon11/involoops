import { File, Paths } from "expo-file-system";
import * as Notifications from "expo-notifications";

const IDENTIFIER = "involoops.daily-scan";
const SETTINGS = "reminder.json";

export interface ReminderSettings {
  enabled: boolean;
  /** 24-hour clock, local time. */
  hour: number;
  minute: number;
}

export const DEFAULT_REMINDER: ReminderSettings = { enabled: false, hour: 20, minute: 0 };

function settingsFile(): File {
  return new File(Paths.document, SETTINGS);
}

export async function readReminder(): Promise<ReminderSettings> {
  try {
    const file = settingsFile();
    if (!file.exists) return DEFAULT_REMINDER;
    const parsed = JSON.parse(await file.text()) as Partial<ReminderSettings>;
    return {
      enabled: Boolean(parsed.enabled),
      hour: typeof parsed.hour === "number" ? parsed.hour : DEFAULT_REMINDER.hour,
      minute: typeof parsed.minute === "number" ? parsed.minute : DEFAULT_REMINDER.minute,
    };
  } catch {
    return DEFAULT_REMINDER;
  }
}

async function writeReminder(settings: ReminderSettings): Promise<void> {
  try {
    const file = settingsFile();
    if (!file.exists) file.create();
    file.write(JSON.stringify(settings));
  } catch {
    // Nothing writable (web): the toggle just will not be remembered.
  }
}

/**
 * Books the next nudge and nothing more.
 *
 * "Only when nothing was captured that day" cannot be decided at fire time
 * by a repeating trigger, so exactly one reminder is scheduled at a time:
 * for tonight when today has no capture yet, otherwise for tomorrow. It is
 * re-booked whenever the app opens or an invoice is captured, which also
 * keeps it to at most one a day. The copy states a fact and asks nothing.
 */
export async function rescheduleReminder(input: {
  settings: ReminderSettings;
  capturedToday: boolean;
  title: string;
  body: string;
}): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(IDENTIFIER).catch(() => undefined);
    if (!input.settings.enabled) return;

    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) {
      const asked = await Notifications.requestPermissionsAsync();
      if (!asked.granted) return;
    }

    const now = new Date();
    const next = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      input.settings.hour,
      input.settings.minute,
      0,
      0,
    );
    if (input.capturedToday || next.getTime() <= now.getTime()) {
      next.setDate(next.getDate() + 1);
    }

    await Notifications.scheduleNotificationAsync({
      identifier: IDENTIFIER,
      content: { title: input.title, body: input.body },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: next },
    });
  } catch (err) {
    // expo-notifications is limited inside Expo Go; a failure to schedule
    // must never take the screen down with it.
    console.warn("[reminder] could not schedule", err);
  }
}

export async function setReminderEnabled(
  enabled: boolean,
  context: { capturedToday: boolean; title: string; body: string },
): Promise<ReminderSettings> {
  const current = await readReminder();
  const next = { ...current, enabled };
  await writeReminder(next);
  await rescheduleReminder({ settings: next, ...context });
  return next;
}
