"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import AdminShell from "../components/AdminShell";

type Summary = { total:number; new:number; in_progress:number; on_hold:number; reopened:number; closed:number };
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

const API_URL=process.env.NEXT_PUBLIC_API_URL??"http://localhost:4000";

function formatDate(value:string) {
  if(!value) return "—";
  return new Intl.DateTimeFormat("en",{month:"short",day:"numeric",year:"numeric"}).format(new Date(value));
}

export default function DashboardPage() {
  const [summary,setSummary]=useState<Summary>();
  const [tickets,setTickets]=useState<Ticket[]>([]);
  const [search,setSearch]=useState("");
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);

  useEffect(()=>{
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    if(localStorage.getItem("it-helpdesk-principal")==="employee"){
      let role="";
      try {
        role=String(JSON.parse(localStorage.getItem("it-helpdesk-user")??"{}").role??"").toLowerCase();
      } catch {
        role="";
      }
      const destination=role==="superadmin"?"/super-admin-dashboard"
        :["admin","corporate"].includes(role)?"/admin-dashboard"
        :role==="supervisor"?"/supervisor-dashboard"
        :["agent","technician"].includes(role)?"/technician-dashboard"
        :"/employee-dashboard";
      window.location.replace(destination);
      return;
    }

    const headers={Authorization:`Bearer ${token}`};
    Promise.all([
      fetch(`${API_URL}/api/dashboard`,{headers}).then(async response=>{
        if(!response.ok) throw new Error("Unable to load ticket summary.");
        return response.json();
      }),
      fetch(`${API_URL}/api/tickets?limit=20`,{headers}).then(async response=>{
        if(!response.ok) throw new Error("Unable to load recent tickets.");
        return response.json();
      })
    ]).then(([stats,result])=>{
      setSummary(stats);
      setTickets(Array.isArray(result.data)?result.data:[]);
    }).catch(cause=>setError(cause instanceof Error?cause.message:"Unable to load dashboard data."))
      .finally(()=>setLoading(false));
  },[]);

  const filteredTickets=useMemo(()=>{
    const term=search.trim().toLowerCase();
    if(!term) return tickets;
    return tickets.filter(ticket=>
      ticket.public_id.toLowerCase().includes(term)||
      ticket.subject.toLowerCase().includes(term)||
      ticket.status.toLowerCase().includes(term)
    );
  },[search,tickets]);

  const statuses=[
    {label:"New",value:summary?.new??0,tone:"amber"},
    {label:"In progress",value:summary?.in_progress??0,tone:"blue"},
    {label:"On hold",value:summary?.on_hold??0,tone:"violet"},
    {label:"Closed",value:summary?.closed??0,tone:"green"}
  ];
  const maxStatus=Math.max(...statuses.map(item=>item.value),1);
  const metrics=[
    {label:"My tickets",value:summary?.total??0,caption:"All support requests",tone:"blue",icon:"◫"},
    {label:"Needs attention",value:(summary?.new??0)+(summary?.on_hold??0),caption:"New or on hold",tone:"amber",icon:"◷"},
    {label:"In progress",value:summary?.in_progress??0,caption:"Being worked on",tone:"violet",icon:"↗"},
    {label:"Resolved",value:summary?.closed??0,caption:"Successfully closed",tone:"green",icon:"✓"}
  ];

  return (
    <AdminShell title="Dashboard">
      <div className="role-dashboard">
        <div className="role-dashboard-heading">
          <div>
            <p className="eyebrow">Dashboard overview</p>
            <h1>Your support activity</h1>
            <p>Track your requests and follow their progress.</p>
          </div>
          <Link className="role-primary-action" href="/tickets/new">Create a ticket <span>＋</span></Link>
        </div>

        {error&&<div className="role-dashboard-error" role="alert">{error}</div>}

        <div className="role-metrics">
          {metrics.map(metric=><article className="role-metric-card" key={metric.label}>
            <div className={`role-metric-icon ${metric.tone}`}>{metric.icon}</div>
            <div className="role-metric-main"><span>{metric.label}</span><strong>{loading?<i className="role-skeleton"/>:metric.value.toLocaleString()}</strong><small>{metric.caption}</small></div>
          </article>)}
        </div>

        <div className="role-dashboard-columns">
          <section className="role-panel role-recent-panel">
            <div className="role-panel-heading">
              <div><span>Recent activity</span><h2>Latest tickets</h2></div>
              <Link href="/tickets">View all <b>→</b></Link>
            </div>
            <form className="customer-dashboard-search" onSubmit={event=>event.preventDefault()}>
              <input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search your tickets…" aria-label="Search your tickets"/>
            </form>
            {loading?(
              <div className="role-ticket-skeleton"><i/><i/><i/><i/></div>
            ):filteredTickets.length?(
              <div className="role-ticket-list">
                {filteredTickets.slice(0,8).map((ticket,index)=><Link className="role-ticket-row" href={`/tickets/${ticket.public_id}`} key={ticket.id}>
                  <span className={`role-ticket-index index-${index%4}`}>{ticket.public_id.slice(-2)}</span>
                  <span className="role-ticket-info"><strong>{ticket.subject}</strong><small>{ticket.public_id} <i/> {ticket.category_name??"General"} <i/> {formatDate(ticket.created_at)}</small></span>
                  <span className={`role-priority priority-${(ticket.priority??"medium").toLowerCase()}`}>{ticket.priority??"Medium"}</span>
                  <span className={`role-status status-${ticket.status.toLowerCase().replace(/[^a-z]/g,"-")}`}>{ticket.status}</span>
                  <span className="role-ticket-arrow">↗</span>
                </Link>)}
              </div>
            ):!error?(
              <div className="role-empty-state"><span>◫</span><strong>No tickets found</strong><small>Try another search or create a ticket.</small></div>
            ):null}
          </section>

          <aside className="role-panel role-status-panel">
            <div className="role-panel-heading"><div><span>At a glance</span><h2>Ticket status</h2></div></div>
            <div className="role-status-list">
              {statuses.map(item=><div className="role-status-item" key={item.label}>
                <div><span><i className={`dot-${item.tone}`}/>{item.label}</span><strong>{loading?"—":item.value}</strong></div>
                <div className="role-status-track"><i className={`bar-${item.tone}`} style={{width:`${(item.value/maxStatus)*100}%`}}/></div>
              </div>)}
            </div>
            <div className="role-workload-total"><span>Total tickets</span><strong>{loading?"—":(summary?.total??0).toLocaleString()}</strong></div>
          </aside>
        </div>
      </div>
    </AdminShell>
  );
}
