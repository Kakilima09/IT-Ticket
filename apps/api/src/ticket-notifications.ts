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
  const addRecipient=(recipient:string) => {
    notificationIds.add(recipient);
    emailRecipientIds.add(recipient);
  };

  if(customerId!==null)addRecipient(`customer:${customerId}`);
  if(creatorUserId!==null)addRecipient(`user:${creatorUserId}`);

  if(action==="created") {
    for(const employeeId of activeEmployeeIds)addRecipient(`user:${employeeId}`);
  }
  if(action==="assigned"&&assignedUserId!==undefined) {
    addRecipient(`user:${assignedUserId}`);
  }
  if(action==="updated") {
    for(const assigneeId of assigneeIds)addRecipient(`user:${assigneeId}`);
  }

  return { notificationIds, emailRecipientIds };
}
