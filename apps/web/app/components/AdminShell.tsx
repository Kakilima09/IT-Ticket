"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export default function AdminShell({
  title,
  children
}: {
  title: string;
  children: React.ReactNode;
}) {
  const [name, setName] = useState("User");
  const [role, setRole] = useState("User");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const pathname = usePathname();

  useEffect(() => {
    const raw = localStorage.getItem("it-helpdesk-user");
    if (raw) {
      try {
        const user = JSON.parse(raw);
        setName(user.name || "User");
        setRole(user.role || "User");
      } catch {}
    }
    const token = localStorage.getItem("it-helpdesk-token");
    if (!token) return;
    fetch(`${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"}/api/notifications/unread`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(response => response.ok ? response.json() : { count: 0 })
      .then(data => setUnreadNotifications(Number(data.count ?? 0)))
      .catch(() => setUnreadNotifications(0));
    const handleProfileUpdated=(event:Event)=>{
      const detail=(event as CustomEvent<{name?:string}>).detail;
      if(detail?.name)setName(detail.name);
    };
    window.addEventListener("it-helpdesk-profile-updated",handleProfileUpdated);
    return ()=>window.removeEventListener("it-helpdesk-profile-updated",handleProfileUpdated);
  }, []);

  function logout() {
    localStorage.removeItem("it-helpdesk-token");
    localStorage.removeItem("it-helpdesk-user");
    localStorage.removeItem("it-helpdesk-principal");
    window.location.href = "/login";
  }

  const normalizedRole = role.toLowerCase();
  const isAdmin = ["superadmin","admin","corporate"].includes(normalizedRole);
  const isSuperAdmin = normalizedRole === "superadmin";
  const isSupervisor = normalizedRole === "supervisor";
  const isTechnician = ["agent","technician"].includes(normalizedRole);
  const isDashboard = pathname === "/dashboard" || pathname.endsWith("-dashboard");
  const navItems = [
    { href:"/dashboard", label:"Dashboard", show:true },
    { href:"/profile", label:"My Profile", show:normalizedRole!=="customer" },
    { href:"/tickets", label:"Ticket List", show:true },
    { href:"/tickets/new", label:"Create Ticket", show:!isSuperAdmin },
    { href:"/tickets/assign", label:"Ticket Assignment", show:isAdmin || isSupervisor || isTechnician },
    { href:"/approval", label:"Approval", show:isAdmin || isSupervisor },
    { href:"/sla", label:"SLA", show:isAdmin || isSupervisor || isTechnician },
    { href:"/users", label:"User Management", show:isAdmin },
    { href:"/departments", label:"Departments", show:isAdmin },
    { href:"/categories", label:"Categories", show:isAdmin },
    { href:"/reports", label:"Reports", show:isAdmin || isSupervisor },
    { href:"/notifications", label:"Notifications", show:true },
    { href:"/settings", label:"Settings", show:isAdmin }
  ];

  return (
    <div className="app-shell">
      {mobileOpen && <button className="mobile-overlay" aria-label="Close menu" onClick={() => setMobileOpen(false)} />}
      <aside className={`app-sidebar ${mobileOpen ? "open" : ""}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">IT</div>
          <div><strong>IT Helpdesk</strong><span>Support Center</span></div>
        </div>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {navItems.filter(item => item.show).map(item => (
            <Link key={item.href} className={`nav-item ${item.href === "/dashboard" ? (isDashboard ? "active" : "") : pathname === item.href ? "active" : ""}`} href={item.href} onClick={() => setMobileOpen(false)}>{item.label}</Link>
          ))}
        </nav>
        <button className="sidebar-user" onClick={logout}>
          <div className="avatar">{name.slice(0, 2).toUpperCase()}</div>
          <div className="sidebar-user-copy"><strong>{name}</strong><span>{role}</span></div>
        </button>
      </aside>
      <main className="app-main">
        <header className="dashboard-topbar">
          <div className="topbar-left">
            <button className="menu-button" aria-label="Open menu" onClick={() => setMobileOpen(true)}><span/><span/><span/></button>
            <strong>{title}</strong>
          </div>
          <div className="topbar-actions">
            <a className="notification-button" href="/notifications" aria-label={`${unreadNotifications} unread notifications`} title="Open notifications">
              <span aria-hidden="true">🔔</span>
              {unreadNotifications > 0 && <span className="notification-count">{unreadNotifications > 99 ? "99+" : unreadNotifications}</span>}
            </a>
            <div className="topbar-avatar">{name.slice(0, 2).toUpperCase()}</div>
          </div>
        </header>
        <section className="dashboard-content">{children}</section>
      </main>
    </div>
  );
}
