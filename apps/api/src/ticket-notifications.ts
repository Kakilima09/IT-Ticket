export type TicketNotificationAction = "created" | "updated" | "assigned";

type RecipientInput = {
  action:TicketNotificationAction;
  customerId:number|string|null;
  creatorUserId:number|string|null;
  assignedUserId?:number|string;
  activeEmployeeIds?:Array<number|string>;
  itEmployeeIds?:Array<number|string>;
  assigneeIds?:Array<number|string>;
};

export function buildTicketNotificationRecipients({
  action,
  customerId,
  creatorUserId,
  assignedUserId,
  activeEmployeeIds=[],
  itEmployeeIds=[],
  assigneeIds=[]
}:RecipientInput) {
  const notificationIds=new Set<string>();
  const emailRecipientIds=new Set<string>();
  const addEmailAndNotificationRecipient=(recipient:string) => {
    notificationIds.add(recipient);
    emailRecipientIds.add(recipient);
  };

  if(customerId!==null) {
    notificationIds.add(`customer:${customerId}`);
    if(action!=="created")emailRecipientIds.add(`customer:${customerId}`);
  }
  if(creatorUserId!==null) {
    notificationIds.add(`user:${creatorUserId}`);
    if(action!=="created")emailRecipientIds.add(`user:${creatorUserId}`);
  }

  if(action==="created") {
    for(const employeeId of activeEmployeeIds)notificationIds.add(`user:${employeeId}`);
    for(const employeeId of itEmployeeIds) {
      if(creatorUserId!==null&&String(employeeId)===String(creatorUserId))continue;
      emailRecipientIds.add(`user:${employeeId}`);
    }
  }
  if(action==="assigned"&&assignedUserId!==undefined) {
    addEmailAndNotificationRecipient(`user:${assignedUserId}`);
  }
  if(action==="updated") {
    for(const assigneeId of assigneeIds)addEmailAndNotificationRecipient(`user:${assigneeId}`);
  }

  return { notificationIds, emailRecipientIds };
}
