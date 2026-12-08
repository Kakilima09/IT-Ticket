import "dotenv/config";
import Fastify from "fastify";
import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { z } from "zod";
import bcrypt from "bcryptjs";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import { pool } from "./database.js";
import { isAllowedTicketStatusTransition } from "./ticket-workflow.js";

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? "info"
  }
});

await app.register(cors, {
  origin: true,
  credentials: true,
  methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
});
await app.register(jwt, { secret: process.env.JWT_SECRET ?? "development-secret-change-me" });
await app.register(swagger, {
  openapi: {
    info: { title: "IT Helpdesk API", version: "1.0.0" }
  }
});
await app.register(swaggerUi, { routePrefix: "/docs" });

async function authenticate(request: any, reply: any) {
  try {
    await request.jwtVerify();
  } catch {
    reply.code(401).send({ error: "Unauthorized" });
  }
}

function isPersonalEmployee(request: any): boolean {
  return request.user.principal === "employee"
    && String(request.user.role ?? "").toLowerCase() === "user";
}

type NotificationClient = {
  query: (text: string, values?: unknown[]) => Promise<{ rows: any[] }>;
};

const EMAIL_SETTING_DEFAULTS: Record<string,string> = {
  mail_enabled: "0",
  mail_host: "",
  mail_port: "587",
  mail_secure: "0",
  mail_username: "",
  mail_password: "",
  mail_from_address: "",
  mail_from_name: "IT Helpdesk",
  email_template_subject: "[IT Helpdesk] Ticket {{ticket_id}} - {{status}}",
  email_template_body: `<div style="font-family:Arial,sans-serif;color:#243447;font-size:14px;line-height:1.6">
    <p>Hello {{name}},</p>
    <p>Ticket <strong>{{ticket_id}}</strong> - {{subject}} has status <strong>{{status}}</strong>.</p>
    <p>{{message}}</p>
    {{closed_help}}
    <p style="margin:24px 0 8px">Sincerely,<br><strong>Divisi IT</strong></p>
    <img src="cid:indovisual-logo" alt="INDOVISUAL" width="160" style="display:block;width:160px;height:auto;border:0">
  </div>`
};

const PREVIOUS_EMAIL_BODY_DEFAULT="<p>Hello,</p><p>Ticket <strong>{{ticket_id}}</strong> - {{subject}} has status <strong>{{status}}</strong>.</p><p>{{message}}</p>";
const PREVIOUS_PERSONALIZED_EMAIL_BODY_DEFAULT="<p>Hello {{name}},</p><p>Ticket <strong>{{ticket_id}}</strong> - {{subject}} has status <strong>{{status}}</strong>.</p><p>{{message}}</p>";
const PREVIOUS_LOGO_EMAIL_BODY_DEFAULT=`<div style="font-family:Arial,sans-serif;color:#243447;font-size:14px;line-height:1.6">
    <p>Hello {{name}},</p>
    <p>Ticket <strong>{{ticket_id}}</strong> - {{subject}} has status <strong>{{status}}</strong>.</p>
    <p>{{message}}</p>
    <p style="margin:24px 0 8px">Sincerely,<br><strong>Divisi IT</strong></p>
    <img src="cid:indovisual-logo" alt="INDOVISUAL" width="160" style="display:block;width:160px;height:auto;border:0">
  </div>`;

