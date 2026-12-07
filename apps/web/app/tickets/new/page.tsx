"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AdminShell from "../../components/AdminShell";

type Category = { id:number; name:string };
type Priority = "Critical"|"High"|"Medium"|"Low";
const PRIORITIES:Priority[]=["Critical","High","Medium","Low"];

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export default function NewTicketPage() {
  const router=useRouter();
  const [categories,setCategories]=useState<Category[]>([]);
  const [subject,setSubject]=useState("");
  const [message,setMessage]=useState("");
  const [categoryId,setCategoryId]=useState("");
  const [priority,setPriority]=useState<Priority>("Medium");
  const [error,setError]=useState("");
  const [loadingCategories,setLoadingCategories]=useState(true);
  const [submitting,setSubmitting]=useState(false);

  useEffect(()=>{
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    fetch(`${API_URL}/api/categories`,{headers:{Authorization:`Bearer ${token}`}})
      .then(async response=>{
        if(!response.ok) throw new Error("Unable to load ticket categories.");
        return response.json();
      })
      .then((items:Category[])=>setCategories(items))
      .catch(cause=>setError(cause instanceof Error?cause.message:"Unable to load ticket categories."))
      .finally(()=>setLoadingCategories(false));
  },[]);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}

    setSubmitting(true);
    try {
      const response=await fetch(`${API_URL}/api/tickets`,{
        method:"POST",
        headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
        body:JSON.stringify({subject,message,categoryId:Number(categoryId),priority})
      });
      const data=await response.json();
      if(!response.ok) throw new Error(data.error?.formErrors?.join(", ")??data.error??"Failed to create ticket.");
      router.push(`/tickets/${data.publicId}`);
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"Failed to create ticket.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AdminShell title="Create Ticket">
      <div className="ticket-form-page">
        <div className="role-dashboard-heading">
          <div>
            <p className="eyebrow">Support center</p>
            <h1>Create a ticket</h1>
            <p>Describe the issue and the support team will follow up.</p>
          </div>
          <Link className="text-action" href="/tickets">← Back to tickets</Link>
        </div>

        {error&&<div className="dashboard-alert" role="alert">{error}</div>}

        <form className="role-panel ticket-form" onSubmit={submit}>
          <div className="role-panel-heading">
            <div><span>Support request</span><h2>Issue details</h2></div>
          </div>
          <div className="ticket-form-fields">
            <label>
              <span>Subject</span>
              <input value={subject} onChange={event=>setSubject(event.target.value)} maxLength={255} placeholder="Briefly describe the issue" required/>
            </label>
            <label>
              <span>Category</span>
              <select value={categoryId} onChange={event=>setCategoryId(event.target.value)} required disabled={loadingCategories||categories.length===0}>
                <option value="">{loadingCategories?"Loading categories…":"Select a category"}</option>
                {categories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
            </label>
            <label>
              <span>Sub-category / priority</span>
              <select value={priority} onChange={event=>{
                const value=PRIORITIES.find(option=>option===event.target.value);
                if(value)setPriority(value);
              }}>
                {PRIORITIES.map(value=><option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <label className="ticket-description-field">
              <span>Description</span>
              <textarea value={message} onChange={event=>setMessage(event.target.value)} placeholder="Include details that can help us resolve this request." required/>
            </label>
          </div>
          <div className="ticket-form-actions">
            <Link className="ticket-cancel-action" href="/tickets">Cancel</Link>
            <button type="submit" className="ticket-submit-action" disabled={submitting||loadingCategories||categories.length===0}>
              {submitting?"Submitting…":"Submit ticket"}
            </button>
          </div>
        </form>
      </div>
    </AdminShell>
  );
}
