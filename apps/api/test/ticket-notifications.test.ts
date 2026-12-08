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

test("new ticket email goes only to active IT staff and excludes the requester", () => {
  const recipients=buildTicketNotificationRecipients({
    action:"created",
    customerId:12,
    creatorUserId:null,
    activeEmployeeIds:[1,7,12],
    itEmployeeIds:[1,8]
  });

  assert.deepEqual([...recipients.notificationIds].sort(),["customer:12","user:1","user:12","user:7"]);
  assert.deepEqual([...recipients.emailRecipientIds].sort(),["user:1","user:8"]);
});

test("new ticket created by an IT employee excludes that requester from email", () => {
  const recipients=buildTicketNotificationRecipients({
    action:"created",
    customerId:null,
    creatorUserId:7,
    activeEmployeeIds:[1,7],
    itEmployeeIds:[1,7]
  });

  assert.deepEqual([...recipients.emailRecipientIds],["user:1"]);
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
