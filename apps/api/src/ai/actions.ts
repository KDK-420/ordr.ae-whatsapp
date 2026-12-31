import type { AgentRunRecord } from "../ports";

/**
 * The assistant's tools that change something for the customer: a booking, a class place, a stay,
 * an order, a request for a person. Looking things up is left out. Staff see these in the inbox,
 * so a confirmation the assistant wrote can be checked against what it actually did.
 */
export const ACTION_LABELS: Record<string, string> = {
  hold_slot: "Hold a time",
  confirm_booking: "Confirm a booking",
  release_hold: "Let a hold go",
  reschedule_booking: "Move a booking",
  cancel_booking: "Cancel a booking",
  add_participant: "Save a participant",
  book_class: "Book a class place",
  cancel_class_booking: "Cancel a class place",
  request_event: "Send an event request",
  move_event: "Move an event",
  cancel_event: "Cancel an event",
  request_trip: "Send a travel request",
  request_booking_help: "Ask for help with a booking",
  accept_quote: "Accept a travel quote",
  withdraw_request: "Withdraw a travel request",
  hold_stay: "Hold a room",
  confirm_stay: "Confirm a stay",
  cancel_stay: "Cancel a stay",
  checkout: "Place an order",
  hand_over_to_human: "Ask the team to step in",
  // Sales Desk: what the back-office assistant did for a team member.
  confirm_lead: "Register a lead",
  update_enquiry: "Change an enquiry",
  close_enquiry: "Close an enquiry",
  add_note: "Add a note",
  draft_quotation: "Draft a quotation",
  change_quotation: "Change a quotation",
  submit_quotation: "Submit a quotation",
  send_quotation_pdf: "Send a quotation PDF",
  accept_offer: "Accept a manager's offer",
  revise_quotation: "Revise a quotation",
  close_quotation: "Close a quotation",
  decide_quotation: "Decide on a quotation",
};

const MAX = 200;

/** What a tool answered, cut down to the outcome: the advice and the ids written for the assistant are dropped. */
export function brief(out: string): string {
  const text = out
    .split(/ (?:Tell the customer|Offer |Share |Ask )/)[0]!
    .replace(/\(\w+_id [^,)]+\)/g, "")
    .replace(/\(\w+_id [^,)]+, /g, "(")
    .replace(/\s+/g, " ")
    .replace(/ ([.,:])/g, "$1")
    .trim();
  return text.length > MAX ? `${text.slice(0, MAX - 1)}…` : text;
}

export interface AssistantAction {
  id: string;
  at: string;
  tool: string;
  label: string;
  /** False when the tool raised an error. True only says it ran: `result` says what came of it. */
  ok: boolean;
  /** The outcome in the tool's own words. Missing on replies recorded before outcomes were kept. */
  result?: string;
}

/** The actions behind a conversation's assistant replies, oldest first. */
export function toActions(runs: AgentRunRecord[]): AssistantAction[] {
  return [...runs]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .flatMap((run) => run.tools.filter((t) => ACTION_LABELS[t.name]).map((t, i) => ({ id: `${run.id}:${i}`, at: run.createdAt, tool: t.name, label: ACTION_LABELS[t.name]!, ok: t.ok, ...(t.result ? { result: t.result } : {}) })));
}
