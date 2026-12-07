"use client";

import { useEffect,useState } from "react";
import AdminShell from "../components/AdminShell";

export default function SLAPage(){
  const [status,setStatus]=useState<any>();
  useEffect(()=>{const token=localStorage.getItem("it-helpdesk-token");fetch(`${process.env.NEXT_PUBLIC_API_URL??"http://localhost:4000"}/api/sla/status`,{headers:{Authorization:`Bearer ${token}`}}).then(r=>r.json()).then(setStatus)},[]);
  return <AdminShell title="SLA"><div className="panel" style={{padding:24}}><p className="panel-kicker">Service levels</p><h2>SLA records unavailable</h2><p>{status?.message||"Loading SLA status..."}</p></div></AdminShell>;
}
