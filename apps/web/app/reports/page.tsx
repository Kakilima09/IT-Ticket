"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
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
type Category = { id:number; name:string };

const API_URL=process.env.NEXT_PUBLIC_API_URL??"http://localhost:4000";

function formatDate(value:string) {
  if(!value)return "—";
  return new Intl.DateTimeFormat("en",{month:"short",day:"numeric",year:"numeric"}).format(new Date(value));
}

function escapeXml(value:string) {
  return value.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
}

export default function ReportsPage() {
  const [summary,setSummary]=useState<any>();
  const [tickets,setTickets]=useState<Ticket[]>([]);
  const [categories,setCategories]=useState<Category[]>([]);
  const [status,setStatus]=useState("");
  const [priority,setPriority]=useState("");
  const [categoryId,setCategoryId]=useState("");
  const [dateFrom,setDateFrom]=useState("");
  const [dateTo,setDateTo]=useState("");
  const [search,setSearch]=useState("");
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");

  function reportParams() {
    const params=new URLSearchParams();
    if(status)params.set("status",status);
    if(priority)params.set("priority",priority);
    if(categoryId)params.set("categoryId",categoryId);
    if(dateFrom)params.set("dateFrom",dateFrom);
    if(dateTo)params.set("dateTo",dateTo);
    return params;
  }

  async function loadReport(event?:FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    setLoading(true);
    setError("");
    const params=reportParams();
    const ticketParams=new URLSearchParams(params);
    ticketParams.set("limit","100");
    if(search.trim())ticketParams.set("search",search.trim());
    try {
      const [summaryResponse,ticketResponse]=await Promise.all([
        fetch(`${API_URL}/api/reports/summary?${params}`,{headers:{Authorization:`Bearer ${token}`}}),
        fetch(`${API_URL}/api/tickets?${ticketParams}`,{headers:{Authorization:`Bearer ${token}`}})
      ]);
      if(!summaryResponse.ok||!ticketResponse.ok)throw new Error("Unable to load report data.");
      const [summaryData,ticketData]=await Promise.all([summaryResponse.json(),ticketResponse.json()]);
      setSummary(summaryData);
      setTickets(Array.isArray(ticketData.data)?ticketData.data:[]);
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"Unable to load report data.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(()=>{
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    fetch(`${API_URL}/api/categories`,{headers:{Authorization:`Bearer ${token}`}})
      .then(response=>response.ok?response.json():[])
      .then(data=>setCategories(Array.isArray(data)?data:[]))
      .catch(()=>setCategories([]));
    void loadReport();
  },[]);

  const items=useMemo(()=>[
    ["Total tickets","total_tickets"],["New","new_tickets"],["In progress","in_progress_tickets"],
    ["On hold","on_hold_tickets"],["Closed","closed_tickets"],["Critical","critical_tickets"],["High","high_tickets"]
  ],[]);

  function exportExcel() {
    const rows=tickets.map(ticket=>[
      ticket.public_id,
      ticket.subject,
      ticket.category_name??"General",
      ticket.priority??"Medium",
      ticket.status,
      ticket.customer_name??"Customer",
      formatDate(ticket.created_at)
    ]);
    const headers=["Ticket","Subject","Category","Priority","Status","Requester","Created"];
    const xml=`<?xml version="1.0"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="Ticket Report"><Table>
  <Row>${headers.map(header=>`<Cell><Data ss:Type="String">${escapeXml(header)}</Data></Cell>`).join("")}</Row>
  ${rows.map(row=>`<Row>${row.map(value=>`<Cell><Data ss:Type="String">${escapeXml(String(value))}</Data></Cell>`).join("")}</Row>`).join("")}
 </Table></Worksheet>
</Workbook>`;
    const blob=new Blob(["\ufeff",xml],{type:"application/vnd.ms-excel;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;
    link.download=`ticket-report-${new Date().toISOString().slice(0,10)}.xls`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return <AdminShell title="Reports">
    <div className="management-page">
      <div className="role-dashboard-heading">
        <div><p className="eyebrow">Analytics</p><h1>Ticket reports</h1><p>Filter and export helpdesk performance data.</p></div>
        <button type="button" className="primary-action" onClick={exportExcel} disabled={loading||tickets.length===0}>⇩ Export Excel</button>
      </div>

      {error&&<div className="dashboard-alert" role="alert">{error}</div>}

      <section className="panel">
        <div className="panel-header"><div><p className="panel-kicker">Report filter</p><h2>Filter tickets</h2></div></div>
        <form className="management-toolbar report-filter-toolbar" onSubmit={loadReport}>
          <label><span>Search</span><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Ticket ID or subject"/></label>
          <label><span>Status</span><select value={status} onChange={event=>setStatus(event.target.value)}>
            <option value="">All statuses</option><option value="New">New</option><option value="Inprogress">In progress</option>
            <option value="On-Hold">On hold</option><option value="Re-Open">Re-open</option><option value="Closed">Closed</option>
          </select></label>
          <label><span>Priority</span><select value={priority} onChange={event=>setPriority(event.target.value)}>
            <option value="">All priorities</option><option value="Low">Low</option><option value="Medium">Medium</option>
            <option value="High">High</option><option value="Critical">Critical</option>
          </select></label>
          <label><span>Category</span><select value={categoryId} onChange={event=>setCategoryId(event.target.value)}>
            <option value="">All categories</option>{categories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}
          </select></label>
          <label><span>From</span><input type="date" value={dateFrom} onChange={event=>setDateFrom(event.target.value)}/></label>
          <label><span>To</span><input type="date" value={dateTo} onChange={event=>setDateTo(event.target.value)} min={dateFrom||undefined}/></label>
          <button type="submit" className="ticket-search-button" disabled={loading}>{loading?"Filtering…":"Apply filter"}</button>
        </form>
      </section>

      <div className="metric-grid">{items.map(([label,key])=><article className="metric-card" key={key}><div className="metric-copy"><span>{label}</span><strong>{loading?"—":summary?.[key]??0}</strong><small>Filtered report</small></div></article>)}</div>

      <section className="panel management-list-panel">
        <div className="panel-header"><div><p className="panel-kicker">Report detail</p><h2>Tickets</h2></div><span className="management-count">{loading?"Loading…":`${tickets.length} tickets`}</span></div>
        <div className="table-wrap">
          <table><thead><tr><th>Ticket</th><th>Subject</th><th>Category</th><th>Priority</th><th>Status</th><th>Created</th></tr></thead>
            <tbody>{tickets.map(ticket=><tr key={ticket.id}>
              <td>{ticket.public_id}</td><td>{ticket.subject}</td><td>{ticket.category_name??"General"}</td>
              <td>{ticket.priority??"Medium"}</td>
              <td><span className={`status-pill status-${ticket.status.toLowerCase().replace(/[^a-z]/g,"")}`}>{ticket.status}</span></td>
              <td>{formatDate(ticket.created_at)}</td>
            </tr>)}</tbody>
          </table>
          {!loading&&tickets.length===0&&<div className="empty-state"><strong>No tickets found</strong><p>Try changing the report filters.</p></div>}
        </div>
      </section>
    </div>
  </AdminShell>;
}
