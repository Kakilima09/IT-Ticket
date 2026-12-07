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

async function createTicketNotifications(
  client: NotificationClient,
  ticket: { id: number; public_id: string; subject: string; customer_id: number | string | null },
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
  if (ticket.customer_id !== null) recipientIds.add(`customer:${ticket.customer_id}`);

  if (assignedUserId) {
    recipientIds.add(`user:${assignedUserId}`);
  } else {
    const employees = await client.query(
      "SELECT id FROM users WHERE status IS DISTINCT FROM '0'"
    );
    for (const employee of employees.rows) recipientIds.add(`user:${employee.id}`);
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
  email: z.string().email(),
  password: z.string().min(1),
  principal: z.enum(["employee", "customer"]).default("customer")
});

app.post("/api/auth/login", async (request, reply) => {
  const parsed = loginSchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: "Invalid credentials" });

  const table = parsed.data.principal === "employee" ? "users" : "customers";
  const { rows } = await pool.query(
    `SELECT id, email, password, firstname, lastname, name, status FROM ${table} WHERE email = $1`,
    [parsed.data.email]
  );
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
  if (parsed.data.principal === "employee") {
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
  return { token, user: { id: account.id, email: account.email, name: displayName, role } };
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
    values.push(query.status);
    filters.push(`t.status = $${values.length}`);
  }
  if (query.priority) {
    values.push(query.priority);
    filters.push(`t.priority = $${values.length}`);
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
  const ticket = await pool.query(
    `SELECT t.*, c.name AS category_name, cu.username AS customer_name
     FROM tickets t
     LEFT JOIN categories c ON c.id = t.category_id
     LEFT JOIN customers cu ON cu.id = t.customer_id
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
    await createTicketNotifications(
      client,
      { id, public_id: publicId, subject: parsed.data.subject, customer_id: customerId },
      "New",
      "created"
    );
    await client.query("COMMIT");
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
      "SELECT id, public_id, customer_id, subject, status FROM tickets WHERE public_id = $1 FOR UPDATE",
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
    await createTicketNotifications(
      client,
      ticket.rows[0],
      parsed.data.status,
      "updated"
    );
    await client.query("COMMIT");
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
      "SELECT id, public_id, customer_id, subject, status FROM tickets WHERE public_id=$1 FOR UPDATE",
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
    await createTicketNotifications(
      client,
      ticket.rows[0],
      ticket.rows[0].status,
      "assigned",
      parsed.data.userId
    );
    await client.query("COMMIT");
    return { success: true };
  } catch (error) {
    await client.query("ROLLBACK");
    return reply.code(500).send({ error: "Failed to assign ticket" });
  } finally {
    client.release();
  }
});

app.get("/api/categories", { preHandler: authenticate }, async () => {
  const { rows } = await pool.query(
    "SELECT id,name,display,priority,status FROM categories WHERE status='1' ORDER BY name"
  );
  return rows;
});

app.get("/api/me", { preHandler: authenticate }, async (request: any) => {
  return {
    id: request.user.sub,
    email: request.user.email,
    name: request.user.name,
    principal: request.user.principal,
    role: request.user.role
  };
});

app.get("/api/users", { preHandler: authenticate }, async (request: any, reply) => {
  if (request.user.principal !== "employee") return reply.code(403).send({ error: "Employees only" });
  const { rows } = await pool.query(
    `SELECT u.id,u.firstname,u.lastname,u.name,u.email,u.status,u.department,u.verified,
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
    const duplicate = await client.query("SELECT id FROM users WHERE lower(email)=lower($1)", [parsed.data.email]);
    if (duplicate.rows[0]) {
      await client.query("ROLLBACK");
      return reply.code(409).send({ error: "An account with this email already exists." });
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
       (id,firstname,lastname,name,email,password,status,department,verified,created_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,false,NOW(),NOW())`,
      [id, parsed.data.firstname, parsed.data.lastname || null, name, parsed.data.email, password, parsed.data.status, parsed.data.department || null]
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
  const values: unknown[] = [];
  let where = "";
  if (isPersonalEmployee(request)) {
    values.push(request.user.sub);
    where = "WHERE creator_user_id=$1";
  }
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
  const { rows } = await pool.query(
    `SELECT key,value,updated_at FROM system_settings ORDER BY key LIMIT 500`
  );
  return rows;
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
