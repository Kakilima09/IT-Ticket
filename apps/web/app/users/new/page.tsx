"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import AdminShell from "../../components/AdminShell";

type Department = {id:number;name:string;status:string};
type UserDraft = {
  firstname:string;
  lastname:string;
  empid:string;
  email:string;
  password:string;
  department:string;
  role:string;
  status:"1"|"0";
};

const API_URL=process.env.NEXT_PUBLIC_API_URL??"http://localhost:4000";
const ROLES=["Admin","Agent","Corporate","User","superadmin"];
const EMPTY_DRAFT:UserDraft={
  firstname:"",
  lastname:"",
  empid:"",
  email:"",
  password:"",
  department:"",
  role:"User",
  status:"1"
};

export default function NewUserPage() {
  const [departments,setDepartments]=useState<Department[]>([]);
  const [draft,setDraft]=useState<UserDraft>(EMPTY_DRAFT);
  const [error,setError]=useState("");
  const [loadingDepartments,setLoadingDepartments]=useState(true);
  const [saving,setSaving]=useState(false);

  useEffect(()=>{
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    fetch(`${API_URL}/api/departments`,{headers:{Authorization:`Bearer ${token}`}})
      .then(async response=>{
        if(!response.ok) throw new Error("Unable to load departments.");
        const data=await response.json();
        setDepartments(Array.isArray(data)?data:[]);
      })
      .catch(cause=>setError(cause instanceof Error?cause.message:"Unable to load departments."))
      .finally(()=>setLoadingDepartments(false));
  },[]);

  async function createUser(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    setError("");
    setSaving(true);
    try {
      const response=await fetch(`${API_URL}/api/users`,{
        method:"POST",
        headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
        body:JSON.stringify(draft)
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(typeof data.error==="string"?data.error:"Failed to create user.");
      window.location.assign("/users");
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"Failed to create user.");
    } finally {
      setSaving(false);
    }
  }

  return <AdminShell title="Add User">
    <div className="management-page new-user-page">
      <div className="role-dashboard-heading">
        <div><p className="eyebrow">Administration</p><h1>Add user</h1><p>Create an employee account and assign a role.</p></div>
        <Link className="text-action" href="/users">← Back to users</Link>
      </div>
      <section className="panel new-user-panel">
        <div className="panel-header"><div><p className="panel-kicker">Employee account</p><h2>User details</h2></div></div>
        {error&&<div className="dashboard-alert" role="alert">{error}</div>}
        <form className="management-form new-user-form" onSubmit={createUser}>
          <label><span>First name</span><input value={draft.firstname} onChange={event=>setDraft({...draft,firstname:event.target.value})} maxLength={255} required/></label>
          <label><span>Last name</span><input value={draft.lastname} onChange={event=>setDraft({...draft,lastname:event.target.value})} maxLength={255}/></label>
          <label><span>Employee ID / NIK</span><input value={draft.empid} onChange={event=>setDraft({...draft,empid:event.target.value})} maxLength={255}/></label>
          <label><span>Email</span><input type="email" autoComplete="email" value={draft.email} onChange={event=>setDraft({...draft,email:event.target.value})} maxLength={255} required/></label>
          <label><span>Password</span><input type="password" autoComplete="new-password" value={draft.password} onChange={event=>setDraft({...draft,password:event.target.value})} minLength={8} required/></label>
          <label><span>Department</span>
            <select value={draft.department} onChange={event=>setDraft({...draft,department:event.target.value})} disabled={loadingDepartments}>
              <option value="">{loadingDepartments?"Loading departments…":"No department"}</option>
              {departments.filter(item=>String(item.status)==="1").map(department=><option key={department.id} value={department.name}>{department.name}</option>)}
            </select>
          </label>
          <label><span>Role</span>
            <select value={draft.role} onChange={event=>setDraft({...draft,role:event.target.value})}>
              {ROLES.map(role=><option key={role} value={role}>{role}</option>)}
            </select>
          </label>
          <label><span>Status</span>
            <select value={draft.status} onChange={event=>{
              const status=event.target.value;
              if(status==="1"||status==="0")setDraft({...draft,status});
            }}>
              <option value="1">Active</option><option value="0">Inactive</option>
            </select>
          </label>
          <div className="management-form-actions">
            <Link className="ticket-cancel-action" href="/users">Cancel</Link>
            <button type="submit" disabled={saving||loadingDepartments}>{saving?"Saving…":"Create user"}</button>
          </div>
        </form>
      </section>
    </div>
  </AdminShell>;
}
