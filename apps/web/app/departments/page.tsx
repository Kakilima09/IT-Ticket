"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import AdminShell from "../components/AdminShell";

type Department = {id:number;name:string;status:string};
const API_URL=process.env.NEXT_PUBLIC_API_URL??"http://localhost:4000";

export default function DepartmentsPage() {
  const [departments,setDepartments]=useState<Department[]>([]);
  const [name,setName]=useState("");
  const [status,setStatus]=useState<"1"|"0">("1");
  const [search,setSearch]=useState("");
  const [statusFilter,setStatusFilter]=useState("all");
  const [error,setError]=useState("");
  const [success,setSuccess]=useState("");
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [editingId,setEditingId]=useState<number|null>(null);

  async function load() {
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    const response=await fetch(`${API_URL}/api/departments`,{headers:{Authorization:`Bearer ${token}`}});
    if(!response.ok) throw new Error("Unable to load departments.");
    const data=await response.json();
    setDepartments(Array.isArray(data)?data:[]);
  }

  useEffect(()=>{
    load().catch(cause=>setError(cause instanceof Error?cause.message:"Unable to load departments."))
      .finally(()=>setLoading(false));
  },[]);

  const filteredDepartments=useMemo(()=>{
    const query=search.trim().toLowerCase();
    return departments.filter(department=>{
      const matchesName=!query||department.name.toLowerCase().includes(query);
      const matchesStatus=statusFilter==="all"||String(department.status)===statusFilter;
      return matchesName&&matchesStatus;
    });
  },[departments,search,statusFilter]);

  async function createDepartment(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const response=await fetch(editingId?`${API_URL}/api/departments/${editingId}`:`${API_URL}/api/departments`,{
        method:editingId?"PUT":"POST",
        headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
        body:JSON.stringify({name,status})
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(typeof data.error==="string"?data.error:`Failed to ${editingId?"update":"create"} department.`);
      setName("");
      setStatus("1");
      setEditingId(null);
      setSuccess(`Department ${editingId?"updated":"created"} successfully.`);
      await load();
    } catch(cause) {
      setError(cause instanceof Error?cause.message:`Failed to ${editingId?"update":"create"} department.`);
    } finally {
      setSaving(false);
    }
  }

  function startEdit(department:Department) {
    setEditingId(department.id);
    setName(department.name);
    setStatus(String(department.status)==="0"?"0":"1");
    setError("");
    setSuccess("");
    document.querySelector<HTMLInputElement>('input[placeholder="Department name"]')?.focus();
  }

  function cancelEdit() {
    setEditingId(null);
    setName("");
    setStatus("1");
  }

  return <AdminShell title="Departments">
    <div className="management-page">
      <section className="panel">
        <div className="panel-header"><div><p className="panel-kicker">Organization</p><h2>{editingId?"Edit department":"Add department"}</h2></div></div>
        {error&&<div className="dashboard-alert" role="alert">{error}</div>}
        {success&&<div className="dashboard-success" role="status">{success}</div>}
        <form className="management-form department-form" onSubmit={createDepartment}>
          <label><span>Department name</span><input value={name} onChange={event=>setName(event.target.value)} placeholder="Department name" maxLength={255} required/></label>
          <label><span>Status</span>
            <select value={status} onChange={event=>setStatus(event.target.value==="0"?"0":"1")}>
              <option value="1">Active</option><option value="0">Inactive</option>
            </select>
          </label>
          <div className="management-form-actions">
            {editingId&&<button type="button" className="management-cancel-button" onClick={cancelEdit}>Cancel</button>}
            <button type="submit" disabled={saving}>{saving?"Saving…":editingId?"Save changes":"Add department"}</button>
          </div>
        </form>
      </section>

      <section className="panel management-list-panel">
        <div className="panel-header">
          <div><p className="panel-kicker">Organization</p><h2>Departments</h2></div>
          <span className="management-count">{loading?"Loading…":`${filteredDepartments.length} of ${departments.length} departments`}</span>
        </div>
        <div className="management-toolbar">
          <label><span>Search departments</span><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Department name"/></label>
          <label><span>Status</span>
            <select value={statusFilter} onChange={event=>setStatusFilter(event.target.value)}>
              <option value="all">All statuses</option><option value="1">Active</option><option value="0">Inactive</option>
            </select>
          </label>
        </div>
        <div className="table-wrap">
          <table><thead><tr><th>Name</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>{filteredDepartments.map(department=><tr key={department.id}>
              <td>{department.name}</td>
              <td><span className={`status-pill ${String(department.status)==="1"?"status-closed":"status-new"}`}>{String(department.status)==="1"?"Active":"Inactive"}</span></td>
              <td><button type="button" className="table-edit-action" onClick={()=>startEdit(department)}>Edit</button></td>
            </tr>)}</tbody>
          </table>
          {!loading&&filteredDepartments.length===0&&<div className="empty-state"><strong>No departments found</strong><p>Change the filters or add a department.</p></div>}
        </div>
      </section>
    </div>
  </AdminShell>;
}
