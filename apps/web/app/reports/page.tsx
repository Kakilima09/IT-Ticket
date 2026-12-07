"use client";

import { useEffect, useState } from "react";
import AdminShell from "../components/AdminShell";

export default function ReportsPage() {
  const [summary,setSummary]=useState<any>();
  useEffect(()=>{const token=localStorage.getItem("it-helpdesk-token");fetch(`${process.env.NEXT_PUBLIC_API_URL??"http://localhost:4000"}/api/reports/summary`,{headers:{Authorization:`Bearer ${token}`}}).then(r=>r.json()).then(setSummary)},[]);
  const items=[["Total tickets","total_tickets"],["New","new_tickets"],["In progress","in_progress_tickets"],["On hold","on_hold_tickets"],["Closed","closed_tickets"],["Critical","critical_tickets"],["High","high_tickets"]];
  return <AdminShell title="Reports"><div className="metric-grid">{items.map(([label,key])=><article className="metric-card" key={key}><div className="metric-copy"><span>{label}</span><strong>{summary?.[key]??0}</strong><small>Live migrated data</small></div></article>)}</div></AdminShell>;
}
