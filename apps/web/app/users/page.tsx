"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import AdminShell from "../components/AdminShell";

type UserRow = {
  id:number;
  name:string|null;
  empid:string|null;
  firstname:string;
  lastname:string|null;
  email:string;
  status:string;
  department:string|null;
  role:string;
};
type Department = {id:number;name:string;status:string};
type UserDraft = Omit<UserRow,"id"|"name">;

const API_URL=process.env.NEXT_PUBLIC_API_URL??"http://localhost:4000";
const ROLES=["Admin","Agent","Corporate","User","superadmin"];

export default function UsersPage() {
  const [users,setUsers]=useState<UserRow[]>([]);
  const [departments,setDepartments]=useState<Department[]>([]);
  const [editingUser,setEditingUser]=useState<UserRow|null>(null);
  const [draft,setDraft]=useState<UserDraft>();
  const [search,setSearch]=useState("");
  const [statusFilter,setStatusFilter]=useState("all");
  const [error,setError]=useState("");
  const [success,setSuccess]=useState("");
  const [saving,setSaving]=useState(false);
  const [loading,setLoading]=useState(true);

  useEffect(()=>{
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    const headers={Authorization:`Bearer ${token}`};
    Promise.all([
      fetch(`${API_URL}/api/users`,{headers}).then(async response=>{
        if(!response.ok) throw new Error("Unable to load users.");
        return response.json();
      }),
      fetch(`${API_URL}/api/departments`,{headers}).then(async response=>{
        if(!response.ok) throw new Error("Unable to load departments.");
        return response.json();
      })
    ]).then(([userData,departmentData])=>{
      setUsers(Array.isArray(userData)?userData:[]);
      setDepartments(Array.isArray(departmentData)?departmentData:[]);
    })
      .catch(cause=>setError(cause instanceof Error?cause.message:"Unable to load users."))
      .finally(()=>setLoading(false));
  },[]);

  async function loadUsers() {
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    const response=await fetch(`${API_URL}/api/users`,{headers:{Authorization:`Bearer ${token}`}});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(typeof data.error==="string"?data.error:"Unable to load users.");
    setUsers(Array.isArray(data)?data:[]);
  }

  function startEdit(user:UserRow) {
    setEditingUser(user);
    setDraft({
      firstname:user.firstname,
      lastname:user.lastname??"",
      empid:user.empid??"",
      email:user.email,
      status:String(user.status)==="0"?"0":"1",
      department:user.department??"",
      role:user.role,
    });
    setError("");
    setSuccess("");
  }

  function cancelEdit() {
    setEditingUser(null);
    setDraft(undefined);
  }

  async function saveUser(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!editingUser||!draft)return;
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response=await fetch(`${API_URL}/api/users/${editingUser.id}`,{
        method:"PUT",
        headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
        body:JSON.stringify(draft)
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(typeof data.error==="string"?data.error:"Failed to update user.");
      await loadUsers();
      setSuccess("User updated successfully.");
      cancelEdit();
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"Failed to update user.");
    } finally {
      setSaving(false);
    }
  }

  async function removeUser(user:UserRow) {
    const name=user.name||[user.firstname,user.lastname].filter(Boolean).join(" ");
    if(!window.confirm(`Deactivate ${name}? Their ticket history will be kept.`))return;
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    setError("");
    setSuccess("");
    try {
      const response=await fetch(`${API_URL}/api/users/${user.id}/status`,{
        method:"PATCH",
        headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
        body:JSON.stringify({status:"0"})
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(typeof data.error==="string"?data.error:"Failed to deactivate user.");
      await loadUsers();
      setSuccess("User deactivated. Ticket history has been kept.");
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"Failed to deactivate user.");
    }
  }

  const filteredUsers=useMemo(()=>{
    const query=search.trim().toLowerCase();
    return users.filter(user=>{
      const name=user.name||[user.firstname,user.lastname].filter(Boolean).join(" ");
      const matchesSearch=!query||[name,user.empid??"",user.email,user.department??"",user.role]
        .some(value=>value.toLowerCase().includes(query));
      const matchesStatus=statusFilter==="all"||String(user.status)===statusFilter;
      return matchesSearch&&matchesStatus;
    });
  },[users,search,statusFilter]);

  return <AdminShell title="User Management">
    <div className="management-page">
      {error&&<div className="dashboard-alert" role="alert">{error}</div>}
      {success&&<div className="dashboard-success" role="status">{success}</div>}
      {editingUser&&draft&&<section className="panel">
        <div className="panel-header"><div><p className="panel-kicker">Administration</p><h2>Edit user</h2></div></div>
        <form className="management-form user-edit-form" onSubmit={saveUser}>
          <label><span>First name</span><input value={draft.firstname} onChange={event=>setDraft({...draft,firstname:event.target.value})} maxLength={255} required/></label>
          <label><span>Last name</span><input value={draft.lastname??""} onChange={event=>setDraft({...draft,lastname:event.target.value})} maxLength={255}/></label>
          <label><span>Employee ID / NIK</span><input value={draft.empid??""} onChange={event=>setDraft({...draft,empid:event.target.value})} maxLength={255}/></label>
          <label><span>Email</span><input type="email" value={draft.email} onChange={event=>setDraft({...draft,email:event.target.value})} maxLength={255} required/></label>
          <label><span>Department</span><select value={draft.department??""} onChange={event=>setDraft({...draft,department:event.target.value})}>
            <option value="">No department</option>
            {departments.filter(item=>String(item.status)==="1"||item.name===draft.department).map(item=><option key={item.id} value={item.name}>{item.name}</option>)}
          </select></label>
          <label><span>Role</span><select value={draft.role} onChange={event=>setDraft({...draft,role:event.target.value})}>
            {ROLES.map(role=><option key={role} value={role}>{role}</option>)}
          </select></label>
          <label><span>Status</span><select value={draft.status} onChange={event=>setDraft({...draft,status:event.target.value==="0"?"0":"1"})}>
            <option value="1">Active</option><option value="0">Inactive</option>
          </select></label>
          <div className="management-form-actions">
            <button type="button" className="management-cancel-button" onClick={cancelEdit}>Cancel</button>
            <button type="submit" disabled={saving}>{saving?"Saving…":"Save changes"}</button>
          </div>
        </form>
      </section>}
      <section className="panel management-list-panel">
        <div className="panel-header">
          <div><p className="panel-kicker">Administration</p><h2>Users</h2></div>
          <div className="management-header-actions">
            <span className="management-count">{loading?"Loading…":`${filteredUsers.length} of ${users.length} users`}</span>
            <Link className="primary-action management-add-link" href="/users/new">＋ Add user</Link>
          </div>
        </div>
        <div className="management-toolbar">
          <label><span>Search users</span><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Name, employee ID, email, department, or role"/></label>
          <label><span>Status</span>
            <select value={statusFilter} onChange={event=>setStatusFilter(event.target.value)}>
              <option value="all">All statuses</option><option value="1">Active</option><option value="0">Inactive</option>
            </select>
          </label>
        </div>
        <div className="table-wrap">
          <table><thead><tr><th>Name</th><th>Employee ID / NIK</th><th>Email</th><th>Department</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>{filteredUsers.map(user=><tr key={user.id}>
              <td>{user.name||[user.firstname,user.lastname].filter(Boolean).join(" ")}</td>
              <td>{user.empid||"-"}</td>
              <td>{user.email}</td>
              <td>{user.department||"-"}</td>
              <td><span className="status-pill status-inprogress">{user.role}</span></td>
              <td>{String(user.status)==="1"?"Active":"Inactive"}</td>
              <td className="user-row-actions">
                <button type="button" className="table-edit-action" onClick={()=>startEdit(user)}>Edit</button>
                {String(user.status)==="1"&&<button type="button" className="table-remove-action" onClick={()=>void removeUser(user)}>Remove</button>}
              </td>
            </tr>)}</tbody>
          </table>
          {!loading&&filteredUsers.length===0&&<div className="empty-state"><strong>No users found</strong><p>Change the filters or add a user.</p></div>}
        </div>
      </section>
    </div>
  </AdminShell>;
}
