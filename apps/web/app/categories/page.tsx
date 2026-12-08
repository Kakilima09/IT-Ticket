"use client";

import { FormEvent, useEffect, useState } from "react";
import AdminShell from "../components/AdminShell";

type Category = { id:number; name:string; priority:string|null; status:string };
const API_URL=process.env.NEXT_PUBLIC_API_URL??"http://localhost:4000";

export default function CategoriesPage() {
  const [categories,setCategories]=useState<Category[]>([]);
  const [name,setName]=useState("");
  const [priority,setPriority]=useState("Medium");
  const [status,setStatus]=useState<"1"|"0">("1");
  const [error,setError]=useState("");
  const [success,setSuccess]=useState("");
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [editingId,setEditingId]=useState<number|null>(null);

  async function load() {
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    const response=await fetch(`${API_URL}/api/categories?includeInactive=1`,{headers:{Authorization:`Bearer ${token}`}});
    if(!response.ok) throw new Error("Unable to load categories.");
    const data=await response.json();
    setCategories(Array.isArray(data)?data:[]);
  }

  useEffect(()=>{
    load().catch(cause=>setError(cause instanceof Error?cause.message:"Unable to load categories."))
      .finally(()=>setLoading(false));
  },[]);

  async function createCategory(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const response=await fetch(editingId?`${API_URL}/api/categories/${editingId}`:`${API_URL}/api/categories`,{
        method:editingId?"PUT":"POST",
        headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
        body:JSON.stringify({name,priority,status})
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(typeof data.error==="string"?data.error:`Failed to ${editingId?"update":"create"} category.`);
      setName("");
      setPriority("Medium");
      setStatus("1");
      setEditingId(null);
      setSuccess(`Category ${editingId?"updated":"created"} successfully.`);
      await load();
    } catch(cause) {
      setError(cause instanceof Error?cause.message:`Failed to ${editingId?"update":"create"} category.`);
    } finally {
      setSaving(false);
    }
  }

  function startEdit(category:Category) {
    setEditingId(category.id);
    setName(category.name);
    setPriority(category.priority||"Medium");
    setStatus(String(category.status)==="0"?"0":"1");
    setError("");
    setSuccess("");
    document.querySelector<HTMLInputElement>('input[placeholder="Category name"]')?.focus();
  }

  function cancelEdit() {
    setEditingId(null);
    setName("");
    setPriority("Medium");
    setStatus("1");
  }

  return <AdminShell title="Categories">
    <div className="management-page">
      <section className="panel">
        <div className="panel-header">
          <div><p className="panel-kicker">Ticket setup</p><h2>{editingId?"Edit category":"Add category"}</h2></div>
        </div>
        {error&&<div className="dashboard-alert" role="alert">{error}</div>}
        {success&&<div className="dashboard-success" role="status">{success}</div>}
        <form className="management-form category-form" onSubmit={createCategory}>
          <label><span>Category name</span><input value={name} onChange={event=>setName(event.target.value)} placeholder="Category name" maxLength={255} required/></label>
          <label><span>Priority</span>
            <select value={priority} onChange={event=>setPriority(event.target.value)}>
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
            </select>
          </label>
          <label><span>Status</span>
            <select value={status} onChange={event=>setStatus(event.target.value==="0"?"0":"1")}>
              <option value="1">Active</option>
              <option value="0">Inactive</option>
            </select>
          </label>
          <div className="management-form-actions">
            {editingId&&<button type="button" className="management-cancel-button" onClick={cancelEdit}>Cancel</button>}
            <button type="submit" disabled={saving}>{saving?"Saving…":editingId?"Save changes":"＋ Add category"}</button>
          </div>
        </form>
      </section>

      <section className="panel management-list-panel">
        <div className="panel-header">
          <div><p className="panel-kicker">Ticket setup</p><h2>Categories</h2></div>
          <button type="button" className="primary-action" onClick={()=>document.querySelector<HTMLInputElement>('input[placeholder="Category name"]')?.focus()}>
            ＋ Add category
          </button>
        </div>
        <div className="table-wrap">
          <table><thead><tr><th>Name</th><th>Priority</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>{categories.map(category=><tr key={category.id}>
              <td>{category.name}</td>
              <td>{category.priority||"-"}</td>
              <td><span className={`status-pill ${String(category.status)==="1"?"status-closed":"status-new"}`}>{String(category.status)==="1"?"Active":"Inactive"}</span></td>
              <td><button type="button" className="table-edit-action" onClick={()=>startEdit(category)}>Edit</button></td>
            </tr>)}</tbody>
          </table>
          {!loading&&categories.length===0&&<div className="empty-state"><strong>No categories found</strong><p>Add a category to get started.</p></div>}
        </div>
      </section>
    </div>
  </AdminShell>;
}
