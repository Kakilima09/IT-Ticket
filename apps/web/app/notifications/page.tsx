"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AdminShell from "../components/AdminShell";

export default function NotificationsPage() {
  const [notifications,setNotifications]=useState<any[]>([]);
  const [error,setError]=useState("");
  const [markingRead,setMarkingRead]=useState(false);

  async function load() {
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    const apiUrl=process.env.NEXT_PUBLIC_API_URL??"http://localhost:4000";
    const response=await fetch(`${apiUrl}/api/notifications`,{headers:{Authorization:`Bearer ${token}`}});
    if(!response.ok) throw new Error("Unable to load notifications.");
    const data=await response.json();
    setNotifications(Array.isArray(data)?data:[]);
  }

  useEffect(()=>{
    void load().catch(cause=>setError(cause instanceof Error?cause.message:"Unable to load notifications."));
  },[]);

  async function markAllRead() {
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    const apiUrl=process.env.NEXT_PUBLIC_API_URL??"http://localhost:4000";
    setError("");
    setMarkingRead(true);
    try {
      const response=await fetch(`${apiUrl}/api/notifications/read`,{
        method:"PATCH",
        headers:{Authorization:`Bearer ${token}`}
      });
      if(!response.ok) {
        const body=await response.json().catch(()=>({}));
        throw new Error(body.error||"Unable to mark notifications as read.");
      }
      await load();
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"Unable to mark notifications as read.");
    } finally {
      setMarkingRead(false);
    }
  }

  return <AdminShell title="Notifications">
    <div className="panel notifications-panel">
      <div className="panel-header">
        <div><p className="panel-kicker">Activity</p><h2>Notifications</h2></div>
        {notifications.some(item=>!item.read_at)&&<button type="button" className="secondary" onClick={markAllRead} disabled={markingRead}>{markingRead?"Marking…":"Mark all as read"}</button>}
      </div>
      {error&&<div className="dashboard-alert" role="alert">{error}</div>}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Notification</th><th>Status</th><th>Received</th></tr></thead>
          <tbody>{notifications.map(notification=>{
            const data=notification.data && typeof notification.data==="object"?notification.data:{};
            return <tr key={notification.id} className={notification.read_at?"":"notification-unread"}>
              <td>
                <Link className="notification-ticket-link" href={data.publicId?`/tickets/${data.publicId}`:"#"}>
                  <strong>{data.title||notification.type}</strong>
                  <span>{data.message||data.subject||"Ticket activity"}</span>
                  {data.publicId&&<small>{data.publicId}</small>}
                </Link>
              </td>
              <td><span className={`status-pill ${notification.read_at?"status-closed":"status-new"}`}>{notification.read_at?"Read":"Unread"}</span></td>
              <td>{notification.created_at?new Date(notification.created_at).toLocaleString(): "-"}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      {notifications.length===0&&<div className="empty-state"><strong>No notifications</strong><p>Ticket activity for this account will appear here.</p></div>}
    </div>
  </AdminShell>;
}
