"use client";

import { useEffect, useState } from "react";
import AdminShell from "../components/AdminShell";

export default function CategoriesPage() {
  const [categories,setCategories]=useState<any[]>([]);
  useEffect(()=>{const token=localStorage.getItem("it-helpdesk-token");fetch(`${process.env.NEXT_PUBLIC_API_URL??"http://localhost:4000"}/api/categories`,{headers:{Authorization:`Bearer ${token}`}}).then(r=>r.json()).then(setCategories)},[]);
  return <AdminShell title="Categories"><div className="panel"><div className="panel-header"><div><p className="panel-kicker">Ticket setup</p><h2>Categories</h2></div></div><div className="table-wrap"><table><thead><tr><th>Name</th><th>Priority</th><th>Status</th></tr></thead><tbody>{categories.map(category=><tr key={category.id}><td>{category.name}</td><td>{category.priority||"-"}</td><td>{String(category.status)==="1"?"Active":"Inactive"}</td></tr>)}</tbody></table></div></div></AdminShell>;
}
