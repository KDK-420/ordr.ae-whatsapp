import { call } from "./api";
import type { SessionView } from "./classes";

export type HomePeriod = "day" | "week" | "month";

/** In is what came in, less refunds; out is what was paid for expenses, VAT included. */
export interface HomeMoney {
  inMinor: number;
  outMinor: number;
  leftMinor: number;
}

export interface Home {
  timezone: string;
  currency: string;
  /** Today's local date, YYYY-MM-DD. */
  today: string;
  /** Owners only. */
  money?: {
    period: HomePeriod;
    from: string;
    to: string;
    now: HomeMoney;
    before: HomeMoney;
    months: Array<{ month: string; inMinor: number; outMinor: number }>;
    owed: { totalMinor: number; count: number; items: Array<{ key: string; ref: string; customerName?: string; dueMinor: number; at: string }> };
  };
  classes: {
    sessions: SessionView[];
    waiting: Array<{ key: string; name: Record<string, string>; startAt: string; waiting: number; seatsLeft: number }>;
  };
  passes: Array<{ id: string; name: string; participantName?: string; customerName?: string; reason: "used_up" | "last_session" | "ends_soon"; sessionsLeft: number | null; validUntil: string; daysLeft: number }>;
  lessons: Array<{ id: string; number: number; title: string; scheduledAt: string; status: string; customerName?: string }>;
  chatsWaiting: number;
  week: { from: string; attended: number; noShows: number; activePasses: number; lessonsAhead: number };
}

export const getHome = (period: HomePeriod) => call<Home>(`/merchant/home?period=${period}`);
