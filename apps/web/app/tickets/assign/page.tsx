"use client";

import { useEffect, useState } from "react";
import AdminShell from "../../components/AdminShell";

type Ticket = {
  id:number;
  public_id:string;
  subject:string;
  status:string;
  assignee_names:string|null;
};
type User = {id:number; name:string|null; email:string};
const API_URL=process.env.NEXT_PUBLIC_API_URL??"http://localhost:4000";

export default function TicketAssignmentPage() {
  const [tickets,setTickets]=useState<Ticket[]>([]);
  const [users,setUsers]=useState<User[]>([]);
  const [selected,setSelected]=useState<Record<string,string>>({});
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const [assigning,setAssigning]=useState<string|null>(null);

  async function load(){
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    const headers={Authorization:`Bearer ${token}`};
    const [ticketResponse,userResponse]=await Promise.all([
      fetch(`${API_URL}/api/tickets?limit=100`,{headers}),
      fetch(`${API_URL}/api/users`,{headers})
    ]);
    if(!ticketResponse.ok||!userResponse.ok) throw new Error("Unable to load tickets or employees.");
    const ticketData=await ticketResponse.json();
    const userData=await userResponse.json();
    setTickets(Array.isArray(ticketData.data)?ticketData.data:[]);
    setUsers(Array.isArray(userData)?userData:[]);
  }
  useEffect(()=>{
    load().catch(cause=>setError(cause instanceof Error?cause.message:"Unable to load ticket assignments."))
      .finally(()=>setLoading(false));
  },[]);

  async function assign(publicId:string){
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    setError("");
    setMessage("");
    setAssigning(publicId);
    try {
      const response=await fetch(`${API_URL}/api/tickets/${publicId}/assign`,{
        method:"POST",
        headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
        body:JSON.stringify({userId:Number(selected[publicId])})
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(data.error||"Assignment failed.");
      await load();
      setMessage(`Ticket ${publicId} assignment updated.`);
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"Assignment failed.");
    } finally {
      setAssigning(null);
    }
  }

  return <AdminShell title="Ticket Assignment">
    <div className="panel">
      <div className="panel-header"><div><p className="panel-kicker">Workload</p><h2>Assign technicians</h2></div></div>
      {error&&<div className="dashboard-alert" role="alert">{error}</div>}
      {message&&<div className="dashboard-success" role="status">{message}</div>}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Ticket</th><th>Subject</th><th>Status</th><th>Currently assigned</th><th>Assign employee</th><th/></tr></thead>
          <tbody>{tickets.map(ticket=><tr key={ticket.public_id}>
            <td>{ticket.public_id}</td>
            <td>{ticket.subject}</td>
            <td>{ticket.status}</td>
            <td>{ticket.assignee_names||"Unassigned"}</td>
            <td>
              <select aria-label={`Assign employee to ${ticket.public_id}`} value={selected[ticket.public_id]||""} onChange={event=>setSelected({...selected,[ticket.public_id]:event.target.value})}>
                <option value="">Select employee</option>
                {users.map(user=><option key={user.id} value={user.id}>{user.name||user.email}</option>)}
              </select>
            </td>
            <td><button type="button" onClick={()=>assign(ticket.public_id)} disabled={!selected[ticket.public_id]||assigning!==null}>{assigning===ticket.public_id?"Assigning…":"Assign"}</button></td>
          </tr>)}</tbody>
        </table>
        {loading&&<div className="table-loading" aria-label="Loading assignments"><span/><span/><span/></div>}
        {!loading&&!error&&tickets.length===0&&<div className="empty-state"><strong>No open tickets to assign</strong><p>New tickets will appear here.</p></div>}
        {!loading&&!error&&users.length===0&&<div className="empty-state"><strong>No employees available</strong><p>Add an active employee before assigning tickets.</p></div>}
      </div>
    </div>
  </AdminShell>;
}
