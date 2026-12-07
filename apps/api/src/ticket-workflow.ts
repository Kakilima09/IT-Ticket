export type TicketStatus = "New" | "Inprogress" | "On-Hold" | "Closed" | "Re-Open";

const allowed: Record<TicketStatus, TicketStatus[]> = {
  New: ["Inprogress", "On-Hold", "Closed", "Re-Open"],
  Inprogress: ["On-Hold", "Closed", "Re-Open"],
  "On-Hold": ["Inprogress", "Closed", "Re-Open"],
  "Re-Open": ["Inprogress", "On-Hold", "Closed"],
  Closed: ["Re-Open"]
};

export function isAllowedTicketStatusTransition(current: TicketStatus, next: TicketStatus): boolean {
  return allowed[current]?.includes(next) ?? false;
}
