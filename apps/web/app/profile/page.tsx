"use client";

import { FormEvent, useEffect, useState } from "react";
import AdminShell from "../components/AdminShell";

type Profile = {
  id:number;
  firstname:string;
  lastname:string;
  name:string;
  email:string;
  role:string;
};

const API_URL=process.env.NEXT_PUBLIC_API_URL??"http://localhost:4000";

export default function ProfilePage() {
  const [profile,setProfile]=useState<Profile>();
  const [firstname,setFirstname]=useState("");
  const [lastname,setLastname]=useState("");
  const [email,setEmail]=useState("");
  const [currentPassword,setCurrentPassword]=useState("");
  const [newPassword,setNewPassword]=useState("");
  const [confirmPassword,setConfirmPassword]=useState("");
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [success,setSuccess]=useState("");

  useEffect(()=>{
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    fetch(`${API_URL}/api/me`,{headers:{Authorization:`Bearer ${token}`}})
      .then(async response=>{
        const data=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(typeof data.error==="string"?data.error:"Unable to load profile.");
        if(data.principal!=="employee")throw new Error("Profile editing is available for employee accounts.");
        setProfile(data);
        setFirstname(data.firstname??"");
        setLastname(data.lastname??"");
        setEmail(data.email??"");
      })
      .catch(cause=>setError(cause instanceof Error?cause.message:"Unable to load profile."))
      .finally(()=>setLoading(false));
  },[]);

  async function saveProfile(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    if(newPassword!==confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response=await fetch(`${API_URL}/api/me`,{
        method:"PUT",
        headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
        body:JSON.stringify({
          firstname,
          lastname,
          email,
          current_password:currentPassword,
          new_password:newPassword
        })
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(typeof data.error==="string"?data.error:"Unable to update profile.");
      localStorage.setItem("it-helpdesk-token",data.token);
      localStorage.setItem("it-helpdesk-user",JSON.stringify(data.user));
      setProfile(data.user);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccess("Profile updated successfully.");
      window.dispatchEvent(new CustomEvent("it-helpdesk-profile-updated",{detail:{name:data.user.name}}));
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"Unable to update profile.");
    } finally {
      setSaving(false);
    }
  }

  return <AdminShell title="My Profile">
    <div className="management-page profile-page">
      <div className="role-dashboard-heading">
        <div><p className="eyebrow">Account</p><h1>Edit profile</h1><p>Update your name, email, or password.</p></div>
      </div>
      {error&&<div className="dashboard-alert" role="alert">{error}</div>}
      {success&&<div className="dashboard-success" role="status">{success}</div>}
      <section className="panel profile-panel">
        <div className="panel-header"><div><p className="panel-kicker">Personal details</p><h2>{profile?.role??"Profile"}</h2></div></div>
        {loading?<div className="table-loading" aria-label="Loading profile"><span/><span/><span/><span/></div>:profile&&
          <form className="management-form profile-form" onSubmit={saveProfile}>
            <label><span>First name</span><input value={firstname} onChange={event=>setFirstname(event.target.value)} maxLength={255} required/></label>
            <label><span>Last name</span><input value={lastname} onChange={event=>setLastname(event.target.value)} maxLength={255}/></label>
            <label><span>Email</span><input type="email" autoComplete="email" value={email} onChange={event=>setEmail(event.target.value)} maxLength={255} required/></label>
            <div className="profile-password-divider"><strong>Change password</strong><span>Leave new password empty to keep your current password.</span></div>
            <label><span>Current password</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={event=>setCurrentPassword(event.target.value)} required/></label>
            <label><span>New password</span><input type="password" autoComplete="new-password" value={newPassword} onChange={event=>setNewPassword(event.target.value)} minLength={newPassword?8:undefined}/></label>
            <label><span>Confirm new password</span><input type="password" autoComplete="new-password" value={confirmPassword} onChange={event=>setConfirmPassword(event.target.value)} minLength={confirmPassword?8:undefined}/></label>
            <div className="management-form-actions"><button type="submit" disabled={saving}>{saving?"Saving…":"Save profile"}</button></div>
          </form>
        }
      </section>
    </div>
  </AdminShell>;
}
