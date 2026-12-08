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
  const [testRecipient,setTestRecipient]=useState("");
  const [testingEmail,setTestingEmail]=useState(false);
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
        const data=await response.json().catch(()=>({}));
        if(!response.ok) throw new Error(typeof data.error==="string"?data.error:"Unable to load settings.");
        return data;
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

  async function testEmail() {
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    setTestingEmail(true);
    setError("");
    setSuccess("");
    try {
      const response=await fetch(`${API_URL}/api/settings/test-email`,{
        method:"POST",
        headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
        body:JSON.stringify({recipient:testRecipient})
      });
      const data=await response.json();
      if(!response.ok) throw new Error(typeof data.error==="string"?data.error:"Unable to send test email.");
      setSuccess("Test email sent successfully.");
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"Unable to send test email.");
    } finally {
      setTestingEmail(false);
    }
  }

  const mailKeys=[
    "mail_enabled","mail_host","mail_port","mail_secure","mail_username","mail_password","mail_from_address","mail_from_name"
  ];
  const templateKeys=["email_template_subject","email_template_body"];
  const mailSettings=settings.filter(setting=>mailKeys.includes(setting.key));
  const templateSettings=settings.filter(setting=>templateKeys.includes(setting.key));
  const otherSettings=settings.filter(setting=>!mailKeys.includes(setting.key)&&!templateKeys.includes(setting.key));

  function getSetting(key:string) {
    return settings.find(setting=>setting.key===key);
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

        {!loading&&mailSettings.length>0&&(
          <section className="role-panel settings-panel">
            <div className="role-panel-heading">
              <div><span>Email notification</span><h2>SMTP settings</h2></div>
            </div>
            <div className="email-settings-grid">
              {mailKeys.map(key=>{
                const setting=getSetting(key);
                if(!setting)return null;
                const isEnabled=key==="mail_enabled";
                const isSecure=key==="mail_secure";
                const isPassword=key==="mail_password";
                return <label key={key}>
                  <span>{key.replace(/^mail_/,"").replace(/_/g," ")}</span>
                  {(isEnabled||isSecure)?(
                    <select
                      value={drafts[key]??"0"}
                      disabled={!isSuperAdmin}
                      onChange={event=>setDrafts(current=>({...current,[key]:event.target.value}))}
                    >
                      <option value="1">Enabled</option><option value="0">Disabled</option>
                    </select>
                  ):(
                    <input
                      type={isPassword?"password":key==="mail_port"?"number":"text"}
                      value={drafts[key]??""}
                      disabled={!isSuperAdmin}
                      onChange={event=>setDrafts(current=>({...current,[key]:event.target.value}))}
                    />
                  )}
                  {isSuperAdmin&&<button
                    type="button"
                    className="settings-save-button"
                    disabled={Boolean(savingKey)||(drafts[key]??"")===(setting.value??"")}
                    onClick={()=>void saveSetting(setting)}
                  >{savingKey===key?"Saving…":"Save"}</button>}
                </label>;
              })}
            </div>
            {isSuperAdmin&&<div className="email-test-row">
              <label><span>Test recipient</span><input type="email" value={testRecipient} onChange={event=>setTestRecipient(event.target.value)} placeholder="user@example.com"/></label>
              <button type="button" className="settings-save-button" disabled={testingEmail||!testRecipient} onClick={()=>void testEmail()}>{testingEmail?"Sending…":"Send test email"}</button>
            </div>}
          </section>
        )}

        {!loading&&templateSettings.length>0&&(
          <section className="role-panel settings-panel">
            <div className="role-panel-heading"><div><span>Email notification</span><h2>Email template</h2></div></div>
            <div className="email-template-form">
              {templateKeys.map(key=>{
                const setting=getSetting(key);
                if(!setting)return null;
                const isBody=key==="email_template_body";
                return <label key={key}>
                  <span>{isBody?"HTML template":"Subject template"}</span>
                  {isBody?<textarea value={drafts[key]??""} disabled={!isSuperAdmin} onChange={event=>setDrafts(current=>({...current,[key]:event.target.value}))}/>:<input value={drafts[key]??""} disabled={!isSuperAdmin} onChange={event=>setDrafts(current=>({...current,[key]:event.target.value}))}/>}
                  {isSuperAdmin&&<button type="button" className="settings-save-button" disabled={Boolean(savingKey)||(drafts[key]??"")===(setting.value??"")} onClick={()=>void saveSetting(setting)}>{savingKey===key?"Saving…":"Save"}</button>}
                </label>;
              })}
              <p className="email-template-help">Available variables: <code>{"{{name}}"}</code>, <code>{"{{ticket_id}}"}</code>, <code>{"{{subject}}"}</code>, <code>{"{{status}}"}</code>, <code>{"{{message}}"}</code>, <code>{"{{closed_help}}"}</code> (only shown for closed tickets). The Divisi IT signature and Indovisual logo are included automatically.</p>
            </div>
          </section>
        )}

        <section className="role-panel settings-panel">
          <div className="role-panel-heading">
            <div><span>System configuration</span><h2>Settings</h2></div>
            <span className="ticket-list-count">{loading?"Loading…":`${otherSettings.length} ${otherSettings.length===1?"setting":"settings"}`}</span>
          </div>
          <div className="table-wrap">
            <table className="settings-table">
              <thead>
                <tr><th>Key</th><th>Value</th>{isSuperAdmin&&<th>Action</th>}</tr>
              </thead>
              <tbody>
                {otherSettings.map(setting=>(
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
                {!loading&&otherSettings.length===0&&(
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
