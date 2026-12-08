"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import AdminShell from "../components/AdminShell";

type Ticket = {
  id:number;
  public_id:string;
  subject:string;
  status:string;
  priority:string|null;
  created_at:string;
  category_name:string|null;
  customer_name:string|null;
};

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

function formatDate(value:string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en", { month:"short", day:"numeric", year:"numeric" }).format(new Date(value));
}

export default function TicketsPage() {
  const [tickets,setTickets]=useState<Ticket[]>([]);
  const [search,setSearch]=useState("");
  const [status,setStatus]=useState("");
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [isSuperAdmin,setIsSuperAdmin]=useState(false);

  async function loadTickets(event?:FormEvent<HTMLFormElement>,statusOverride?:string) {
    event?.preventDefault();
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}

    setLoading(true);
    setError("");
    setTickets([]);
    const params=new URLSearchParams({limit:"50"});
    if(search.trim()) params.set("search",search.trim());
    const selectedStatus=statusOverride??status;
    if(selectedStatus) params.set("status",selectedStatus);

    try {
      const response=await fetch(`${API_URL}/api/tickets?${params}`,{headers:{Authorization:`Bearer ${token}`}});
      if(!response.ok) throw new Error("Unable to load tickets. Please try again.");
      const result=await response.json();
      setTickets(Array.isArray(result.data)?result.data:[]);
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"Unable to load tickets. Please try again.");
      setTickets([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(()=>{
    const rawUser=localStorage.getItem("it-helpdesk-user");
    if(rawUser){
      try{
        const user=JSON.parse(rawUser);
        setIsSuperAdmin(String(user.role??"").toLowerCase()==="superadmin");
      }catch{}
    }
    const queryStatus=new URLSearchParams(window.location.search).get("status")??"";
    const allowedStatuses=["New","Inprogress","On-Hold","Re-Open","Closed","attention"];
    const initialStatus=allowedStatuses.includes(queryStatus)?queryStatus:"";
    setStatus(initialStatus);
    void loadTickets(undefined,initialStatus);
  },[]);

  return (
    <AdminShell title="Ticket List">
      <div className="ticket-list-page">
        <div className="role-dashboard-heading ticket-list-heading">
          <div>
            <p className="eyebrow">Support center</p>
            <h1>Ticket List</h1>
            <p>Search and track support requests in one place.</p>
          </div>
          {!isSuperAdmin&&<Link className="primary-action" href="/tickets/new">＋ Create ticket</Link>}
        </div>

        {error&&<div className="dashboard-alert" role="alert">{error}</div>}

        <section className="role-panel ticket-list-panel">
          <div className="role-panel-heading">
            <div><span>Helpdesk activity</span><h2>All tickets</h2></div>
            <span className="ticket-list-count">{loading?"Loading…":`${tickets.length} ${tickets.length===1?"ticket":"tickets"}`}</span>
          </div>

          <form className="ticket-list-toolbar" onSubmit={loadTickets}>
            <label className="ticket-search-field">
              <span>Search tickets</span>
              <input value={search} onChange={event=>setSearch(event.target.value)} placeholder="ID, subject, or message"/>
            </label>
            <label className="ticket-status-field">
              <span>Status</span>
              <select value={status} onChange={event=>setStatus(event.target.value)}>
                <option value="">All statuses</option>
                <option value="attention">Needs attention</option>
                <option value="New">New</option>
                <option value="Inprogress">In progress</option>
                <option value="On-Hold">On hold</option>
                <option value="Re-Open">Re-open</option>
                <option value="Closed">Closed</option>
              </select>
            </label>
            <button type="submit" className="ticket-search-button" disabled={loading}>{loading?"Searching…":"Search"}</button>
          </form>

          <div className="table-wrap ticket-list-table">
            <table>
              <thead><tr><th>Ticket</th><th>Subject</th><th>Category</th><th>Priority</th><th>Status</th><th>Created</th><th>Action</th></tr></thead>
              <tbody>
                {tickets.map(ticket=>(
                  <tr key={ticket.id}>
                    <td><Link className="ticket-id" href={`/tickets/${ticket.public_id}`}>{ticket.public_id}</Link></td>
                    <td><div className="ticket-subject"><strong>{ticket.subject}</strong><span>{ticket.customer_name??"Customer"}</span></div></td>
                    <td>{ticket.category_name??"General"}</td>
                    <td><span className={`priority priority-${(ticket.priority??"medium").toLowerCase()}`}><i/>{ticket.priority??"Medium"}</span></td>
                    <td><span className={`status-pill status-${ticket.status.toLowerCase().replace(/[^a-z]/g,"")}`}>{ticket.status}</span></td>
                    <td>{formatDate(ticket.created_at)}</td>
                    <td><Link className="ticket-view-action" href={`/tickets/${ticket.public_id}`} aria-label={`View ticket ${ticket.public_id}`}>View</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {loading&&<div className="table-loading" aria-label="Loading tickets"><span/><span/><span/><span/></div>}
            {!loading&&!error&&tickets.length===0&&<div className="empty-state"><div>◫</div><strong>No tickets found</strong><p>Try changing your search or filters.</p></div>}
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
