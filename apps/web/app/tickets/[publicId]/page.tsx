"use client";

import Link from "next/link";
import { use, useEffect, useState, FormEvent } from "react";
import AdminShell from "../../components/AdminShell";

type Comment = { id:number; comment:string; user_name:string|null; customer_name:string|null };
type Assignment = { user_id:number; name:string|null; email:string };
type UserOption = { id:number; name:string|null; email:string; status:string|null };
type TicketData = {
  ticket:{
    subject:string;
    message:string;
    status:string;
    priority:string|null;
    category_name:string|null;
    created_at:string;
    requester_name:string|null;
    requester_email:string|null;
  };
  comments:Comment[];
  assignments:Assignment[];
};

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const STATUSES=["New","Inprogress","On-Hold","Re-Open","Closed"];

function formatDate(value:string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle:"medium", timeStyle:"short" }).format(new Date(value));
}

function htmlToText(value:string) {
  const parsed = new DOMParser().parseFromString(value, "text/html");
  parsed.querySelectorAll("script,style").forEach(element=>element.remove());
  return (parsed.body.innerText||parsed.body.textContent||"").trim();
}

function userCanManageTickets() {
  if(localStorage.getItem("it-helpdesk-principal")!=="employee")return false;
  try {
    const user=JSON.parse(localStorage.getItem("it-helpdesk-user")||"{}");
    return String(user.role??"").toLowerCase()!=="user";
  } catch {
    return false;
  }
}

