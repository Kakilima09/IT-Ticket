CREATE TABLE IF NOT EXISTS customers (
  id BIGINT PRIMARY KEY,
  firstname VARCHAR(255),
  lastname VARCHAR(255),
  username TEXT,
  email VARCHAR(255) NOT NULL UNIQUE,
  password VARCHAR(255),
  status VARCHAR(255) NOT NULL,
  phone VARCHAR(255),
  image VARCHAR(255),
  country VARCHAR(255),
  timezone VARCHAR(255),
  user_type VARCHAR(255),
  verified BOOLEAN NOT NULL DEFAULT false,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS users (
  id BIGINT PRIMARY KEY,
  firstname VARCHAR(255) NOT NULL,
  lastname VARCHAR(255),
  empid VARCHAR(255),
  name TEXT,
  email VARCHAR(255) NOT NULL UNIQUE,
  password VARCHAR(255),
  status VARCHAR(255) NOT NULL,
  phone VARCHAR(255),
  image VARCHAR(255),
  department VARCHAR(255),
  verified BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS roles (
  id BIGINT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  guard_name VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  UNIQUE (name, guard_name)
);

CREATE TABLE IF NOT EXISTS permissions (
  id BIGINT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  guard_name VARCHAR(255) NOT NULL,
  group_name VARCHAR(255),
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  UNIQUE (name, guard_name)
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id BIGINT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id BIGINT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id BIGINT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS user_permissions (
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_id BIGINT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, permission_id)
);

CREATE TABLE IF NOT EXISTS categories (
  id BIGINT PRIMARY KEY,
  name VARCHAR(255) NOT NULL UNIQUE,
  display VARCHAR(255),
  slug TEXT,
  priority VARCHAR(255),
  status VARCHAR(255),
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS departments (
  id BIGINT PRIMARY KEY,
  name VARCHAR(255) NOT NULL UNIQUE,
  status VARCHAR(255),
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS notifications (
  id CHAR(36) PRIMARY KEY,
  type VARCHAR(255) NOT NULL,
  notifiable_type VARCHAR(255),
  notifiable_id BIGINT,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS system_settings (
  id BIGINT PRIMARY KEY,
  key VARCHAR(255) NOT NULL UNIQUE,
  value TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS tickets (
  id BIGINT PRIMARY KEY,
  public_id VARCHAR(255) NOT NULL UNIQUE,
  customer_id BIGINT REFERENCES customers(id) ON DELETE CASCADE,
  creator_user_id BIGINT REFERENCES users(id),
  category_id BIGINT REFERENCES categories(id),
  subject VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  priority VARCHAR(255),
  status VARCHAR(255) NOT NULL,
  reply_status VARCHAR(255),
  overdue_status VARCHAR(255),
  self_assign_user_id BIGINT REFERENCES users(id),
  closed_by_user_id BIGINT REFERENCES users(id),
  last_reply_at TIMESTAMPTZ,
  closing_at TIMESTAMPTZ,
  auto_close_at TIMESTAMPTZ,
  auto_overdue_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS ticket_comments (
  id BIGINT PRIMARY KEY,
  ticket_id BIGINT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  customer_id BIGINT REFERENCES customers(id),
  user_id BIGINT REFERENCES users(id),
  comment TEXT NOT NULL,
  display INTEGER,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS ticket_assignments (
  ticket_id BIGINT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (ticket_id, user_id)
);

CREATE TABLE IF NOT EXISTS ticket_histories (
  id BIGINT PRIMARY KEY,
  ticket_id BIGINT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  actions TEXT,
  status TEXT,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS attachments (
  id BIGINT PRIMARY KEY,
  model_type VARCHAR(255) NOT NULL,
  model_id BIGINT NOT NULL,
  uuid CHAR(36),
  collection_name VARCHAR(255) NOT NULL,
  name VARCHAR(255) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(255),
  disk VARCHAR(255) NOT NULL,
  size_bytes BIGINT NOT NULL,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
CREATE INDEX IF NOT EXISTS idx_tickets_customer ON tickets(customer_id);
CREATE INDEX IF NOT EXISTS idx_tickets_category ON tickets(category_id);
CREATE INDEX IF NOT EXISTS idx_tickets_created ON tickets(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_ticket ON ticket_comments(ticket_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_histories_ticket ON ticket_histories(ticket_id, created_at DESC);
