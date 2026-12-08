export type TicketNotificationAction = "created" | "updated" | "assigned";

type RecipientInput = {
  action:TicketNotificationAction;
  customerId:number|string|null;
  creatorUserId:number|string|null;
  assignedUserId?:number|string;
  activeEmployeeIds?:Array<number|string>;
  assigneeIds?:Array<number|string>;
};

export function buildTicketNotificationRecipients({
  action,
  customerId,
  creatorUserId,
  assignedUserId,
  activeEmployeeIds=[],
  assigneeIds=[]
}:RecipientInput) {
  const notificationIds=new Set<string>();
  const emailRecipientIds=new Set<string>();
  const addEmailAndNotificationRecipient=(recipient:string) => {
    notificationIds.add(recipient);
    emailRecipientIds.add(recipient);
  };

  if(customerId!==null)addEmailAndNotificationRecipient(`customer:${customerId}`);
  if(creatorUserId!==null)addEmailAndNotificationRecipient(`user:${creatorUserId}`);

  if(action==="created") {
    for(const employeeId of activeEmployeeIds)notificationIds.add(`user:${employeeId}`);
  }
  if(action==="assigned"&&assignedUserId!==undefined) {
    addEmailAndNotificationRecipient(`user:${assignedUserId}`);
  }
  if(action==="updated") {
    for(const assigneeId of assigneeIds)addEmailAndNotificationRecipient(`user:${assigneeId}`);
  }

  return { notificationIds, emailRecipientIds };
}