export default function TicketDetailPage({params}:{params:Promise<{publicId:string}>}) {
  const {publicId}=use(params);
  const [data,setData]=useState<TicketData>();
  const [comment,setComment]=useState("");
  const [error,setError]=useState("");
  const [status,setStatus]=useState("");
  const [users,setUsers]=useState<UserOption[]>([]);
  const [selectedAssignee,setSelectedAssignee]=useState("");
  const [canManageTicket,setCanManageTicket]=useState(false);
  const [loading,setLoading]=useState(true);
  const [submitting,setSubmitting]=useState(false);
  const [assigning,setAssigning]=useState(false);

  async function load() {
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    try {
      const response=await fetch(`${API_URL}/api/tickets/${publicId}`,{headers:{Authorization:`Bearer ${token}`}});
      if(!response.ok) throw new Error(response.status===404?"Ticket not found.":"Unable to load this ticket.");
      const detail=await response.json();
      detail.ticket.message=htmlToText(detail.ticket.message);
      detail.comments=detail.comments.map((item:Comment)=>({...item,comment:htmlToText(item.comment)}));
      setData(detail);
      setStatus(detail.ticket.status);
      if(userCanManageTickets()){
        const usersResponse=await fetch(`${API_URL}/api/users`,{headers:{Authorization:`Bearer ${token}`}});
        if(!usersResponse.ok) throw new Error("Unable to load employees for assignment.");
        const employees:UserOption[]=await usersResponse.json();
        setUsers(employees.filter(user=>user.status!=="0"));
      }
      setError("");
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"Unable to load this ticket.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(()=>{
    setCanManageTicket(userCanManageTickets());
    void load();
  },[publicId]);

  async function addComment(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    setSubmitting(true);
    setError("");
    try {
      const response=await fetch(`${API_URL}/api/tickets/${publicId}/comments`,{
        method:"POST",
        headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
        body:JSON.stringify({comment})
      });
      const body=await response.json();
      if(!response.ok) throw new Error(body.error||"Failed to add comment.");
      setComment("");
      await load();
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"Failed to add comment.");
    } finally {
      setSubmitting(false);
    }
  }

  async function updateStatus() {
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    setSubmitting(true);
    setError("");
    try {
      const response=await fetch(`${API_URL}/api/tickets/${publicId}/status`,{
        method:"PATCH",
        headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
        body:JSON.stringify({status})
      });
      const body=await response.json();
      if(!response.ok) throw new Error(body.error||"Failed to update status.");
      await load();
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"Failed to update status.");
    } finally {
      setSubmitting(false);
    }
  }

  async function assignTicket() {
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    if(!selectedAssignee)return;
    setAssigning(true);
    setError("");
    try {
      const response=await fetch(`${API_URL}/api/tickets/${publicId}/assign`,{
        method:"POST",
        headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
        body:JSON.stringify({userId:Number(selectedAssignee)})
      });
      const body=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(body.error||"Failed to assign this ticket.");
      setSelectedAssignee("");
      await load();
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"Failed to assign this ticket.");
    } finally {
      setAssigning(false);
    }
  }

  return (
    <AdminShell title={publicId}>
      <div className="ticket-detail-page">
        <div className="ticket-detail-back"><Link className="text-action" href="/tickets">← Back to tickets</Link></div>
        {error&&<div className="dashboard-alert" role="alert">{error}</div>}
        {loading&&!data&&<div className="role-panel ticket-detail-loading">Loading ticket details…</div>}
        {data&&<>
          <section className="role-panel ticket-detail-summary">
            <div className="ticket-detail-title">
              <div>
                <p className="eyebrow">{publicId}</p>
                <h1>{data.ticket.subject}</h1>
              </div>
              <span className={`status-pill status-${data.ticket.status.toLowerCase().replace(/[^a-z]/g,"")}`}>{data.ticket.status}</span>
            </div>
            <div className="ticket-detail-meta">
              {canManageTicket&&<div><span>Requester</span><strong>{data.ticket.requester_name??"Unknown"}</strong></div>}
              <div><span>Category</span><strong>{data.ticket.category_name??"General"}</strong></div>
              {canManageTicket&&<div>
                <span>Assigned To</span>
                <strong>{data.assignments.length
                  ? data.assignments.map(assignment=>assignment.name||assignment.email).join(", ")
                  : "Unassigned"}</strong>
              </div>}
              <div><span>Created Date</span><strong>{formatDate(data.ticket.created_at)}</strong></div>
              <div><span>Priority</span><strong>{data.ticket.priority??"Medium"}</strong></div>
              {canManageTicket&&data.ticket.requester_email&&<div><span>Email</span><strong>{data.ticket.requester_email}</strong></div>}
            </div>
            <section className="ticket-problem-description">
              <h2>Problem Description</h2>
              <p className="ticket-detail-message">{data.ticket.message}</p>
            </section>
            {canManageTicket&&<div className="ticket-status-controls">
              <label>
                <span>Update status</span>
                <select value={status} onChange={event=>setStatus(event.target.value)}>{STATUSES.map(value=><option key={value}>{value}</option>)}</select>
              </label>
              <button type="button" onClick={updateStatus} disabled={submitting||status===data.ticket.status}>{submitting?"Saving…":"Save status"}</button>
            </div>}
            {canManageTicket&&<div className="ticket-status-controls ticket-assignment-controls">
              <label>
                <span>Assign to</span>
                <select value={selectedAssignee} onChange={event=>setSelectedAssignee(event.target.value)} disabled={data.ticket.status==="Closed"}>
                  <option value="">Select an employee</option>
                  {users.filter(user=>!data.assignments.some(assignment=>assignment.user_id===user.id)).map(user=>
                    <option key={user.id} value={user.id}>{user.name||user.email}</option>
                  )}
                </select>
              </label>
              <button type="button" onClick={assignTicket} disabled={assigning||!selectedAssignee||data.ticket.status==="Closed"}>
                {assigning?"Assigning…":"Assign agent"}
              </button>
            </div>}
          </section>

          <section className="role-panel ticket-comments">
            <div className="role-panel-heading"><div><span>Conversation</span><h2>Comments ({data.comments.length})</h2></div></div>
            {data.comments.length?(
              <div className="ticket-comment-list">
                {data.comments.map(item=><article className="ticket-comment" key={item.id}>
                  <div className="avatar">{(item.user_name||item.customer_name||"U").slice(0,2).toUpperCase()}</div>
                  <div><strong>{item.user_name||item.customer_name||"User"}</strong><p>{item.comment}</p></div>
                </article>)}
              </div>
            ):<div className="ticket-no-comments">No comments yet.</div>}
          </section>

          {data.ticket.status!=="Closed"&&<form className="role-panel ticket-comment-form" onSubmit={addComment}>
            <label>
              <span>Add a comment</span>
              <textarea value={comment} onChange={event=>setComment(event.target.value)} placeholder="Write a reply…" required/>
            </label>
            <button type="submit" disabled={submitting}>{submitting?"Sending…":"Send comment"}</button>
          </form>}
        </>}
      </div>
    </AdminShell>
  );
}
