import assert from "node:assert/strict";
import test from "node:test";
import { isAllowedTicketStatusTransition } from "../src/ticket-workflow.js";

test("allows normal ticket transitions", () => {
  assert.equal(isAllowedTicketStatusTransition("New", "Inprogress"), true);
  assert.equal(isAllowedTicketStatusTransition("Inprogress", "Closed"), true);
  assert.equal(isAllowedTicketStatusTransition("Closed", "Re-Open"), true);
});

test("blocks reopening a closed ticket except through reopen", () => {
  assert.equal(isAllowedTicketStatusTransition("Closed", "New"), false);
  assert.equal(isAllowedTicketStatusTransition("Closed", "Re-Open"), true);
});
