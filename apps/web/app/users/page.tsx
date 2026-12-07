"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import AdminShell from "../components/AdminShell";

type UserRow = {
  id:number;
  name:string|null;
  firstname:string;
  lastname:string|null;
  email:string;
  status:string;
  department:string|null;
  role:string;
};

const API_URL=process.env.NEXT_PUBLIC_API_URL??"http://localhost:4000";

export default function UsersPage() {
  const [users,setUsers]=useState<UserRow[]>([]);
  const [search,setSearch]=useState("");
  const [statusFilter,setStatusFilter]=useState("all");
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);

  useEffect(()=>{
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    fetch(`${API_URL}/api/users`,{headers:{Authorization:`Bearer ${token}`}})
      .then(async response=>{
        if(!response.ok) throw new Error("Unable to load users.");
        const data=await response.json();
        setUsers(Array.isArray(data)?data:[]);
      })
      .catch(cause=>setError(cause instanceof Error?cause.message:"Unable to load users."))
      .finally(()=>setLoading(false));
  },[]);

  const filteredUsers=useMemo(()=>{
    const query=search.trim().toLowerCase();
    return users.filter(user=>{
      const name=user.name||[user.firstname,user.lastname].filter(Boolean).join(" ");
      const matchesSearch=!query||[name,user.email,user.department??"",user.role]
        .some(value=>value.toLowerCase().includes(query));
      const matchesStatus=statusFilter==="all"||String(user.status)===statusFilter;
      return matchesSearch&&matchesStatus;
    });
  },[users,search,statusFilter]);

  return <AdminShell title="User Management">
    <div className="management-page">
      {error&&<div className="dashboard-alert" role="alert">{error}</div>}
      <section className="panel management-list-panel">
        <div className="panel-header">
          <div><p className="panel-kicker">Administration</p><h2>Users</h2></div>
          <div className="management-header-actions">
            <span className="management-count">{loading?"Loading…":`${filteredUsers.length} of ${users.length} users`}</span>
            <Link className="primary-action management-add-link" href="/users/new">＋ Add user</Link>
          </div>
        </div>
        <div className="management-toolbar">
          <label><span>Search users</span><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Name, email, department, or role"/></label>
          <label><span>Status</span>
            <select value={statusFilter} onChange={event=>setStatusFilter(event.target.value)}>
              <option value="all">All statuses</option><option value="1">Active</option><option value="0">Inactive</option>
            </select>
          </label>
        </div>
        <div className="table-wrap">
          <table><thead><tr><th>Name</th><th>Email</th><th>Department</th><th>Role</th><th>Status</th></tr></thead>
            <tbody>{filteredUsers.map(user=><tr key={user.id}>
              <td>{user.name||[user.firstname,user.lastname].filter(Boolean).join(" ")}</td>
              <td>{user.email}</td>
              <td>{user.department||"-"}</td>
              <td><span className="status-pill status-inprogress">{user.role}</span></td>
              <td>{String(user.status)==="1"?"Active":"Inactive"}</td>
            </tr>)}</tbody>
          </table>
          {!loading&&filteredUsers.length===0&&<div className="empty-state"><strong>No users found</strong><p>Change the filters or add a user.</p></div>}
        </div>
      </section>
    </div>
  </AdminShell>;
}
