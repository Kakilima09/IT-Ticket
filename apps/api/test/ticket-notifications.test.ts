import assert from "node:assert/strict";
import test from "node:test";
import { buildTicketNotificationRecipients } from "../src/ticket-notifications.js";

test("closed status notifications go only to the requester and assigned agents", () => {
  const recipients=buildTicketNotificationRecipients({
    action:"updated",
    customerId:null,
    creatorUserId:3,
    activeEmployeeIds:[7],
    assigneeIds:[1]
  });

  assert.deepEqual([...recipients.notificationIds].sort(),["user:1","user:3"]);
  assert.deepEqual([...recipients.emailRecipientIds].sort(),["user:1","user:3"]);
});

test("new ticket email goes only to the requester while staff are notified in-app", () => {
  const recipients=buildTicketNotificationRecipients({
    action:"created",
    customerId:12,
    creatorUserId:null,
    activeEmployeeIds:[1,7]
  });

  assert.deepEqual([...recipients.notificationIds].sort(),["customer:12","user:1","user:7"]);
  assert.deepEqual([...recipients.emailRecipientIds],["customer:12"]);
});

test("assignment email goes only to the requester and selected agent", () => {
  const recipients=buildTicketNotificationRecipients({
    action:"assigned",
    customerId:12,
    creatorUserId:null,
    assignedUserId:1,
    activeEmployeeIds:[7]
  });

  assert.deepEqual([...recipients.emailRecipientIds].sort(),["customer:12","user:1"]);
});
