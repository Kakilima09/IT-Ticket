"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

function TechIcon({ name, size = 20 }: { name:string; size?:number }) {
  const common = { width:size, height:size, viewBox:"0 0 24 24", fill:"none", stroke:"currentColor", strokeWidth:1.8, strokeLinecap:"round" as const, strokeLinejoin:"round" as const, "aria-hidden":true };
  if (name === "shield") return <svg {...common}><path d="M12 3 4.5 6v5.5c0 4.7 3.2 8 7.5 9.5 4.3-1.5 7.5-4.8 7.5-9.5V6Z"/><path d="m9 12 2 2 4-4"/></svg>;
  if (name === "ticket") return <svg {...common}><path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a3 3 0 0 0 0 6v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a3 3 0 0 0 0-6Z"/><path d="M13 7v10"/></svg>;
  if (name === "mail") return <svg {...common}><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></svg>;
  if (name === "lock") return <svg {...common}><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v3"/></svg>;
  if (name === "eye") return <svg {...common}><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></svg>;
  if (name === "eye-off") return <svg {...common}><path d="m3 3 18 18M10.6 6.2A10.8 10.8 0 0 1 12 6c6 0 9.5 6 9.5 6a16 16 0 0 1-2.1 2.8M6.2 6.2C3.8 7.8 2.5 12 2.5 12s3.5 6 9.5 6c1.1 0 2.1-.2 3-.5"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>;
  return null;
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier:email, password, principal: "employee" })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Login failed");
      localStorage.setItem("it-helpdesk-token", data.token);
      localStorage.setItem("it-helpdesk-user", JSON.stringify(data.user));
      localStorage.setItem("it-helpdesk-principal", "employee");
      if (!remember) sessionStorage.setItem("it-helpdesk-session-only", "true");
      const role = String(data.user?.role ?? "").toLowerCase();
      if (role === "superadmin") router.push("/super-admin-dashboard");
      else if (role === "admin") router.push("/admin-dashboard");
      else if (role === "supervisor") router.push("/supervisor-dashboard");
      else if (role === "agent" || role === "technician") router.push("/technician-dashboard");
      else router.push("/employee-dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-grid">
        <section className="login-visual" aria-label="IT Helpdesk support platform">
          <div className="visual-grid"/>
          <div className="visual-orb orb-one"/>
          <div className="visual-orb orb-two"/>
          <div className="visual-content">
            <div className="login-brand">
              <div className="login-brand-icon"><TechIcon name="ticket" size={24}/></div>
              <div><strong>IT Helpdesk</strong><span>Support Center</span></div>
            </div>
            <div className="system-status"><span/>All systems operational</div>
            <div className="visual-copy">
              <p>Support workspace</p>
              <h1>Resolve faster.<br/><span>Stay connected.</span></h1>
              <div className="visual-ticket">
                <div className="ticket-lines">
                  <strong>Need urgent login assistance?</strong>
                  <span>Contact IT Service Desk at ext. 10061</span>
                  <span>or email itindovisual@indovisual.co.id</span>
                </div>
                <div className="ticket-chip"><span>TI</span><strong>LIVE</strong></div>
              </div>
              <div className="visual-stats">
                <div><strong>24/7</strong><span>Support</span></div>
                <div><strong>&lt; 5m</strong><span>Response</span></div>
                <div><strong>Secure</strong><span>Workspace</span></div>
              </div>
            </div>
          </div>
        </section>

        <section className="login-form-side">
          <div className="mobile-login-brand">
            <div className="login-brand-icon"><TechIcon name="ticket" size={22}/></div>
            <strong>IT Helpdesk</strong>
          </div>
          <form className="modern-login-card" onSubmit={onSubmit}>
            <div className="login-heading">
              <div className="secure-icon"><TechIcon name="shield" size={22}/></div>
              <p>Secure sign in</p>
              <h2>Welcome back</h2>
              <span>Sign in to your employee support workspace.</span>
            </div>

            {error && <div className="login-error" role="alert"><span>!</span>{error}</div>}

            <label className="modern-field">
              <span>Email or Employee ID / NIK</span>
              <div>
                <TechIcon name="mail" size={18}/>
                <input type="text" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@company.com or employee ID" autoComplete="username" required />
              </div>
            </label>

            <label className="modern-field">
              <span>Password</span>
              <div>
                <TechIcon name="lock" size={18}/>
                <input type={showPassword ? "text" : "password"} value={password} onChange={event => setPassword(event.target.value)} placeholder="Enter your password" autoComplete="current-password" required />
                <button type="button" className="password-toggle" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(value => !value)}>
                  <TechIcon name={showPassword ? "eye-off" : "eye"} size={18}/>
                </button>
              </div>
            </label>

            <div className="login-options">
              <label className="remember-option">
                <input type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)} />
                <span><i/></span>
                Remember me
              </label>
              <button type="button" className="forgot-button">Forgot password?</button>
            </div>

            <button className="modern-login-button" type="submit" disabled={loading}>
              {loading ? <><span className="login-spinner"/>Signing in...</> : <>Sign in to workspace <span>→</span></>}
            </button>

            <div className="login-help">
              <TechIcon name="shield" size={15}/>
              <span>Protected by secure authentication</span>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
