import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import mysql from "mysql2/promise";
import pg from "pg";

const mysqlPool = await mysql.createPool({
  host: process.env.LEGACY_MYSQL_HOST ?? "127.0.0.1",
  port: Number(process.env.LEGACY_MYSQL_PORT ?? 3306),
  database: process.env.LEGACY_MYSQL_DATABASE ?? "it_ticket_recovered_20261109",
  user: process.env.LEGACY_MYSQL_USER ?? "root",
  password: process.env.LEGACY_MYSQL_PASSWORD ?? "",
  multipleStatements: true
});

const pgPool = new pg.Pool({
  connectionString: process.env.DATABASE_URL
});

async function initSchema() {
  const schemaPath = path.resolve(process.cwd(), "../../packages/database/schema.sql");
  const schema = await fs.readFile(schemaPath, "utf8");
  await pgPool.query(schema);
}

async function insertRows(table: string, rows: unknown[][], columns: string[]) {
  if (!rows.length) return 0;
  const batchSize = 100;
  for (let offset = 0; offset < rows.length; offset += batchSize) {
    const batch = rows.slice(offset, offset + batchSize);
    const placeholders = batch.map((_, rowIndex) => {
      const start = rowIndex * columns.length;
      return `(${columns.map((__, columnIndex) => `$${start + columnIndex + 1}`).join(",")})`;
    }).join(",");
    const values = batch.flat();
    await pgPool.query(
      `INSERT INTO ${table} (${columns.join(",")}) VALUES ${placeholders}
       ON CONFLICT DO NOTHING`,
      values
    );
  }
  return rows.length;
}

await initSchema();

const [customers] = await mysqlPool.query<any[]>("SELECT * FROM customers");
await insertRows("customers", customers.map(row => [
  row.id, row.firstname, row.lastname, row.username, row.email, row.password,
  row.status, row.phone, row.image, row.country, row.timezone, row.userType,
  Boolean(row.verified), row.last_login_at, row.created_at, row.updated_at
]), [
  "id","firstname","lastname","username","email","password","status","phone","image",
  "country","timezone","user_type","verified","last_login_at","created_at","updated_at"
]);

const [users] = await mysqlPool.query<any[]>("SELECT * FROM users");
await insertRows("users", users.map(row => [
  row.id,row.firstname,row.lastname,row.empid,row.name,row.email,row.password,row.status,
  row.phone,row.image,row.departments,Boolean(row.verified),row.created_at,row.updated_at
]), [
  "id","firstname","lastname","empid","name","email","password","status","phone","image",
  "department","verified","created_at","updated_at"
]);

const [roles] = await mysqlPool.query<any[]>("SELECT * FROM roles");
await insertRows("roles", roles.map(row => [
  row.id,row.name,row.guard_name,row.created_at,row.updated_at
]), ["id","name","guard_name","created_at","updated_at"]);

const [permissions] = await mysqlPool.query<any[]>("SELECT * FROM permissions");
await insertRows("permissions", permissions.map(row => [
  row.id,row.name,row.guard_name,row.permissionsgroupname,row.created_at,row.updated_at
]), ["id","name","guard_name","group_name","created_at","updated_at"]);

const [rolePermissions] = await mysqlPool.query<any[]>("SELECT * FROM role_has_permissions");
await insertRows("role_permissions", rolePermissions.map(row => [
  row.role_id,row.permission_id
]), ["role_id","permission_id"]);

const [modelRoles] = await mysqlPool.query<any[]>("SELECT * FROM model_has_roles");
await insertRows("user_roles", modelRoles
  .filter(row => row.model_type?.endsWith("\\User"))
  .map(row => [row.model_id,row.role_id]),
["user_id","role_id"]);

const [modelPermissions] = await mysqlPool.query<any[]>("SELECT * FROM model_has_permissions");
await insertRows("user_permissions", modelPermissions
  .filter(row => row.model_type?.endsWith("\\User"))
  .map(row => [row.model_id,row.permission_id]),
["user_id","permission_id"]);

