"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import AdminShell from "./AdminShell";

type Summary = {
  total_tickets:number;
  new_tickets:number;
  in_progress_tickets:number;
  on_hold_tickets:number;
  closed_tickets:number;
  critical_tickets:number;
  high_tickets:number;
  user_count?:number;
};

type Ticket = {
  id:number;
  public_id:string;
  subject:string;
  status:string;
  priority:string|null;
  created_at:string;
  category_name:string|null;
};

type WeeklyTicketCount = {week_start:string;count:number};

type RoleDashboardProps = {
  title:string;
  eyebrow:string;
  description:string;
  admin?:boolean;
  technician?:boolean;
  personal?:boolean;
};

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

function formatDate(value:string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en", { month:"short", day:"numeric", year:"numeric" }).format(new Date(value));
}

export default function RoleDashboard({
  title,
  eyebrow,
  description,
  admin = false,
  technician = false,
  personal = false
}:RoleDashboardProps) {
  const [summary,setSummary]=useState<Summary>();
  const [tickets,setTickets]=useState<Ticket[]>([]);
  const [weeklyTicketCounts,setWeeklyTicketCounts]=useState<WeeklyTicketCount[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [name,setName]=useState("there");

  useEffect(()=>{
    const token=localStorage.getItem("it-helpdesk-token");
    if(!token){window.location.href="/login";return;}
    const rawUser=localStorage.getItem("it-helpdesk-user");
    if(rawUser){
      try{
        const user=JSON.parse(rawUser);
        setName(String(user.name||"there").split(" ")[0]);
      }catch{}
    }

    const headers={Authorization:`Bearer ${token}`};
    const requests:Promise<any>[]=[
      fetch(`${API_URL}/api/reports/summary`,{headers}).then(async response=>{
        if(!response.ok) throw new Error("Could not load ticket summary");
        return response.json();
      }),
      fetch(`${API_URL}/api/tickets?limit=8`,{headers}).then(async response=>{
        if(!response.ok) throw new Error("Could not load recent tickets");
        return response.json();
      })
    ];
    if(admin){
      requests.push(fetch(`${API_URL}/api/users`,{headers}).then(async response=>{
        if(!response.ok) throw new Error("Could not load user count");
        return response.json();
      }));
      requests.push(fetch(`${API_URL}/api/reports/recent-tickets`,{headers}).then(async response=>{
        if(!response.ok) throw new Error("Could not load recent ticket activity");
        return response.json();
      }));
    }
    Promise.all(requests)
      .then(([stats,ticketResult,users,recentTickets])=>{
        setSummary({...stats,user_count:Array.isArray(users)?users.length:undefined});
        setTickets(ticketResult.data??[]);
        if(admin)setWeeklyTicketCounts(Array.isArray(recentTickets)?recentTickets:[]);
      })
      .catch(cause=>setError(cause instanceof Error?cause.message:"Dashboard data could not be loaded"))
      .finally(()=>setLoading(false));
  },[admin]);

  const recentTicketChart=useMemo(()=>{
    const counts=new Map(weeklyTicketCounts.map(item=>[item.week_start,Number(item.count)]));
    const today=new Date();
    const currentWeek=new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth(),today.getUTCDate()-((today.getUTCDay()+6)%7)));
    return Array.from({length:8},(_,index)=>{
      const date=new Date(currentWeek.getTime()-(7-index)*7*24*60*60*1000);
      const key=date.toISOString().slice(0,10);
      return {
        date:key,
        label:new Intl.DateTimeFormat("en",{month:"short",day:"numeric",timeZone:"UTC"}).format(date),
        count:counts.get(key)??0
      };
    });
  },[weeklyTicketCounts]);
  const maxRecentTicketCount=Math.max(...recentTicketChart.map(item=>item.count),1);
  const recentTicketChartGeometry=useMemo(()=>{
    const left=48;
    const right=760;
    const top=18;
    const bottom=174;
    const points=recentTicketChart.map((item,index)=>{
      const x=left+(index*(right-left))/(recentTicketChart.length-1);
      const y=bottom-(item.count/maxRecentTicketCount)*(bottom-top);
      return {...item,x,y};
    });
    const linePath=points.map((point,index)=>`${index===0?"M":"L"} ${point.x} ${point.y}`).join(" ");
    const areaPath=`M ${points[0].x} ${bottom} ${points.map(point=>`L ${point.x} ${point.y}`).join(" ")} L ${points[points.length-1].x} ${bottom} Z`;
    const ticks=Array.from(new Set([maxRecentTicketCount,Math.ceil(maxRecentTicketCount/2),0]));
    return {points,linePath,areaPath,left,right,top,bottom,ticks};
  },[recentTicketChart,maxRecentTicketCount]);
  const recentTicketTotal=recentTicketChart.reduce((total,item)=>total+item.count,0);

  const metrics=useMemo(()=>{
    const values=[
      {label:personal?"My tickets":"All tickets",value:summary?.total_tickets??0,caption:personal?"Tickets you created":"In the helpdesk",tone:"blue",icon:"◫",href:"/tickets"},
      {label:"Needs attention",value:(summary?.new_tickets??0)+(summary?.on_hold_tickets??0),caption:"New or on hold",tone:"amber",icon:"◷",href:"/tickets?status=attention"},
      {label:"In progress",value:summary?.in_progress_tickets??0,caption:"Being worked on",tone:"violet",icon:"↗",href:"/tickets?status=Inprogress"},
      {label:"Resolved",value:summary?.closed_tickets??0,caption:"Successfully closed",tone:"green",icon:"✓",href:"/tickets?status=Closed"}
    ];
    if(admin) values.push({label:"Active users",value:summary?.user_count??0,caption:"Employee accounts",tone:"blue",icon:"♙",href:"/users"});
    return values;
  },[summary,admin,personal]);

  const statuses=[
    {label:"New",value:summary?.new_tickets??0,tone:"amber"},
    {label:"In progress",value:summary?.in_progress_tickets??0,tone:"blue"},
    {label:"On hold",value:summary?.on_hold_tickets??0,tone:"violet"},
    {label:"Closed",value:summary?.closed_tickets??0,tone:"green"}
  ];
  const maxStatus=Math.max(...statuses.map(status=>status.value),1);
  const actions=admin
    ? [
      {title:"Manage users",description:"Review employee accounts",href:"/users",icon:"♙",tone:"blue"},
      {title:"Ticket assignment",description:"Route tickets to technicians",href:"/tickets/assign",icon:"↗",tone:"violet"},
      {title:"Reports",description:"Review ticket performance",href:"/reports",icon:"▥",tone:"green"},
      {title:"System settings",description:"Manage helpdesk settings",href:"/settings",icon:"⚙",tone:"amber"}
    ]
    : technician
      ? [
        {title:"Ticket assignment",description:"View and assign support work",href:"/tickets/assign",icon:"↗",tone:"violet"},
        {title:"All tickets",description:"Find tickets needing attention",href:"/tickets",icon:"◫",tone:"blue"},
        {title:"SLA overview",description:"Review service-level status",href:"/sla",icon:"◷",tone:"amber"}
      ]
      : [
        {title:"View tickets",description:"Track your support requests",href:"/tickets",icon:"◫",tone:"blue"},
        {title:"Create a ticket",description:"Get help with an issue",href:"/tickets/new",icon:"+",tone:"violet"}
      ];

  return (
    <AdminShell title={title}>
      <div className="role-dashboard">
        <div className="role-dashboard-heading">
          <div>
            <p className="eyebrow">{eyebrow}</p>
            <h1>Welcome back, {name}</h1>
            <p>{description}</p>
          </div>
          <div className="role-dashboard-actions">
            <Link className="role-primary-action" href={technician?"/tickets/assign":"/tickets"}>
              {technician?"Review assignments":"View tickets"} <span>→</span>
            </Link>
            <Link className="text-action" href="/profile">Edit profile</Link>
          </div>
        </div>

        {error&&<div className="role-dashboard-error" role="alert">{error}</div>}

        <div className={`role-metrics ${admin?"admin-metrics":""}`}>
          {metrics.map(metric=>(
            <Link className="role-metric-card" href={metric.href} key={metric.label}>
              <div className={`role-metric-icon ${metric.tone}`}>{metric.icon}</div>
              <div className="role-metric-main">
                <span>{metric.label}</span>
                <strong>{loading?<i className="role-skeleton"/>:metric.value.toLocaleString()}</strong>
                <small>{metric.caption}</small>
              </div>
              <span className="role-metric-trend">LIVE</span>
            </Link>
          ))}
        </div>

        <div className="role-dashboard-columns">
          <section className="role-panel role-recent-panel">
            <div className="role-panel-heading">
              <div><span>{admin?"Ticket volume · last 8 weeks":"Latest activity"}</span><h2>Recent tickets</h2></div>
              <Link href="/tickets">View all <b>→</b></Link>
            </div>
            {admin?loading?(
              <div className="role-ticket-skeleton"><i/><i/><i/><i/></div>
            ):(
              <div className="recent-ticket-chart">
                <div className="recent-ticket-chart-summary">
                  <span>Weekly ticket activity</span>
                  <strong>{recentTicketTotal}<small>tickets in period</small></strong>
                </div>
                <svg className="recent-ticket-chart-svg" viewBox="0 0 800 236" role="img" aria-label={`Recent ticket volume over 8 weeks. ${recentTicketChart.map(item=>`${item.label}: ${item.count}`).join(", ")}`}>
                  <defs>
                    <linearGradient id="recent-ticket-gradient" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor="#6875e4" stopOpacity=".3"/>
                      <stop offset="100%" stopColor="#6875e4" stopOpacity=".015"/>
                    </linearGradient>
                  </defs>
                  {recentTicketChartGeometry.ticks.map(value=>{
                    const y=recentTicketChartGeometry.bottom-(value/maxRecentTicketCount)*(recentTicketChartGeometry.bottom-recentTicketChartGeometry.top);
                    return <g key={value}>
                      <line className="recent-ticket-chart-gridline" x1={recentTicketChartGeometry.left} x2={recentTicketChartGeometry.right} y1={y} y2={y}/>
                      <text className="recent-ticket-chart-y-label" x="36" y={y+4}>{value}</text>
                    </g>;
                  })}
                  <path className="recent-ticket-chart-area" d={recentTicketChartGeometry.areaPath}/>
                  <path className="recent-ticket-chart-line" d={recentTicketChartGeometry.linePath}/>
                  {recentTicketChartGeometry.points.map(point=><g key={point.date}>
                    <circle className="recent-ticket-chart-point" cx={point.x} cy={point.y} r="5">
                      <title>{point.count} tickets · week of {point.label}</title>
                    </circle>
                    <text className="recent-ticket-chart-x-label" x={point.x} y="216">{point.label}</text>
                  </g>)}
                </svg>
              </div>
            ):loading?(
              <div className="role-ticket-skeleton"><i/><i/><i/><i/></div>
            ):tickets.length?(
              <div className="role-ticket-list">
                {tickets.map((ticket,index)=>(
                  <Link className="role-ticket-row" href={`/tickets/${ticket.public_id}`} key={ticket.id}>
                    <span className={`role-ticket-index index-${index%4}`}>{ticket.public_id.slice(-2)}</span>
                    <span className="role-ticket-info">
                      <strong>{ticket.subject}</strong>
                      <small>{ticket.public_id} <i/> {ticket.category_name??"General"} <i/> {formatDate(ticket.created_at)}</small>
                    </span>
                    <span className={`role-priority priority-${(ticket.priority??"medium").toLowerCase()}`}>{ticket.priority??"Medium"}</span>
                    <span className={`role-status status-${ticket.status.toLowerCase().replace(/[^a-z]/g,"-")}`}>{ticket.status}</span>
                    <span className="role-ticket-arrow">↗</span>
                  </Link>
                ))}
              </div>
            ):(
              <div className="role-empty-state"><span>◫</span><strong>No tickets yet</strong><small>New ticket activity will appear here.</small></div>
            )}
          </section>

          <aside className="role-side-stack">
            <section className="role-panel role-status-panel">
              <div className="role-panel-heading"><div><span>At a glance</span><h2>Ticket workload</h2></div></div>
              <div className="role-status-list">
                {statuses.map(status=>(
                  <div className="role-status-item" key={status.label}>
                    <div><span><i className={`dot-${status.tone}`}/>{status.label}</span><strong>{loading?"—":status.value}</strong></div>
                    <div className="role-status-track"><i className={`bar-${status.tone}`} style={{width:`${(status.value/maxStatus)*100}%`}}/></div>
                  </div>
                ))}
              </div>
              <div className="role-workload-total"><span>Total tracked tickets</span><strong>{loading?"—":(summary?.total_tickets??0).toLocaleString()}</strong></div>
            </section>
            <section className="role-panel role-quick-panel">
              <div className="role-panel-heading"><div><span>Shortcuts</span><h2>Quick actions</h2></div></div>
              <div className="role-action-list">
                {actions.map(action=>(
                  <Link href={action.href} className="role-action-link" key={action.title}>
                    <span className={`role-action-icon ${action.tone}`}>{action.icon}</span>
                    <span><strong>{action.title}</strong><small>{action.description}</small></span>
                    <b>→</b>
                  </Link>
                ))}
              </div>
            </section>
          </aside>
        </div>
      </div>
    </AdminShell>
  );
}
