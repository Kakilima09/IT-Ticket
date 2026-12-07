"use client";

import { useEffect,useState } from "react";
import AdminShell from "../components/AdminShell";

export default function ApprovalPage(){
  const [status,setStatus]=useState<any>();
  useEffect(()=>{const token=localStorage.getItem("it-helpdesk-token");fetch(`${process.env.NEXT_PUBLIC_API_URL??"http://localhost:4000"}/api/approval/status`,{headers:{Authorization:`Bearer ${token}`}}).then(r=>r.json()).then(setStatus)},[]);
  return <AdminShell title="Approval"><div className="panel" style={{padding:24}}><p className="panel-kicker">Approval workflow</p><h2>Approval records unavailable</h2><p>{status?.message||"Loading approval status..."}</p></div></AdminShell>;
}
