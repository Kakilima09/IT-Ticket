"use client";

import { useEffect, useState } from "react";
import AdminShell from "../components/AdminShell";

type Setting = {
  key:string;
  value:string|null;
  updated_at:string|null;
};

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export default function SettingsPage() {
  const [settings,setSettings]=useState<Setting[]>([]);
  const [drafts,setDrafts]=useState<Record<string,string>>({});
  const [isSuperAdmin,setIsSuperAdmin]=useState(false);
  const [loading,setLoading]=useState(true);
  const [savingKey,setSavingKey]=useState("");
  const [error,setError]=useState("");
  const [success,setSuccess]=useState("");

  useEffect(()=>{
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}

    const rawUser=localStorage.getItem("it-helpdesk-user");
    if(rawUser){
      try{
        const user=JSON.parse(rawUser);
        setIsSuperAdmin(String(user.role??"").toLowerCase()==="superadmin");
      }catch{}
    }

    fetch(`${API_URL}/api/settings`,{headers:{Authorization:`Bearer ${token}`}})
      .then(async response=>{
        if(!response.ok) throw new Error("Unable to load settings.");
        return response.json();
      })
      .then((data:Setting[])=>{
        const rows=Array.isArray(data)?data:[];
        setSettings(rows);
        setDrafts(Object.fromEntries(rows.map(setting=>[setting.key,setting.value??""])));
      })
      .catch(cause=>setError(cause instanceof Error?cause.message:"Unable to load settings."))
      .finally(()=>setLoading(false));
  },[]);

  async function saveSetting(setting:Setting) {
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}

    setSavingKey(setting.key);
    setError("");
    setSuccess("");
    try{
      const response=await fetch(`${API_URL}/api/settings`,{
        method:"PATCH",
        headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
        body:JSON.stringify({key:setting.key,value:drafts[setting.key]??""})
      });
      const updated:Setting&{error?:unknown}=await response.json();
      if(!response.ok) throw new Error(typeof updated.error==="string"?updated.error:"Unable to save this setting.");
      setSettings(current=>current.map(item=>item.key===updated.key?updated:item));
      setDrafts(current=>({...current,[updated.key]:updated.value??""}));
      setSuccess(`Saved "${updated.key}".`);
    }catch(cause){
      setError(cause instanceof Error?cause.message:"Unable to save this setting.");
    }finally{
      setSavingKey("");
    }
  }

  return (
    <AdminShell title="Settings">
      <div className="settings-page">
        <div className="role-dashboard-heading">
          <div>
            <p className="eyebrow">System</p>
            <h1>Application settings</h1>
            <p>{isSuperAdmin?"Edit values used by the helpdesk system.":"View helpdesk system settings."}</p>
          </div>
        </div>

        {error&&<div className="dashboard-alert" role="alert">{error}</div>}
        {success&&<div className="dashboard-success" role="status">{success}</div>}

        <section className="role-panel settings-panel">
          <div className="role-panel-heading">
            <div><span>System configuration</span><h2>Settings</h2></div>
            <span className="ticket-list-count">{loading?"Loading…":`${settings.length} ${settings.length===1?"setting":"settings"}`}</span>
          </div>
          <div className="table-wrap">
            <table className="settings-table">
              <thead>
                <tr><th>Key</th><th>Value</th>{isSuperAdmin&&<th>Action</th>}</tr>
              </thead>
              <tbody>
                {settings.map(setting=>(
                  <tr key={setting.key}>
                    <td><strong>{setting.key}</strong></td>
                    <td>
                      {isSuperAdmin
                        ? <input
                            className="settings-value-input"
                            aria-label={`Value for ${setting.key}`}
                            value={drafts[setting.key]??""}
                            onChange={event=>setDrafts(current=>({...current,[setting.key]:event.target.value}))}
                          />
                        : setting.value||"-"}
                    </td>
                    {isSuperAdmin&&<td>
                      <button
                        className="settings-save-button"
                        type="button"
                        disabled={loading||Boolean(savingKey)||(drafts[setting.key]??"") === (setting.value??"")}
                        onClick={()=>void saveSetting(setting)}
                      >
                        {savingKey===setting.key?"Saving…":"Save"}
                      </button>
                    </td>}
                  </tr>
                ))}
                {!loading&&settings.length===0&&(
                  <tr><td className="settings-empty" colSpan={isSuperAdmin?3:2}>No settings are configured.</td></tr>
                )}
              </tbody>
            </table>
            {loading&&<div className="table-loading" aria-label="Loading settings"><span/><span/><span/><span/></div>}
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