async function ensureEmailSettings() {
  const client=await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)",[61004]);
    for (const [key,value] of Object.entries(EMAIL_SETTING_DEFAULTS)) {
      const existing=await client.query(
        "SELECT value FROM system_settings WHERE key=$1 LIMIT 1",
        [key]
      );
      if (existing.rows.length > 0) {
        if (
          key==="email_template_body"
          && [
            PREVIOUS_EMAIL_BODY_DEFAULT,
            PREVIOUS_PERSONALIZED_EMAIL_BODY_DEFAULT,
            PREVIOUS_LOGO_EMAIL_BODY_DEFAULT
          ].includes(existing.rows[0].value)
        ) {
          await client.query(
            "UPDATE system_settings SET value=$1,updated_at=NOW() WHERE key=$2",
            [value,key]
          );
        }
        continue;
      }
      const nextId=await client.query(
        "SELECT COALESCE(MAX(id),0)+1 AS id FROM system_settings"
      );
      await client.query(
        `INSERT INTO system_settings (id,key,value,created_at,updated_at)
         VALUES ($1,$2,$3,NOW(),NOW())`,
        [nextId.rows[0].id,key,value]
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function sendTicketEmailNotification(
  client: NotificationClient,
  ticket: { id: number; public_id: string; subject: string; customer_id: number | string | null },
  status: "New" | "Inprogress" | "On-Hold" | "Closed" | "Re-Open",
  action: "created" | "updated" | "assigned",
  recipientIds: Set<string>
) {
  try {
    const settingsResult = await client.query(
      "SELECT key,value FROM system_settings WHERE key LIKE 'mail_%' OR key LIKE 'email_template_%'"
    );
    const settings = Object.fromEntries(
      settingsResult.rows.map(row=>[String(row.key), row.value ?? ""])
    );
    if (settings.mail_enabled !== "1") {
      app.log.warn({ action, publicId:ticket.public_id }, "Ticket email notification skipped: email is disabled");
      return;
    }
    if (!settings.mail_host || !settings.mail_from_address) {
      app.log.warn({ action, publicId:ticket.public_id }, "Ticket email notification skipped: SMTP host or sender address is missing");
      return;
    }

    const recipients = new Map<string,string>();
    for (const recipient of recipientIds) {
      const [principal,id] = recipient.split(":");
      const recipientResult = await client.query(
        principal === "customer"
          ? `SELECT email,
                    COALESCE(
                      NULLIF(concat_ws(' ',NULLIF(firstname,''),NULLIF(lastname,'')),''),
                      NULLIF(username,''),
                      email
                    ) AS recipient_name
             FROM customers WHERE id=$1 AND NULLIF(email,'') IS NOT NULL`
          : `SELECT email,
                    COALESCE(
                      NULLIF(name,''),
                      NULLIF(concat_ws(' ',NULLIF(firstname,''),NULLIF(lastname,'')),''),
                      email
                    ) AS recipient_name
             FROM users WHERE id=$1 AND NULLIF(email,'') IS NOT NULL`,
        [Number(id)]
      );
      const target=recipientResult.rows[0];
      if (target?.email) recipients.set(String(target.email),String(target.recipient_name||target.email));
    }
    if (recipients.size === 0) {
      app.log.warn(
        { action, publicId:ticket.public_id, requestedRecipientCount:recipientIds.size },
        "Ticket email notification skipped: no recipients have an email address"
      );
      return;
    }
    if (recipients.size < recipientIds.size) {
      app.log.warn(
        { action, publicId:ticket.public_id, requestedRecipientCount:recipientIds.size, resolvedRecipientCount:recipients.size },
        "Some ticket email recipients have no email address"
      );
    }

    const actionText = action === "created" ? "Your ticket has been received."
      : action === "assigned" ? "A support agent has been assigned to your ticket."
      : status === "Closed" ? "The ticket has been closed."
      : `Your ticket status has been updated to ${status}.`;
    const transport=nodemailer.createTransport({
      host:settings.mail_host,
      port:Number(settings.mail_port || 587),
      secure:settings.mail_secure === "1",
      auth: settings.mail_username ? {
        user:settings.mail_username,
        pass:settings.mail_password || ""
      } : undefined
    });
    const logo=await fs.readFile(new URL("../assets/indovisual-logo.png",import.meta.url));
    for (const [email,recipientName] of recipients) {
      const replacements: Record<string,string> = {
        name:recipientName,
        ticket_id:ticket.public_id,
        public_id:ticket.public_id,
        subject:ticket.subject,
        status,
        message:actionText,
        closed_help:status === "Closed"
          ? "<p>Apabila ada pertanyaan telp. ext. 10061, kami dengan senang hati membantu.</p>"
          : ""
      };
      let subjectTemplate=settings.email_template_subject || EMAIL_SETTING_DEFAULTS.email_template_subject;
      let bodyTemplate=settings.email_template_body || EMAIL_SETTING_DEFAULTS.email_template_body;
      if (!bodyTemplate.includes("cid:indovisual-logo")) {
        bodyTemplate += `<p style="margin:24px 0 8px">Sincerely,<br><strong>Divisi IT</strong></p>
          <img src="cid:indovisual-logo" alt="INDOVISUAL" width="160" style="display:block;width:160px;height:auto;border:0">`;
      }
      if (status === "Closed" && !bodyTemplate.includes("{{closed_help}}")) {
        const closedHelp="<p>Apabila ada pertanyaan telp. ext. 10061, kami dengan senang hati membantu.</p>";
        const signatureStart=bodyTemplate.toLowerCase().lastIndexOf("sincerely,");
        const paragraphStart=signatureStart>=0?bodyTemplate.lastIndexOf("<p",signatureStart):-1;
        bodyTemplate=paragraphStart>=0
          ? `${bodyTemplate.slice(0,paragraphStart)}${closedHelp}${bodyTemplate.slice(paragraphStart)}`
          : `${bodyTemplate}${closedHelp}`;
      }
      for (const [key,value] of Object.entries(replacements)) {
        const pattern=new RegExp(`{{${key}}}`,"g");
        subjectTemplate=subjectTemplate.replace(pattern,value.replace(/[\r\n]/g," "));
        bodyTemplate=bodyTemplate.replace(pattern,key==="closed_help"?value:escapeHtml(value));
      }
      await transport.sendMail({
        from: `"${settings.mail_from_name || "IT Helpdesk"}" <${settings.mail_from_address}>`,
        to:email,
        subject:subjectTemplate,
        html:bodyTemplate,
        attachments:[{
          filename:"indovisual-logo.png",
          content:logo,
          contentType:"image/png",
          cid:"indovisual-logo",
          contentDisposition:"inline"
        }]
      });
    }
  } catch (error) {
    app.log.error({ err:error }, "Failed to send ticket email notification");
  }
}

function escapeHtml(value:string) {
  return value.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
}

async function createTicketNotifications(
  client: NotificationClient,
  ticket: {
    id:number;
    public_id:string;
    subject:string;
    customer_id:number|string|null;
    creator_user_id:number|string|null;
  },
  status: "New" | "Inprogress" | "On-Hold" | "Closed" | "Re-Open",
  action: "created" | "updated" | "assigned",
  assignedUserId?: number
) {
  const labels: Record<typeof status, { title: string; message: string }> = {
    New: { title: "Ticket masuk", message: "Ticket baru telah diterima." },
    Inprogress: { title: "Ticket in progress", message: "Ticket sedang diproses." },
    "On-Hold": { title: "Ticket ditahan", message: "Penanganan ticket sementara ditahan." },
    Closed: { title: "Ticket solved dan closed", message: "Ticket telah diselesaikan dan ditutup." },
    "Re-Open": { title: "Ticket dibuka kembali", message: "Ticket telah dibuka kembali." }
  };

  const recipientIds = new Set<string>();
  const emailRecipientIds = new Set<string>();
  if (ticket.customer_id !== null) {
    const recipient=`customer:${ticket.customer_id}`;
    recipientIds.add(recipient);
    emailRecipientIds.add(recipient);
  }
  if (ticket.creator_user_id !== null) {
    const recipient=`user:${ticket.creator_user_id}`;
    recipientIds.add(recipient);
    emailRecipientIds.add(recipient);
  }

  if (assignedUserId) {
    const recipient=`user:${assignedUserId}`;
    recipientIds.add(recipient);
    emailRecipientIds.add(recipient);
  } else {
    const employees = await client.query(
      "SELECT id FROM users WHERE status IS DISTINCT FROM '0'"
    );
    for (const employee of employees.rows) {
      const recipient=`user:${employee.id}`;
      recipientIds.add(recipient);
      if (action === "created") emailRecipientIds.add(recipient);
    }
  }

  if (action === "updated") {
    const assignees=await client.query(
      "SELECT user_id FROM ticket_assignments WHERE ticket_id=$1",
      [ticket.id]
    );
    for (const assignee of assignees.rows) {
      const recipient=`user:${assignee.user_id}`;
      recipientIds.add(recipient);
      emailRecipientIds.add(recipient);
    }
  }

  for (const recipient of recipientIds) {
    const [principal, id] = recipient.split(":");
    const notifiableType = principal === "customer"
      ? "App\\\\Models\\\\Customer"
      : "App\\\\Models\\\\User";
    await client.query(
      `INSERT INTO notifications
       (id,type,notifiable_type,notifiable_id,data,read_at,created_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,NULL,NOW(),NOW())`,
      [
        randomUUID(),
        "TicketStatusNotification",
        notifiableType,
        Number(id),
        {
          ticketId: ticket.id,
          publicId: ticket.public_id,
          subject: ticket.subject,
          status,
          action,
          title: labels[status].title,
          message: labels[status].message
        }
      ]
    );
  }
  return emailRecipientIds;
}

app.get("/health", async () => {
  await pool.query("SELECT 1");
  return { status: "ok" };
});

app.route({
  method: ["GET", "HEAD"],
  url: "/image.png",
  handler: async (_request, reply) => reply.code(404).send()
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(255).optional(),
  email: z.string().trim().min(1).max(255).optional(),
  password: z.string().min(1),
  principal: z.enum(["employee", "customer"]).default("customer")
});

app.post("/api/auth/login", async (request, reply) => {
  const parsed = loginSchema.safeParse(request.body);
  if (!parsed.success || !(parsed.data.identifier ?? parsed.data.email)) {
    return reply.code(400).send({ error: "Invalid credentials" });
  }
  const identifier=parsed.data.identifier ?? parsed.data.email!;

  const isEmployee=parsed.data.principal === "employee";
  const { rows } = await pool.query(
    isEmployee
      ? `SELECT id,empid,email,password,firstname,lastname,name,status
         FROM users
         WHERE lower(email)=lower($1) OR (empid IS NOT NULL AND lower(empid)=lower($1))
         LIMIT 2`
      : `SELECT id,email,password,firstname,lastname,name,status
         FROM customers WHERE lower(email)=lower($1)`,
    [identifier]
  );
  if (rows.length > 1) return reply.code(401).send({ error:"Invalid credentials" });
  const account = rows[0];
  if (!account || !account.password) return reply.code(401).send({ error: "Invalid credentials" });

  let valid = false;
  try {
    valid = account.password.startsWith("$2")
      ? await bcrypt.compare(parsed.data.password, account.password)
      : account.password === parsed.data.password;
  } catch {
    valid = false;
  }
  if (!valid) return reply.code(401).send({ error: "Invalid credentials" });
  if (String(account.status) === "0") return reply.code(403).send({ error: "Account disabled" });

  const displayName = account.name || [account.firstname, account.lastname].filter(Boolean).join(" ");
  let role = "Customer";
  if (isEmployee) {
    const roleResult = await pool.query(
      `SELECT r.name
       FROM roles r
       JOIN user_roles ur ON ur.role_id = r.id
       WHERE ur.user_id = $1
       LIMIT 1`,
      [account.id]
    );
    role = roleResult.rows[0]?.name ?? "User";
  }
  const token = app.jwt.sign({
    sub: String(account.id),
    principal: parsed.data.principal,
    email: account.email,
    name: displayName,
    role
  });
  return { token, user: { id: account.id, empid:account.empid??null, email: account.email, name: displayName, role } };
});

app.get("/api/dashboard", { preHandler: authenticate }, async (request: any) => {
  const principal = request.user.principal;
  const params: unknown[] = [];
  let where = "";
  if (principal === "customer") {
    where = "WHERE customer_id = $1";
    params.push(request.user.sub);
  } else if (isPersonalEmployee(request)) {
    where = "WHERE creator_user_id = $1";
    params.push(request.user.sub);
  }
  const { rows } = await pool.query(
    `SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE status = 'New')::int AS new,
      COUNT(*) FILTER (WHERE status = 'Inprogress')::int AS in_progress,
      COUNT(*) FILTER (WHERE status = 'On-Hold')::int AS on_hold,
      COUNT(*) FILTER (WHERE status = 'Re-Open')::int AS reopened,
      COUNT(*) FILTER (WHERE status = 'Closed')::int AS closed
     FROM tickets ${where}`,
    params
  );
  return rows[0];
});

app.get("/api/tickets", { preHandler: authenticate }, async (request: any) => {
  const query = request.query as Record<string, string>;
  const limit = Math.min(Math.max(Number(query.limit ?? 20), 1), 100);
  const page = Math.max(Number(query.page ?? 1), 1);
  const offset = (page - 1) * limit;
  const filters: string[] = [];
  const values: unknown[] = [];

  if (request.user.principal === "customer") {
    values.push(request.user.sub);
    filters.push(`t.customer_id = $${values.length}`);
  } else if (isPersonalEmployee(request)) {
    values.push(request.user.sub);
    filters.push(`t.creator_user_id = $${values.length}`);
  }
  if (query.status) {
    if (query.status === "attention") {
      filters.push("t.status IN ('New','On-Hold')");
    } else {
      values.push(query.status);
      filters.push(`t.status = $${values.length}`);
    }
  }
  if (query.priority) {
    values.push(query.priority);
    filters.push(`t.priority = $${values.length}`);
  }
  if (query.categoryId) {
    values.push(Number(query.categoryId));
    filters.push(`t.category_id = $${values.length}`);
  }
  if (query.dateFrom) {
    values.push(query.dateFrom);
    filters.push(`t.created_at >= $${values.length}::date`);
  }
  if (query.dateTo) {
    values.push(query.dateTo);
    filters.push(`t.created_at < ($${values.length}::date + INTERVAL '1 day')`);
  }
  if (query.search) {
    values.push(`%${query.search}%`);
    filters.push(`(t.public_id ILIKE $${values.length} OR t.subject ILIKE $${values.length} OR t.message ILIKE $${values.length})`);
  }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const assignees = request.user.principal === "employee"
    ? `(SELECT string_agg(COALESCE(NULLIF(u.name,''),u.email),', ' ORDER BY u.name)
        FROM ticket_assignments ta JOIN users u ON u.id=ta.user_id
        WHERE ta.ticket_id=t.id) AS assignee_names`
    : "NULL AS assignee_names";

  values.push(limit, offset);
  const { rows } = await pool.query(
    `SELECT t.id, t.public_id, t.subject, t.priority, t.status, t.created_at, t.updated_at,
            c.name AS category_name, COALESCE(cu.username, creator.name, creator.email) AS customer_name, ${assignees}
     FROM tickets t
     LEFT JOIN categories c ON c.id = t.category_id
     LEFT JOIN customers cu ON cu.id = t.customer_id
     LEFT JOIN users creator ON creator.id = t.creator_user_id
     ${where}
     ORDER BY t.created_at DESC
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values
  );
  return { data: rows, page, limit };
});

app.get("/api/tickets/:publicId", { preHandler: authenticate }, async (request: any, reply) => {
  const publicId = (request.params as { publicId: string }).publicId;
  let ticketWhere = "WHERE t.public_id = $1";
  const values: unknown[] = [publicId];
  if (request.user.principal === "customer") {
    values.push(request.user.sub);
    ticketWhere += ` AND t.customer_id = $${values.length}`;
  } else if (isPersonalEmployee(request)) {
    values.push(request.user.sub);
    ticketWhere += ` AND t.creator_user_id = $${values.length}`;
  }
  const requesterFields=request.user.principal === "employee"
    ? `COALESCE(
         NULLIF(cu.username,''),
         NULLIF(concat_ws(' ',NULLIF(cu.firstname,''),NULLIF(cu.lastname,'')),''),
         NULLIF(creator.name,''),
         creator.email
       ) AS requester_name,
       COALESCE(cu.email,creator.email) AS requester_email`
    : "NULL::text AS requester_name,NULL::text AS requester_email";
  const ticket = await pool.query(
    `SELECT t.*, c.name AS category_name, cu.username AS customer_name, ${requesterFields}
     FROM tickets t
     LEFT JOIN categories c ON c.id = t.category_id
     LEFT JOIN customers cu ON cu.id = t.customer_id
     LEFT JOIN users creator ON creator.id = t.creator_user_id
     ${ticketWhere}`,
    values
  );
  if (!ticket.rows[0]) return reply.code(404).send({ error: "Ticket not found" });

  const [comments, histories, assignments] = await Promise.all([
    pool.query(
      `SELECT tc.*, cu.username AS customer_name, u.name AS user_name
       FROM ticket_comments tc
       LEFT JOIN customers cu ON cu.id = tc.customer_id
       LEFT JOIN users u ON u.id = tc.user_id
       WHERE tc.ticket_id = $1 AND tc.deleted_at IS NULL
       ORDER BY tc.created_at ASC`,
      [ticket.rows[0].id]
    ),
    pool.query(
      `SELECT * FROM ticket_histories WHERE ticket_id = $1 AND deleted_at IS NULL ORDER BY created_at ASC`,
      [ticket.rows[0].id]
    ),
    pool.query(
      `SELECT ta.user_id, u.name, u.email FROM ticket_assignments ta
       JOIN users u ON u.id = ta.user_id WHERE ta.ticket_id = $1`,
      [ticket.rows[0].id]
    )
  ]);
  return {
    ticket: ticket.rows[0],
    comments: comments.rows,
    histories: histories.rows,
    assignments: assignments.rows
  };
});

const createTicketSchema = z.object({
  subject: z.string().min(1).max(255),
  message: z.string().min(1),
  categoryId: z.coerce.number().int().positive(),
  priority: z.enum(["Low", "Medium", "High", "Urgent", "Critical"]).optional()
});

app.post("/api/tickets", { preHandler: authenticate }, async (request: any, reply) => {
  if (request.user.principal !== "customer" && request.user.principal !== "employee") {
    return reply.code(403).send({ error: "Customers and employees only" });
  }
  const parsed = createTicketSchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send(parsed.error.flatten());

  const isCustomer = request.user.principal === "customer";
  const customerId = isCustomer ? request.user.sub : null;
  const creatorUserId = isCustomer ? null : request.user.sub;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const category = await client.query(
      "SELECT id, priority FROM categories WHERE id = $1 AND status = '1'",
      [parsed.data.categoryId]
    );
    if (!category.rows[0]) throw new Error("Invalid category");

    const nextId = await client.query("SELECT COALESCE(MAX(id), 0) + 1 AS id FROM tickets");
    const id = Number(nextId.rows[0].id);
    const publicId = `TI-${id}`;
    const priority = parsed.data.priority ?? category.rows[0].priority ?? "Medium";
    await client.query(
      `INSERT INTO tickets
       (id, public_id, customer_id, creator_user_id, category_id, subject, message, priority, status, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'New',NOW(),NOW())`,
      [id, publicId, customerId, creatorUserId, parsed.data.categoryId, parsed.data.subject, parsed.data.message, priority]
    );
    await client.query(
      `INSERT INTO ticket_histories (id, ticket_id, actions, status, created_at, updated_at)
       VALUES ((SELECT COALESCE(MAX(id),0)+1 FROM ticket_histories),$1,'Ticket created','New',NOW(),NOW())`,
      [id]
    );
    const notificationTicket={
      id,
      public_id:publicId,
      subject:parsed.data.subject,
      customer_id:customerId,
      creator_user_id:creatorUserId
    };
    const emailRecipientIds=await createTicketNotifications(
      client,
      notificationTicket,
      "New",
      "created"
    );
    await client.query("COMMIT");
    await sendTicketEmailNotification(client,notificationTicket,"New","created",emailRecipientIds);
    return reply.code(201).send({ publicId });
  } catch (error) {
    await client.query("ROLLBACK");
    return reply.code(400).send({ error: error instanceof Error ? error.message : "Failed to create ticket" });
  } finally {
    client.release();
  }
});

const commentSchema = z.object({ comment: z.string().min(1).max(10000) });

app.post("/api/tickets/:publicId/comments", { preHandler: authenticate }, async (request: any, reply) => {
  const parsed = commentSchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send(parsed.error.flatten());
  const publicId = (request.params as { publicId: string }).publicId;
  const ticket = await pool.query("SELECT id, status, customer_id FROM tickets WHERE public_id = $1", [publicId]);
  if (!ticket.rows[0]) return reply.code(404).send({ error: "Ticket not found" });
  if (ticket.rows[0].status === "Closed") return reply.code(409).send({ error: "The ticket is closed" });
  if (request.user.principal === "customer" && String(ticket.rows[0].customer_id) !== String(request.user.sub)) {
    return reply.code(403).send({ error: "Forbidden" });
  }

  const values = request.user.principal === "customer"
    ? [ticket.rows[0].id, request.user.sub, null]
    : [ticket.rows[0].id, null, request.user.sub];
  await pool.query(
    `INSERT INTO ticket_comments (id,ticket_id,customer_id,user_id,comment,created_at,updated_at)
     VALUES ((SELECT COALESCE(MAX(id),0)+1 FROM ticket_comments),$1,$2,$3,$4,NOW(),NOW())`,
    [values[0], values[1], values[2], parsed.data.comment]
  );
  return reply.code(201).send({ success: true });
});

app.patch("/api/tickets/:publicId/status", { preHandler: authenticate }, async (request: any, reply) => {
  if (request.user.principal !== "employee") return reply.code(403).send({ error: "Employees only" });
  const statusSchema = z.object({ status: z.enum(["New", "Inprogress", "On-Hold", "Closed", "Re-Open"]) });
  const parsed = statusSchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send(parsed.error.flatten());
  const publicId = (request.params as { publicId: string }).publicId;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const ticket = await client.query(
      "SELECT id, public_id, customer_id, creator_user_id, subject, status FROM tickets WHERE public_id = $1 FOR UPDATE",
      [publicId]
    );
    if (!ticket.rows[0]) {
      await client.query("ROLLBACK");
      return reply.code(404).send({ error: "Ticket not found" });
    }
    if (!isAllowedTicketStatusTransition(ticket.rows[0].status, parsed.data.status)) {
      await client.query("ROLLBACK");
      return reply.code(409).send({ error: "Invalid status transition" });
    }
    await client.query(
      "UPDATE tickets SET status=$1, closing_at=$3, updated_at=NOW() WHERE id=$2",
      [parsed.data.status, ticket.rows[0].id, parsed.data.status === "Closed" ? new Date() : null]
    );
    await client.query(
      `INSERT INTO ticket_histories (id,ticket_id,actions,status,created_at,updated_at)
       VALUES ((SELECT COALESCE(MAX(id),0)+1 FROM ticket_histories),$1,'Ticket status changed',$2,NOW(),NOW())`,
      [ticket.rows[0].id, parsed.data.status]
    );
    const emailRecipientIds=await createTicketNotifications(
      client,
      ticket.rows[0],
      parsed.data.status,
      "updated"
    );
    await client.query("COMMIT");
    await sendTicketEmailNotification(
      client,
      ticket.rows[0],
      parsed.data.status,
      "updated",
      emailRecipientIds
    );
    return { success: true };
  } catch (error) {
    await client.query("ROLLBACK");
    return reply.code(500).send({ error: "Failed to update ticket" });
  } finally {
    client.release();
  }
});

app.post("/api/tickets/:publicId/assign", { preHandler: authenticate }, async (request: any, reply) => {
  if (request.user.principal !== "employee") return reply.code(403).send({ error: "Employees only" });
  const schema = z.object({ userId: z.coerce.number().int().positive() });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send(parsed.error.flatten());
  const publicId = (request.params as { publicId: string }).publicId;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const ticket = await client.query(
      "SELECT id, public_id, customer_id, creator_user_id, subject, status FROM tickets WHERE public_id=$1 FOR UPDATE",
      [publicId]
    );
    if (!ticket.rows[0]) {
      await client.query("ROLLBACK");
      return reply.code(404).send({ error: "Ticket not found" });
    }
    if (["Closed"].includes(ticket.rows[0].status)) {
      await client.query("ROLLBACK");
      return reply.code(409).send({ error: "Cannot assign a closed ticket" });
    }
    const user = await client.query("SELECT id FROM users WHERE id=$1", [parsed.data.userId]);
    if (!user.rows[0]) {
      await client.query("ROLLBACK");
      return reply.code(400).send({ error: "Invalid assignee" });
    }
    await client.query(
      `INSERT INTO ticket_assignments (ticket_id,user_id,assigned_at)
       VALUES ($1,$2,NOW())
       ON CONFLICT (ticket_id,user_id) DO UPDATE SET assigned_at=NOW()`,
      [ticket.rows[0].id, parsed.data.userId]
    );
    await client.query(
      `INSERT INTO ticket_histories (id,ticket_id,actions,status,created_at,updated_at)
       VALUES ((SELECT COALESCE(MAX(id),0)+1 FROM ticket_histories),$1,'Ticket assigned',$2,NOW(),NOW())`,
      [ticket.rows[0].id, ticket.rows[0].status]
    );
    const emailRecipientIds=await createTicketNotifications(
      client,
      ticket.rows[0],
      ticket.rows[0].status,
      "assigned",
      parsed.data.userId
    );
    await client.query("COMMIT");
    await sendTicketEmailNotification(
      client,
      ticket.rows[0],
      ticket.rows[0].status,
      "assigned",
      emailRecipientIds
    );
    return { success: true };
  } catch (error) {
    await client.query("ROLLBACK");
    return reply.code(500).send({ error: "Failed to assign ticket" });
  } finally {
    client.release();
  }
});

app.get("/api/categories", { preHandler: authenticate }, async (request: any) => {
  const query = request.query as Record<string, string>;
  const includeInactive = request.user.principal === "employee"
    && query.includeInactive === "1";
  const { rows } = await pool.query(
    includeInactive
      ? "SELECT id,name,display,priority,status FROM categories ORDER BY name"
      : "SELECT id,name,display,priority,status FROM categories WHERE status='1' ORDER BY name"
  );
  return rows;
});

const createCategorySchema = z.object({
  name: z.string().trim().min(1).max(255),
  priority: z.enum(["Low", "Medium", "High"]).default("Medium"),
  status: z.enum(["1", "0"]).default("1")
});

app.post("/api/categories", { preHandler: authenticate }, async (request: any, reply) => {
  if (request.user.principal !== "employee") return reply.code(403).send({ error: "Employees only" });
  const parsed = createCategorySchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send(parsed.error.flatten());

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [61003]);
    const duplicate = await client.query("SELECT id FROM categories WHERE lower(name)=lower($1)", [parsed.data.name]);
    if (duplicate.rows[0]) {
      await client.query("ROLLBACK");
      return reply.code(409).send({ error: "A category with this name already exists." });
    }
    const nextId = await client.query("SELECT COALESCE(MAX(id),0)+1 AS id FROM categories");
    const id = Number(nextId.rows[0].id);
    const slug = parsed.data.name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    await client.query(
      `INSERT INTO categories (id,name,display,slug,priority,status,created_at,updated_at)
       VALUES ($1,$2,$2,$3,$4,$5,NOW(),NOW())`,
      [id, parsed.data.name, slug || `category-${id}`, parsed.data.priority, parsed.data.status]
    );
    await client.query("COMMIT");
    return reply.code(201).send({ id });
  } catch (error) {
    await client.query("ROLLBACK");
    app.log.error({ err: error }, "Failed to create category");
    return reply.code(500).send({ error: "Failed to create category." });
  } finally {
    client.release();
  }
});

app.put("/api/categories/:id", { preHandler: authenticate }, async (request: any, reply) => {
  if (request.user.principal !== "employee") return reply.code(403).send({ error: "Employees only" });
  const parsed = createCategorySchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send(parsed.error.flatten());
  const id = Number((request.params as Record<string, string>).id);
  if (!Number.isInteger(id) || id < 1) return reply.code(400).send({ error: "Invalid category." });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [61003]);
    const duplicate = await client.query(
      "SELECT id FROM categories WHERE lower(name)=lower($1) AND id<>$2",
      [parsed.data.name, id]
    );
    if (duplicate.rows[0]) {
      await client.query("ROLLBACK");
      return reply.code(409).send({ error: "A category with this name already exists." });
    }
    const slug = parsed.data.name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const updated = await client.query(
      `UPDATE categories
       SET name=$1, display=$1, slug=$2, priority=$3, status=$4, updated_at=NOW()
       WHERE id=$5`,
      [parsed.data.name, slug || `category-${id}`, parsed.data.priority, parsed.data.status, id]
    );
    if (updated.rowCount === 0) {
      await client.query("ROLLBACK");
      return reply.code(404).send({ error: "Category not found." });
    }
    await client.query("COMMIT");
    return { success: true };
  } catch (error) {
    await client.query("ROLLBACK");
    app.log.error({ err: error }, "Failed to update category");
    return reply.code(500).send({ error: "Failed to update category." });
  } finally {
    client.release();
  }
});

app.get("/api/me", { preHandler: authenticate }, async (request: any) => {
  if (request.user.principal === "employee") {
    const { rows }=await pool.query(
      `SELECT u.id,u.firstname,u.lastname,u.name,u.email,
              COALESCE(r.name,$2) AS role
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id=u.id
       LEFT JOIN roles r ON r.id=ur.role_id
       WHERE u.id=$1
       LIMIT 1`,
      [request.user.sub,request.user.role ?? "User"]
    );
    if (rows[0]) {
      return {
        id:rows[0].id,
        firstname:rows[0].firstname,
        lastname:rows[0].lastname ?? "",
        name:rows[0].name || [rows[0].firstname,rows[0].lastname].filter(Boolean).join(" "),
        email:rows[0].email,
        principal:"employee",
        role:rows[0].role
      };
    }
  }
  return {
    id: request.user.sub,
    email: request.user.email,
    name: request.user.name,
    principal: request.user.principal,
    role: request.user.role
  };
});

const updateProfileSchema=z.object({
  firstname:z.string().trim().min(1).max(255),
  lastname:z.string().trim().max(255).default(""),
  email:z.string().trim().email().max(255).toLowerCase(),
  current_password:z.string().min(1).max(255),
  new_password:z.string().max(255).default("")
});

app.put("/api/me", { preHandler: authenticate }, async (request: any, reply) => {
  if (request.user.principal !== "employee") {
    return reply.code(403).send({ error:"Only employee profiles can be edited here." });
  }
  const parsed=updateProfileSchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send(parsed.error.flatten());
  if (parsed.data.new_password && parsed.data.new_password.length < 8) {
    return reply.code(400).send({ error:"New password must be at least 8 characters." });
  }

  const client=await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)",[61005]);
    const { rows }=await client.query(
      `SELECT u.id,u.firstname,u.lastname,u.name,u.email,u.password,
              COALESCE(r.name,$2) AS role
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id=u.id
       LEFT JOIN roles r ON r.id=ur.role_id
       WHERE u.id=$1
       LIMIT 1
       FOR UPDATE OF u`,
      [request.user.sub,request.user.role ?? "User"]
    );
    const account=rows[0];
    if (!account || !account.password) {
      await client.query("ROLLBACK");
      return reply.code(404).send({ error:"User profile not found." });
    }
    let validPassword=false;
    try {
      validPassword=account.password.startsWith("$2")
        ? await bcrypt.compare(parsed.data.current_password,account.password)
        : account.password===parsed.data.current_password;
    } catch {
      validPassword=false;
    }
    if (!validPassword) {
      await client.query("ROLLBACK");
      return reply.code(400).send({ error:"Current password is incorrect." });
    }
    const duplicate=await client.query(
      "SELECT id FROM users WHERE lower(email)=lower($1) AND id<>$2",
      [parsed.data.email,account.id]
    );
    if (duplicate.rows[0]) {
      await client.query("ROLLBACK");
      return reply.code(409).send({ error:"An account with this email already exists." });
    }

    const name=[parsed.data.firstname,parsed.data.lastname].filter(Boolean).join(" ");
    const password=parsed.data.new_password
      ? await bcrypt.hash(parsed.data.new_password,10)
      : null;
    await client.query(
      `UPDATE users
       SET firstname=$1,lastname=$2,name=$3,email=$4,password=COALESCE($5,password),updated_at=NOW()
       WHERE id=$6`,
      [
        parsed.data.firstname,
        parsed.data.lastname || null,
        name,
        parsed.data.email,
        password,
        account.id
      ]
    );
    await client.query("COMMIT");
    const token=app.jwt.sign({
      sub:String(account.id),
      principal:"employee",
      email:parsed.data.email,
      name,
      role:account.role
    });
    return {
      token,
      user:{
        id:account.id,
        firstname:parsed.data.firstname,
        lastname:parsed.data.lastname,
        name,
        email:parsed.data.email,
        principal:"employee",
        role:account.role
      }
    };
  } catch (error) {
    await client.query("ROLLBACK");
    app.log.error({ err:error },"Failed to update user profile");
    return reply.code(500).send({ error:"Failed to update profile." });
  } finally {
    client.release();
  }
});

app.get("/api/users", { preHandler: authenticate }, async (request: any, reply) => {
  if (request.user.principal !== "employee") return reply.code(403).send({ error: "Employees only" });
  const { rows } = await pool.query(
    `SELECT u.id,u.empid,u.firstname,u.lastname,u.name,u.email,u.status,u.department,u.verified,
            COALESCE(r.name,'User') AS role
     FROM users u
     LEFT JOIN user_roles ur ON ur.user_id=u.id
     LEFT JOIN roles r ON r.id=ur.role_id
     ORDER BY u.name NULLS LAST,u.id
     LIMIT 500`
  );
  return rows;
});

const createUserSchema = z.object({
  firstname: z.string().trim().min(1).max(255),
  lastname: z.string().trim().max(255).default(""),
  empid: z.string().trim().max(255).default(""),
  email: z.string().trim().email().max(255).toLowerCase(),
  password: z.string().min(8).max(255),
  department: z.string().max(255).default(""),
  role: z.enum(["Admin", "Agent", "Corporate", "User", "superadmin"]),
  status: z.enum(["1", "0"]).default("1")
});

app.post("/api/users", { preHandler: authenticate }, async (request: any, reply) => {
  if (request.user.principal !== "employee") return reply.code(403).send({ error: "Employees only" });
  const parsed = createUserSchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send(parsed.error.flatten());

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [61001]);
    const duplicate = await client.query(
      `SELECT id FROM users
       WHERE lower(email)=lower($1)
          OR lower(empid)=lower($1)
          OR ($2<>'' AND (lower(empid)=lower($2) OR lower(email)=lower($2)))`,
      [parsed.data.email,parsed.data.empid]
    );
    if (duplicate.rows[0]) {
      await client.query("ROLLBACK");
      return reply.code(409).send({ error: "Email or employee ID is already in use." });
    }

    const role = await client.query(
      "SELECT id FROM roles WHERE name=$1 AND guard_name='web' LIMIT 1",
      [parsed.data.role]
    );
    if (!role.rows[0]) {
      await client.query("ROLLBACK");
      return reply.code(400).send({ error: "Selected role is not available." });
    }
    if (parsed.data.department) {
      const department = await client.query(
        "SELECT id FROM departments WHERE name=$1 AND status='1'",
        [parsed.data.department]
      );
      if (!department.rows[0]) {
        await client.query("ROLLBACK");
        return reply.code(400).send({ error: "Selected department is not available." });
      }
    }

    const nextId = await client.query("SELECT COALESCE(MAX(id),0)+1 AS id FROM users");
    const id = Number(nextId.rows[0].id);
    const password = await bcrypt.hash(parsed.data.password, 10);
    const name = [parsed.data.firstname, parsed.data.lastname].filter(Boolean).join(" ");
    await client.query(
      `INSERT INTO users
       (id,firstname,lastname,empid,name,email,password,status,department,verified,created_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,false,NOW(),NOW())`,
      [
        id,
        parsed.data.firstname,
        parsed.data.lastname || null,
        parsed.data.empid || null,
        name,
        parsed.data.email,
        password,
        parsed.data.status,
        parsed.data.department || null
      ]
    );
    await client.query("INSERT INTO user_roles (user_id,role_id) VALUES ($1,$2)", [id, role.rows[0].id]);
    await client.query("COMMIT");
    return reply.code(201).send({ id });
  } catch (error) {
    await client.query("ROLLBACK");
    app.log.error({ err: error }, "Failed to create user");
    return reply.code(500).send({ error: "Failed to create user." });
  } finally {
    client.release();
  }
});

const updateUserSchema = z.object({
  firstname: z.string().trim().min(1).max(255),
  lastname: z.string().trim().max(255).default(""),
  empid: z.string().trim().max(255).default(""),
  email: z.string().trim().email().max(255).toLowerCase(),
  department: z.string().max(255).default(""),
  role: z.enum(["Admin", "Agent", "Corporate", "User", "superadmin"]),
  status: z.enum(["1", "0"])
});

app.put("/api/users/:id", { preHandler: authenticate }, async (request: any, reply) => {
  if (request.user.principal !== "employee") return reply.code(403).send({ error: "Employees only" });
  const parsed = updateUserSchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send(parsed.error.flatten());
  const id = Number((request.params as Record<string,string>).id);
  if (!Number.isInteger(id) || id < 1) return reply.code(400).send({ error: "Invalid user." });
  if (String(request.user.sub) === String(id) && parsed.data.status === "0") {
    return reply.code(400).send({ error:"You cannot deactivate your own account." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [61001]);
    const user = await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [id]);
    if (!user.rows[0]) {
      await client.query("ROLLBACK");
      return reply.code(404).send({ error: "User not found." });
    }
    const duplicate = await client.query(
      `SELECT id FROM users
       WHERE id<>$3 AND (
         lower(email)=lower($1)
         OR lower(empid)=lower($1)
         OR ($2<>'' AND (lower(empid)=lower($2) OR lower(email)=lower($2)))
       )`,
      [parsed.data.email,parsed.data.empid,id]
    );
    if (duplicate.rows[0]) {
      await client.query("ROLLBACK");
      return reply.code(409).send({ error: "Email or employee ID is already in use." });
    }
    const role = await client.query(
      "SELECT id FROM roles WHERE name=$1 AND guard_name='web' LIMIT 1",
      [parsed.data.role]
    );
    if (!role.rows[0]) {
      await client.query("ROLLBACK");
      return reply.code(400).send({ error: "Selected role is not available." });
    }
    if (parsed.data.department) {
      const department = await client.query(
        "SELECT id FROM departments WHERE name=$1 AND status='1'",
        [parsed.data.department]
      );
      if (!department.rows[0]) {
        await client.query("ROLLBACK");
        return reply.code(400).send({ error: "Selected department is not available." });
      }
    }
    const name = [parsed.data.firstname,parsed.data.lastname].filter(Boolean).join(" ");
    await client.query(
      `UPDATE users
       SET firstname=$1,lastname=$2,empid=$3,name=$4,email=$5,department=$6,status=$7,updated_at=NOW()
       WHERE id=$8`,
      [
        parsed.data.firstname,
        parsed.data.lastname || null,
        parsed.data.empid || null,
        name,
        parsed.data.email,
        parsed.data.department || null,
        parsed.data.status,
        id
      ]
    );
    await client.query("DELETE FROM user_roles WHERE user_id=$1", [id]);
    await client.query("INSERT INTO user_roles (user_id,role_id) VALUES ($1,$2)", [id,role.rows[0].id]);
    await client.query("COMMIT");
    return { success:true };
  } catch (error) {
    await client.query("ROLLBACK");
    app.log.error({ err:error }, "Failed to update user");
    return reply.code(500).send({ error:"Failed to update user." });
  } finally {
    client.release();
  }
});

app.patch("/api/users/:id/status", { preHandler: authenticate }, async (request: any, reply) => {
  if (request.user.principal !== "employee") return reply.code(403).send({ error: "Employees only" });
  const id = Number((request.params as Record<string,string>).id);
  if (!Number.isInteger(id) || id < 1) return reply.code(400).send({ error: "Invalid user." });
  if (String(request.user.sub) === String(id)) {
    return reply.code(400).send({ error:"You cannot deactivate your own account." });
  }
  const updated = await pool.query(
    "UPDATE users SET status='0',updated_at=NOW() WHERE id=$1 RETURNING id",
    [id]
  );
  if (!updated.rows[0]) return reply.code(404).send({ error:"User not found." });
  return { success:true };
});

app.get("/api/departments", { preHandler: authenticate }, async (request: any, reply) => {
  if (request.user.principal !== "employee") return reply.code(403).send({ error: "Employees only" });
  const { rows } = await pool.query(
    "SELECT id,name,status,created_at,updated_at FROM departments ORDER BY name"
  );
  return rows;
});

const createDepartmentSchema = z.object({
  name: z.string().trim().min(1).max(255),
  status: z.enum(["1", "0"]).default("1")
});

app.post("/api/departments", { preHandler: authenticate }, async (request: any, reply) => {
  if (request.user.principal !== "employee") return reply.code(403).send({ error: "Employees only" });
  const parsed = createDepartmentSchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send(parsed.error.flatten());

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [61002]);
    const duplicate = await client.query("SELECT id FROM departments WHERE lower(name)=lower($1)", [parsed.data.name]);
    if (duplicate.rows[0]) {
      await client.query("ROLLBACK");
      return reply.code(409).send({ error: "A department with this name already exists." });
    }
    const nextId = await client.query("SELECT COALESCE(MAX(id),0)+1 AS id FROM departments");
    const id = Number(nextId.rows[0].id);
    await client.query(
      `INSERT INTO departments (id,name,status,created_at,updated_at)
       VALUES ($1,$2,$3,NOW(),NOW())`,
      [id, parsed.data.name, parsed.data.status]
    );
    await client.query("COMMIT");
    return reply.code(201).send({ id });
  } catch (error) {
    await client.query("ROLLBACK");
    app.log.error({ err: error }, "Failed to create department");
    return reply.code(500).send({ error: "Failed to create department." });
  } finally {
    client.release();
  }
});

app.put("/api/departments/:id", { preHandler: authenticate }, async (request: any, reply) => {
  if (request.user.principal !== "employee") return reply.code(403).send({ error: "Employees only" });
  const parsed = createDepartmentSchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send(parsed.error.flatten());
  const id = Number((request.params as Record<string, string>).id);
  if (!Number.isInteger(id) || id < 1) return reply.code(400).send({ error: "Invalid department." });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [61002]);
    const duplicate = await client.query(
      "SELECT id FROM departments WHERE lower(name)=lower($1) AND id<>$2",
      [parsed.data.name, id]
    );
    if (duplicate.rows[0]) {
      await client.query("ROLLBACK");
      return reply.code(409).send({ error: "A department with this name already exists." });
    }
    const updated = await client.query(
      "UPDATE departments SET name=$1,status=$2,updated_at=NOW() WHERE id=$3",
      [parsed.data.name, parsed.data.status, id]
    );
    if (updated.rowCount === 0) {
      await client.query("ROLLBACK");
      return reply.code(404).send({ error: "Department not found." });
    }
    await client.query("COMMIT");
    return { success: true };
  } catch (error) {
    await client.query("ROLLBACK");
    app.log.error({ err: error }, "Failed to update department");
    return reply.code(500).send({ error: "Failed to update department." });
  } finally {
    client.release();
  }
});

app.get("/api/notifications", { preHandler: authenticate }, async (request: any) => {
  let where = "";
  const values: unknown[] = [];
  if (request.user.principal === "customer") {
    values.push(request.user.sub);
    where = "WHERE notifiable_type LIKE '%Customer%' AND notifiable_id=$1";
  } else {
    values.push(request.user.sub);
    where = "WHERE notifiable_type LIKE '%User%' AND notifiable_id=$1";
  }
  const { rows } = await pool.query(
    `SELECT id,type,data,read_at,created_at
     FROM notifications
     ${where}
     ORDER BY created_at DESC
     LIMIT 100`,
    values
  );
  return rows;
});

app.get("/api/notifications/unread", { preHandler: authenticate }, async (request: any) => {
  const where = request.user.principal === "customer"
    ? "WHERE notifiable_type LIKE '%Customer%' AND notifiable_id=$1 AND read_at IS NULL"
    : "WHERE notifiable_type LIKE '%User%' AND notifiable_id=$1 AND read_at IS NULL";
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS count FROM notifications ${where}`,
    [request.user.sub]
  );
  return rows[0];
});

app.patch("/api/notifications/read", { preHandler: authenticate }, async (request: any) => {
  const where = request.user.principal === "customer"
    ? "WHERE notifiable_type LIKE '%Customer%' AND notifiable_id=$1"
    : "WHERE notifiable_type LIKE '%User%' AND notifiable_id=$1";
  await pool.query(
    `UPDATE notifications SET read_at=COALESCE(read_at,NOW()), updated_at=NOW() ${where}`,
    [request.user.sub]
  );
  return { success: true };
});

app.get("/api/reports/summary", { preHandler: authenticate }, async (request: any, reply) => {
  if (request.user.principal !== "employee") return reply.code(403).send({ error: "Employees only" });
  const query = request.query as Record<string, string>;
  const values: unknown[] = [];
  const filters: string[] = [];
  if (isPersonalEmployee(request)) {
    values.push(request.user.sub);
    filters.push(`creator_user_id=$${values.length}`);
  }
  if (query.status) {
    values.push(query.status);
    filters.push(`status=$${values.length}`);
  }
  if (query.priority) {
    values.push(query.priority);
    filters.push(`priority=$${values.length}`);
  }
  if (query.categoryId) {
    values.push(Number(query.categoryId));
    filters.push(`category_id=$${values.length}`);
  }
  if (query.dateFrom) {
    values.push(query.dateFrom);
    filters.push(`created_at >= $${values.length}::date`);
  }
  if (query.dateTo) {
    values.push(query.dateTo);
    filters.push(`created_at < ($${values.length}::date + INTERVAL '1 day')`);
  }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const { rows } = await pool.query(
    `SELECT
       COUNT(*)::int AS total_tickets,
       COUNT(*) FILTER (WHERE status='New')::int AS new_tickets,
       COUNT(*) FILTER (WHERE status='Inprogress')::int AS in_progress_tickets,
       COUNT(*) FILTER (WHERE status='On-Hold')::int AS on_hold_tickets,
       COUNT(*) FILTER (WHERE status='Closed')::int AS closed_tickets,
       COUNT(*) FILTER (WHERE priority='Critical')::int AS critical_tickets,
       COUNT(*) FILTER (WHERE priority='High')::int AS high_tickets
     FROM tickets ${where}`,
    values
  );
  return rows[0];
});

app.get("/api/reports/recent-tickets", { preHandler: authenticate }, async (request: any, reply) => {
  if (request.user.principal !== "employee") return reply.code(403).send({ error: "Employees only" });
  const { rows } = await pool.query(
    `SELECT to_char(date_trunc('week', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS week_start,
            COUNT(*)::int AS count
     FROM tickets
     WHERE created_at >= (date_trunc('week', NOW() AT TIME ZONE 'UTC') - INTERVAL '7 weeks') AT TIME ZONE 'UTC'
     GROUP BY date_trunc('week', created_at AT TIME ZONE 'UTC')
     ORDER BY date_trunc('week', created_at AT TIME ZONE 'UTC')`
  );
  return rows;
});

app.get("/api/settings", { preHandler: authenticate }, async (request: any, reply) => {
  if (request.user.principal !== "employee") return reply.code(403).send({ error: "Employees only" });
  try {
    await ensureEmailSettings();
    const { rows } = await pool.query(
      `SELECT key,value,updated_at FROM system_settings ORDER BY key LIMIT 500`
    );
    return rows;
  } catch (error) {
    app.log.error({ err:error }, "Failed to load settings");
    return reply.code(500).send({ error:"Unable to load settings. Check the API database configuration." });
  }
});

const updateSettingSchema = z.object({
  key: z.string().trim().min(1).max(255),
  value: z.string().max(10000)
});

app.patch("/api/settings", { preHandler: authenticate }, async (request: any, reply) => {
  if (
    request.user.principal !== "employee"
    || String(request.user.role ?? "").toLowerCase() !== "superadmin"
  ) {
    return reply.code(403).send({ error: "Super admin access required" });
  }
  const parsed = updateSettingSchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send(parsed.error.flatten());

  const { rows } = await pool.query(
    `UPDATE system_settings
     SET value=$2, updated_at=NOW()
     WHERE key=$1
     RETURNING key,value,updated_at`,
    [parsed.data.key, parsed.data.value]
  );
  if (!rows[0]) return reply.code(404).send({ error: "Setting not found" });
  return rows[0];
});

app.post("/api/settings/test-email", { preHandler: authenticate }, async (request: any, reply) => {
  if (
    request.user.principal !== "employee"
    || String(request.user.role ?? "").toLowerCase() !== "superadmin"
  ) {
    return reply.code(403).send({ error: "Super admin access required" });
  }
  const schema=z.object({ recipient:z.string().trim().email() });
  const parsed=schema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error:"Valid recipient email is required." });
  const { rows }=await pool.query(
    "SELECT key,value FROM system_settings WHERE key LIKE 'mail_%'"
  );
  const settings=Object.fromEntries(rows.map(row=>[String(row.key),row.value ?? ""]));
  if (!settings.mail_host || !settings.mail_from_address) {
    return reply.code(400).send({ error:"Configure SMTP host and from address first." });
  }
  try {
    const transport=nodemailer.createTransport({
      host:settings.mail_host,
      port:Number(settings.mail_port || 587),
      secure:settings.mail_secure === "1",
      auth: settings.mail_username ? {
        user:settings.mail_username,
        pass:settings.mail_password || ""
      } : undefined
    });
    await transport.sendMail({
      from:`"${settings.mail_from_name || "IT Helpdesk"}" <${settings.mail_from_address}>`,
      to:parsed.data.recipient,
      subject:"IT Helpdesk SMTP test",
      html:"<p>This is a test email from your IT Helpdesk notification settings.</p>"
    });
    return { success:true };
  } catch (error) {
    app.log.error({ err:error }, "SMTP test failed");
    return reply.code(500).send({ error:"Unable to send test email. Check SMTP settings." });
  }
});

app.get("/api/approval/status", { preHandler: authenticate }, async (_request, reply) => {
  return reply.code(200).send({
    available: false,
    message: "Ticket approval records were not included in the current migration scope."
  });
});

app.get("/api/sla/status", { preHandler: authenticate }, async (_request, reply) => {
  return reply.code(200).send({
    available: false,
    message: "SLA configuration and historical SLA records were not included in the current migration."
  });
});

const port = Number(process.env.PORT ?? 4000);
await app.listen({ port, host: "0.0.0.0" });