const [categories] = await mysqlPool.query<any[]>("SELECT * FROM categories");
await insertRows("categories", categories.map(row => [
  row.id,row.name,row.display,row.categoryslug,row.priority,row.status,row.created_at,row.updated_at
]), ["id","name","display","slug","priority","status","created_at","updated_at"]);

const [departments] = await mysqlPool.query<any[]>("SELECT * FROM departments");
await insertRows("departments", departments.map(row => [
  row.id,row.departmentname,String(row.status),row.created_at,row.updated_at
]), ["id","name","status","created_at","updated_at"]);

const [notifications] = await mysqlPool.query<any[]>("SELECT * FROM notifications");
await insertRows("notifications", notifications.map(row => [
  row.id,row.type,row.notifiable_type,row.notifiable_id,
  (() => { try { return JSON.parse(row.data || "{}"); } catch { return { legacy: row.data }; } })(),
  row.read_at,row.created_at,row.updated_at
]), ["id","type","notifiable_type","notifiable_id","data","read_at","created_at","updated_at"]);

const [settings] = await mysqlPool.query<any[]>("SELECT * FROM settings");
await insertRows("system_settings", settings.map(row => [
  row.id,row.key,row.value,row.created_at,row.updated_at
]), ["id","key","value","created_at","updated_at"]);

const [tickets] = await mysqlPool.query<any[]>("SELECT * FROM tickets");
await insertRows("tickets", tickets.map(row => [
  row.id,row.ticket_id,row.cust_id,row.user_id,row.category_id,row.subject,row.message,
  row.priority,row.status,row.replystatus,row.overduestatus,row.selfassignuser_id,
  row.closedby_user,row.last_reply,row.closing_ticket,row.auto_close_ticket,
  row.auto_overdue_ticket,row.deleted_at,row.created_at,row.updated_at
]), [
  "id","public_id","customer_id","creator_user_id","category_id","subject","message",
  "priority","status","reply_status","overdue_status","self_assign_user_id","closed_by_user_id",
  "last_reply_at","closing_at","auto_close_at","auto_overdue_at","deleted_at","created_at","updated_at"
]);

const [comments] = await mysqlPool.query<any[]>("SELECT * FROM comments");
await insertRows("ticket_comments", comments.map(row => [
  row.id,row.ticket_id,row.cust_id,row.user_id,row.comment,row.display,
  row.deleted_at,row.created_at,row.updated_at
]), ["id","ticket_id","customer_id","user_id","comment","display","deleted_at","created_at","updated_at"]);

const [assignments] = await mysqlPool.query<any[]>("SELECT * FROM ticketassignchildren");
await insertRows("ticket_assignments", assignments.map(row => [
  row.ticket_id,row.toassignuser_id
]), ["ticket_id","user_id"]);

const [histories] = await mysqlPool.query<any[]>("SELECT * FROM tickethistories");
await insertRows("ticket_histories", histories.map(row => [
  row.id,row.ticket_id,row.ticketactions,row.ticketstatus,row.deleted_at,row.created_at,row.updated_at
]), ["id","ticket_id","actions","status","deleted_at","created_at","updated_at"]);

const [attachments] = await mysqlPool.query<any[]>("SELECT * FROM media");
await insertRows("attachments", attachments.map(row => [
  row.id,row.model_type,row.model_id,row.uuid,row.collection_name,row.name,row.file_name,
  row.mime_type,row.disk,row.size,row.created_at,row.updated_at
]), [
  "id","model_type","model_id","uuid","collection_name","name","file_name","mime_type","disk",
  "size_bytes","created_at","updated_at"
]);

console.log(JSON.stringify({
  customers: customers.length,
  users: users.length,
  roles: roles.length,
  permissions: permissions.length,
  categories: categories.length,
  departments: departments.length,
  notifications: notifications.length,
  settings: settings.length,
  tickets: tickets.length,
  comments: comments.length,
  assignments: assignments.length,
  histories: histories.length,
  attachments: attachments.length
}, null, 2));

await mysqlPool.end();
await pgPool.end();
