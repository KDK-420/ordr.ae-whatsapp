/** Words that change with the kind of business: a salon books stylists, a sports venue courts, an academy coaches. */
export interface TeamWords {
  /** Page and card title. */
  title: string;
  /** One line for the Settings card. */
  card: string;
  /** The sentence under the page title. */
  intro: string;
  /** "New team member", "New court", "New coach". */
  newOne: string;
  /** Shown when the list is empty. */
  empty: string;
  /** Calendar hint when nobody can be booked yet. */
  calendarEmpty: string;
}

const SALON: TeamWords = {
  title: "Team and hours",
  card: "Stylists, rooms and chairs that customers book, with weekly hours and the services each one offers.",
  intro: "Who (or what) customers book: stylists, rooms, chairs. Hours are in your business's timezone; skills limit which services each one offers.",
  newOne: "New team member",
  empty: "Nobody yet. Add your first team member.",
  calendarEmpty: "No team members yet. Add stylists, rooms or chairs under Settings › Team and hours so customers can book them.",
};

const WORDS: Record<string, TeamWords> = {
  sports: {
    title: "Courts and hours",
    card: "The courts customers book, with opening hours and the sessions each one hosts.",
    intro: "The courts customers book. Hours are in your venue's timezone; the list of sessions limits what each court hosts.",
    newOne: "New court",
    empty: "No courts yet. Add your first court.",
    calendarEmpty: "No courts yet. Add them under Settings › Courts and hours so customers can book them.",
  },
  academy: {
    title: "Coaches and hours",
    card: "The coaches customers book for trials and private lessons, with weekly hours and the lessons each one gives.",
    intro: "The coaches customers book for trials and private lessons. Hours are in your academy's timezone. A coach who is teaching a group class is not offered for a private lesson at that time.",
    newOne: "New coach",
    empty: "No coaches yet. Add your first coach.",
    calendarEmpty: "No coaches yet. Add them under Settings › Coaches and hours so customers can book lessons.",
  },
};

export const teamWords = (blueprintId?: string | null): TeamWords => WORDS[blueprintId ?? ""] ?? SALON;
