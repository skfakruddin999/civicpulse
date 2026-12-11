import React, { useEffect, useMemo, useState } from "react";
import {
  Activity, ArrowDownRight, ArrowRight, Bell, Check, CheckCircle2, ChevronDown,
  ChevronLeft, ChevronRight, CircleHelp, Clock3, Construction, Droplets,
  Eye, FileCheck2, Filter, Flag, Gauge, Globe2, LayoutDashboard, Lightbulb,
  ListFilter, LogOut, MapPin, Menu, MessageCircle, MoreHorizontal, Plus,
  Search, ShieldCheck, Sparkles, ThumbsUp, Trash2, TrendingUp, UploadCloud,
  Users, Waves, X, Building2, Camera, ClipboardList, CircleAlert, Map as MapIcon
} from "lucide-react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import { categories, departments, seedIssues } from "./data";
import { auth, db, storage, firebaseEnabled } from "./firebase";
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut,
  onAuthStateChanged
} from "firebase/auth";
import {
  addDoc, collection, doc, getDocs, onSnapshot, orderBy, query, updateDoc,
  serverTimestamp, setDoc
} from "firebase/firestore";
import { ref, uploadString, getDownloadURL } from "firebase/storage";

const iconMap = { roads: Construction, sanitation: Trash2, streetlights: Lightbulb, water: Droplets, drainage: Waves, "public-space": Building2 };
const statusLabels = {
  submitted: "Submitted", under_review: "Under review", assigned: "Assigned",
  in_progress: "In progress", awaiting_verification: "Awaiting verification",
  verified_resolved: "Verified resolved", reopened: "Reopened", rejected: "Declined"
};
const statusTone = {
  submitted: "blue", under_review: "amber", assigned: "violet", in_progress: "blue",
  awaiting_verification: "amber", verified_resolved: "green", reopened: "rose", rejected: "gray"
};
const fmtDate = (t) => new Date(t || Date.now()).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const timeAgo = (t) => {
  const h = Math.max(1, Math.floor((Date.now() - t) / 3600000));
  return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
};
const scoreIssue = (s, risk, affected, createdAt) => {
  const waiting = Math.min(5, Math.max(1, (Date.now() - createdAt) / 86400000));
  return Number((0.35 * s + 0.25 * risk + 0.20 * affected + 0.20 * waiting).toFixed(1));
};
const makeId = () => `CP-${Math.floor(1000 + Math.random() * 8999)}`;
const loadLocal = () => {
  try { const v = localStorage.getItem("civicpulse_issues"); return v ? JSON.parse(v) : seedIssues; }
  catch { return seedIssues; }
};

function App() {
  const [issues, setIssues] = useState(loadLocal);
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem("civicpulse_user")) || { uid: "citizen", name: "Aarav Mehta", email: "aarav@example.com", role: "citizen" }; }
    catch { return { uid: "citizen", name: "Aarav Mehta", email: "aarav@example.com", role: "citizen" }; }
  });
  const [page, setPage] = useState("overview");
  const [selected, setSelected] = useState(null);
  const [modal, setModal] = useState("");
  const [queryText, setQueryText] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [toast, setToast] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [authBusy, setAuthBusy] = useState(false);
  const [notifications, setNotifications] = useState([
    { id: 1, text: "Your report CP-1048 is now in progress.", at: Date.now() - 3600000, read: false },
    { id: 2, text: "A repair is awaiting your verification.", at: Date.now() - 7200000, read: false }
  ]);

  useEffect(() => {
    localStorage.setItem("civicpulse_issues", JSON.stringify(issues));
  }, [issues]);
  useEffect(() => {
    localStorage.setItem("civicpulse_user", JSON.stringify(user));
  }, [user]);
  useEffect(() => {
    if (!firebaseEnabled) return;
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) return;
      const snap = await getDocs(collection(db, "users"));
      const found = snap.docs.map(d => d.data()).find(u => u.uid === fbUser.uid);
      setUser({ uid: fbUser.uid, name: found?.name || fbUser.displayName || fbUser.email.split("@")[0], email: fbUser.email, role: found?.role || "citizen" });
    });
    return unsub;
  }, []);
  useEffect(() => {
    if (!firebaseEnabled) return;
    const unsub = onSnapshot(query(collection(db, "issues"), orderBy("createdAt", "desc")), snap => {
      setIssues(snap.docs.map(d => ({ id: d.id, ...d.data(), createdAt: d.data().createdAt?.toMillis?.() || Date.now(), updatedAt: d.data().updatedAt?.toMillis?.() || Date.now() })));
    });
    return unsub;
  }, []);

  const isAdmin = user.role === "admin";
  const myIssues = issues.filter(i => i.reporterId === user.uid);
  const visibleIssues = useMemo(() => issues.filter(i => {
    const matchText = `${i.title} ${i.description} ${i.area} ${i.id}`.toLowerCase().includes(queryText.toLowerCase());
    return matchText && (categoryFilter === "all" || i.category === categoryFilter) && (statusFilter === "all" || i.status === statusFilter);
  }).sort((a,b) => b.priorityScore - a.priorityScore), [issues, queryText, categoryFilter, statusFilter]);
  const stats = {
    total: issues.length,
    active: issues.filter(i => !["verified_resolved", "rejected"].includes(i.status)).length,
    progress: issues.filter(i => i.status === "in_progress").length,
    verified: issues.filter(i => i.status === "verified_resolved").length
  };

  const notify = (text) => {
    setToast(text);
    setTimeout(() => setToast(""), 3200);
    setNotifications(n => [{ id: Date.now(), text, at: Date.now(), read: false }, ...n]);
  };

  const persistIssue = async (issue) => {
    if (firebaseEnabled) {
      const { id, ...data } = issue;
      await setDoc(doc(db, "issues", id), { ...data, updatedAt: serverTimestamp() }, { merge: true });
    }
  };

  const addIssue = async (form) => {
    const createdAt = Date.now();
    const issue = {
      id: makeId(), ...form, reporterId: user.uid, reporterName: user.name,
      status: "submitted", department: departments.find(d => d.category === form.category)?.name || "Public Works",
      priorityScore: scoreIssue(form.severity, form.safetyRisk, form.affectedLevel, createdAt),
      supportCount: 0, createdAt, updatedAt: createdAt, verificationStatus: "not_started",
      updates: [{ status: "submitted", message: "Issue reported by a resident.", at: createdAt }]
    };
    if (firebaseEnabled) {
      let photo = form.photo || "";
      if (photo.startsWith("data:")) {
        const r = ref(storage, `issues/${issue.id}/report.jpg`);
        await uploadString(r, photo, "data_url");
        photo = await getDownloadURL(r);
      }
      const saved = { ...issue, photo, createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
      await setDoc(doc(db, "issues", issue.id), saved);
    }
    setIssues(prev => [issue, ...prev]);
    notify(`Your report ${issue.id} has been submitted.`);
    setPage("my-issues");
    setModal("");
  };

  const changeStatus = async (issue, status, message, extra = {}) => {
    const update = { status, message, at: Date.now() };
    const next = { ...issue, ...extra, status, updatedAt: Date.now(), updates: [...(issue.updates || []), update] };
    if (firebaseEnabled) {
      let uploaded = {};
      if (extra.afterPhoto?.startsWith("data:")) {
        const r = ref(storage, `issues/${issue.id}/after-${Date.now()}.jpg`);
        await uploadString(r, extra.afterPhoto, "data_url");
        uploaded.afterPhoto = await getDownloadURL(r);
      }
      await updateDoc(doc(db, "issues", issue.id), { ...next, ...uploaded, updatedAt: serverTimestamp() });
    }
    setIssues(prev => prev.map(i => i.id === issue.id ? next : i));
    notify(`${issue.id}: ${statusLabels[status] || status}`);
    setSelected(next);
  };

  const supportIssue = async (issue) => {
    if ((issue.voters || []).includes(user.uid)) return notify("You have already supported this issue.");
    const next = { ...issue, supportCount: (issue.supportCount || 0) + 1, voters: [...(issue.voters || []), user.uid] };
    setIssues(prev => prev.map(i => i.id === issue.id ? next : i));
    await persistIssue(next);
    notify("Your support has been added.");
  };

  const verifyIssue = async (issue, verified) => {
    if (verified) {
      await changeStatus(issue, "verified_resolved", "Citizen confirmed that the repair is complete.", { verificationStatus: "verified", verifiedAt: Date.now() });
    } else {
      await changeStatus(issue, "reopened", "Citizen reported that the problem still exists.", { verificationStatus: "rejected" });
    }
  };

  const signIn = async (email, password, name, role) => {
    setAuthBusy(true);
    try {
      if (firebaseEnabled) {
        let credential;
        if (authMode === "register") credential = await createUserWithEmailAndPassword(auth, email, password);
        else credential = await signInWithEmailAndPassword(auth, email, password);
        const uid = credential.user.uid;
        const profile = { uid, name: name || email.split("@")[0], email, role: "citizen", createdAt: Date.now() };
        await setDoc(doc(db, "users", uid), profile, { merge: true });
        setUser({ ...profile, role: "citizen" });
      } else {
        setUser({ uid: email.toLowerCase(), name: name || email.split("@")[0], email, role: role || "citizen" });
      }
      setModal("");
      notify("Welcome to CivicPulse.");
    } catch (e) { notify(e.message || "Unable to sign in."); }
    finally { setAuthBusy(false); }
  };

  const logout = async () => {
    if (firebaseEnabled) await signOut(auth);
    setUser({ uid: "guest", name: "Guest", email: "", role: "citizen" });
    notify("You have signed out.");
  };

  const switchDemoRole = (role) => {
    setUser(role === "admin"
      ? { uid: "demo-admin", name: "Jordan Lee", email: "admin@civicpulse.demo", role: "admin" }
      : { uid: "citizen", name: "Aarav Mehta", email: "aarav@example.com", role: "citizen" });
    setPage(role === "admin" ? "admin" : "overview");
    notify(`Switched to ${role} demo view.`);
  };

  const openIssue = (issue) => { setSelected(issue); setPage("issue"); };
  const nav = [
    { group: "Workspace", items: [
      { id: "overview", label: "Overview", icon: LayoutDashboard },
      { id: "map", label: "Explore map", icon: MapIcon },
      { id: "issues", label: "All reports", icon: ClipboardList },
      { id: "my-issues", label: "My reports", icon: FileCheck2, citizenOnly: true }
    ]},
    { group: "Manage", items: [
      { id: "admin", label: "Admin dashboard", icon: Gauge, adminOnly: true },
      { id: "analytics", label: "Insights", icon: TrendingUp }
    ]}
  ];

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
        <div className="brand"><div className="brand-mark"><Activity size={19}/></div><span>civic<span className="brand-light">pulse</span></span></div>
        <div className="workspace-switch"><div className="workspace-dot"/> <span>Neighborhood workspace</span><ChevronDown size={14}/></div>
        <div className="side-label">MENU</div>
        {nav.map(group => <div key={group.group} className="nav-group">
          <div className="nav-heading">{group.group}</div>
          {group.items.filter(x => (!x.adminOnly || isAdmin) && (!x.citizenOnly || !isAdmin)).map(item => {
            const Icon = item.icon;
            return <button key={item.id} className={`nav-item ${page === item.id ? "active" : ""}`} onClick={() => {setPage(item.id);setMobileNav(false);}}>
              <Icon size={17}/><span>{item.label}</span>{item.id === "my-issues" && <span className="nav-count">{myIssues.length}</span>}
            </button>;
          })}
        </div>)}
        <div className="sidebar-bottom">
          <div className="help-card"><div className="help-icon"><CircleHelp size={17}/></div><b>Need a hand?</b><p>Explore the quick guide to CivicPulse.</p><button onClick={() => setModal("help")}>Open guide <ArrowRight size={13}/></button></div>
          <div className="profile-row">
            <div className="avatar">{user.name?.split(" ").map(x=>x[0]).join("").slice(0,2).toUpperCase() || "G"}</div>
            <div className="profile-copy"><b>{user.name}</b><span>{isAdmin ? "Administrator" : "Community member"}</span></div>
            <button className="icon-btn subtle" title="Sign out" onClick={logout}><LogOut size={16}/></button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button className="icon-btn mobile-menu" onClick={() => setMobileNav(!mobileNav)}><Menu/></button>
          <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14}/><b>{pageTitle(page)}</b></div>
          <div className="top-actions">
            <div className="demo-switch"><span className="live-dot"/> Demo mode <button onClick={() => switchDemoRole(isAdmin ? "citizen" : "admin")}>{isAdmin ? "Citizen view" : "Admin view"}</button></div>
            <button className="icon-btn notification-btn" onClick={() => setModal("notifications")}><Bell size={18}/>{notifications.some(n=>!n.read)&&<i/>}</button>
            <button className="top-avatar" onClick={() => setModal("profile")}>{user.name?.[0] || "G"}</button>
          </div>
        </header>

        <div className="content">
          {page === "overview" && <Overview issues={issues} stats={stats} onReport={() => setModal("report")} onOpen={openIssue} onNavigate={setPage} />}
          {page === "issues" && <IssuesPage issues={visibleIssues} queryText={queryText} setQueryText={setQueryText} categoryFilter={categoryFilter} setCategoryFilter={setCategoryFilter} statusFilter={statusFilter} setStatusFilter={setStatusFilter} onOpen={openIssue} />}
          {page === "my-issues" && <IssuesPage issues={myIssues} onOpen={openIssue} mine />}
          {page === "map" && <MapPage issues={issues} onOpen={openIssue}/>}
          {page === "issue" && selected && <IssueDetail issue={issues.find(i=>i.id===selected.id)||selected} user={user} isAdmin={isAdmin} onBack={() => setPage("issues")} onSupport={supportIssue} onStatus={changeStatus} onVerify={verifyIssue} notify={notify}/>}
          {page === "admin" && <AdminPage issues={issues} onOpen={openIssue} onStatus={changeStatus}/>}
          {page === "analytics" && <AnalyticsPage issues={issues} stats={stats}/>}
        </div>
      </main>

      {modal === "report" && <ReportModal onClose={() => setModal("")} onSubmit={addIssue} notify={notify}/>}
      {modal === "notifications" && <NotificationsModal items={notifications} onClose={() => setModal("")} onRead={() => setNotifications(n=>n.map(x=>({...x,read:true})))}/>}
      {modal === "profile" && <ProfileModal user={user} onClose={() => setModal("")} onRole={switchDemoRole} onLogout={logout} onSignIn={() => { setAuthMode("login"); setModal("login"); }}/>}
      {modal === "help" && <HelpModal onClose={() => setModal("")}/>}
      {modal === "login" && <AuthModal mode={authMode} setMode={setAuthMode} busy={authBusy} onClose={() => setModal("")} onSubmit={signIn} onDemo={switchDemoRole}/>}
      {toast && <div className="toast"><CheckCircle2 size={17}/>{toast}</div>}
      <button className="floating-report" onClick={() => setModal("report")}><Plus size={19}/><span>Report an issue</span></button>
    </div>
  );
}

function pageTitle(p) {
  return ({ overview:"Overview", map:"Explore map", issues:"All reports", "my-issues":"My reports", issue:"Issue details", admin:"Admin dashboard", analytics:"Insights" })[p] || "Overview";
}
function SectionTitle({eyebrow,title,description,action}) {
  return <div className="section-title"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>{description&&<p>{description}</p>}</div>{action}</div>;
}
function StatCard({label,value,change,icon:Icon,tone="blue"}) {
  return <div className="stat-card"><div className={`stat-icon ${tone}`}><Icon size={19}/></div><div className="stat-meta"><span>{label}</span><strong>{value}</strong><small>{change}</small></div><ArrowDownRight className="stat-arrow" size={17}/></div>;
}
function StatusBadge({status}) { return <span className={`status-badge ${statusTone[status]||"gray"}`}><i/>{statusLabels[status]||status}</span>; }
function IssueCard({issue,onOpen,compact=false}) {
  const Icon = iconMap[issue.category] || Flag;
  return <button className={`issue-card ${compact?"compact":""}`} onClick={()=>onOpen(issue)}>
    <div className="issue-card-top"><div className={`category-icon ${issue.category}`}><Icon size={17}/></div><StatusBadge status={issue.status}/></div>
    <div className="issue-card-body"><h3>{issue.title}</h3><p>{issue.description}</p></div>
    <div className="issue-card-meta"><span><MapPin size={13}/>{issue.area}</span><span><Clock3 size={13}/>{timeAgo(issue.createdAt)}</span></div>
    <div className="issue-card-bottom"><span className="issue-id">{issue.id}</span><span className="support-mini"><ThumbsUp size={13}/>{issue.supportCount||0} supporting</span><span className="priority-pill">P {issue.priorityScore}</span></div>
  </button>;
}
function Overview({issues,stats,onReport,onOpen,onNavigate}) {
  const urgent = [...issues].sort((a,b)=>b.priorityScore-a.priorityScore).slice(0,3);
  return <div className="page-enter">
    <div className="hero-panel">
      <div className="hero-copy"><div className="hero-kicker"><span className="live-dot"/> COMMUNITY PULSE · LIVE OVERVIEW</div><h1>Your neighborhood,<br/><em>in focus.</em></h1><p>Small actions create better places. See what needs attention, make a report, and follow every step toward a fix.</p><div className="hero-actions"><button className="btn-primary" onClick={onReport}><Plus size={17}/> Report an issue</button><button className="btn-quiet" onClick={()=>onNavigate("map")}>Explore the map <ArrowRight size={16}/></button></div></div>
      <div className="hero-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="hero-pin"><MapPin size={28}/></div><div className="float-card fc-one"><span className="float-dot green"/> <b>{stats.verified} verified fixes</b><small>Community confirmed</small></div><div className="float-card fc-two"><span className="float-dot amber"/> <b>{stats.active} active reports</b><small>Being taken care of</small></div><div className="hero-glow"/></div>
    </div>
    <div className="stat-grid">
      <StatCard label="Total reports" value={stats.total} change="Across this community" icon={ClipboardList}/>
      <StatCard label="Needs attention" value={stats.active} change="Open and active" icon={CircleAlert} tone="amber"/>
      <StatCard label="In progress" value={stats.progress} change="Work underway" icon={Activity} tone="violet"/>
      <StatCard label="Verified fixes" value={stats.verified} change="Confirmed by residents" icon={ShieldCheck} tone="green"/>
    </div>
    <div className="section-head"><div><div className="eyebrow">PRIORITY QUEUE</div><h2>Where attention matters most.</h2><p>Issues surfaced by severity, safety and community impact.</p></div><button className="text-link" onClick={()=>onNavigate("issues")}>View all reports <ArrowRight size={15}/></button></div>
    <div className="issue-grid">{urgent.map(i=><IssueCard key={i.id} issue={i} onOpen={onOpen}/>)}</div>
    <div className="bottom-feature"><div className="feature-symbol"><ShieldCheck size={22}/></div><div><b>Progress deserves proof.</b><p>Every repair can be documented, and every resident can help confirm the result.</p></div><button className="btn-outline" onClick={()=>onNavigate("analytics")}>See community insights <ArrowRight size={15}/></button></div>
  </div>;
}
function IssuesPage({issues,queryText="",setQueryText=()=>{},categoryFilter="all",setCategoryFilter=()=>{},statusFilter="all",setStatusFilter=()=>{},onOpen,mine=false}) {
  return <div className="page-enter">
    <SectionTitle eyebrow={mine?"YOUR ACTIVITY":"COMMUNITY FEED"} title={mine?"Your reports.":"Every report, in view."} description={mine?"Follow the issues you have raised and see what happens next.":"Explore local reports and support the issues that need attention."} action={<span className="count-chip">{issues.length} reports</span>}/>
    {!mine&&<div className="filter-bar"><div className="search-field"><Search size={16}/><input value={queryText} onChange={e=>setQueryText(e.target.value)} placeholder="Search reports, locations, IDs..."/></div><select value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}><option value="all">All categories</option>{categories.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select><select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="all">All statuses</option>{Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>}
    {issues.length?<div className="issue-grid">{issues.map(i=><IssueCard key={i.id} issue={i} onOpen={onOpen}/>)}</div>:<EmptyState title="Nothing here just yet" text="Try changing your filters or report the first issue in your area."/>}
  </div>;
}
function MapPage({issues,onOpen}) {
  const [filter,setFilter]=useState("all");
  const shown=issues.filter(i=>filter==="all"||i.status===filter);
  const center=[17.385,78.486];
  return <div className="page-enter">
    <SectionTitle eyebrow="LOCAL PICTURE" title="The neighborhood map." description="A clearer view of what is happening around your community." action={<span className="count-chip">{shown.length} mapped issues</span>}/>
    <div className="map-toolbar"><div className="map-legend"><span><i className="legend-dot red"/> High priority</span><span><i className="legend-dot amber"/> In progress</span><span><i className="legend-dot green"/> Resolved</span></div><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All statuses</option>{Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
    <div className="map-frame"><MapContainer center={center} zoom={14} scrollWheelZoom style={{height:"100%",width:"100%"}}><TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>{shown.map(i=><Marker key={i.id} position={[i.lat,i.lng]} icon={makeMarker(i)}><Popup><div className="map-popup"><b>{i.title}</b><span>{i.area}</span><button onClick={()=>onOpen(i)}>View report →</button></div></Popup></Marker>)}</MapContainer></div>
    <div className="map-foot"><MapPin size={15}/> Locations are approximate in this demo. Sensitive reports should use generalized locations.</div>
  </div>;
}
function makeMarker(i) {
  const color=i.status==="verified_resolved"?"#16a36a":i.priorityScore>=4?"#e45c54":"#e4a13c";
  return L.divIcon({className:"custom-marker-wrap",html:`<div style="background:${color};width:18px;height:18px;border:3px solid white;border-radius:50%;box-shadow:0 2px 8px #0003"></div>`,iconSize:[18,18],iconAnchor:[9,9]});
}
function IssueDetail({issue,user,isAdmin,onBack,onSupport,onStatus,onVerify,notify}) {
  const [department,setDepartment]=useState(issue.department||departments[0].name);
  const [note,setNote]=useState("");
  const [afterPhoto,setAfterPhoto]=useState("");
  const [busy,setBusy]=useState(false);
  const hasVoted=(issue.voters||[]).includes(user.uid);
  const update=(status,message,extra={})=>onStatus(issue,status,message,extra);
  const uploadEvidence=async()=>{
    if(!afterPhoto)return notify("Add an after-photo before submitting evidence.");
    setBusy(true);
    try { await update("awaiting_verification","Repair evidence uploaded. Waiting for citizen verification.",{afterPhoto,verificationStatus:"pending",resolvedAt:Date.now()}); }
    finally { setBusy(false); }
  };
  return <div className="page-enter">
    <button className="back-link" onClick={onBack}><ChevronLeft size={16}/> Back to reports</button>
    <div className="detail-layout">
      <div className="detail-main">
        <div className="detail-topline"><span className="issue-id">{issue.id}</span><StatusBadge status={issue.status}/><span className="priority-pill">Priority {issue.priorityScore}/5</span></div>
        <h1 className="detail-title">{issue.title}</h1><p className="detail-description">{issue.description}</p>
        <div className="detail-meta"><span><MapPin size={15}/>{issue.area}</span><span><Clock3 size={15}/>{fmtDate(issue.createdAt)}</span><span><Users size={15}/>{issue.supportCount||0} supporting</span></div>
        <div className="detail-photo">{issue.photo?<img src={issue.photo} alt="Reported issue"/>:<div className="photo-placeholder"><Camera size={27}/><b>Issue photo</b><span>Evidence submitted by the community</span></div>}</div>
        <div className="detail-section"><div className="section-head small"><div><div className="eyebrow">ACTIVITY</div><h2>Every step, accounted for.</h2></div></div><div className="timeline">{(issue.updates||[]).map((u,i)=><div className="timeline-row" key={i}><div className={`timeline-dot ${i===issue.updates.length-1?"current":""}`}/><div><b>{statusLabels[u.status]||u.status}</b><p>{u.message}</p><span>{new Date(u.at).toLocaleString()}</span></div></div>)}</div></div>
        {issue.afterPhoto&&<div className="detail-section"><div className="eyebrow">REPAIR EVIDENCE</div><h2>After the repair.</h2><img className="after-image" src={issue.afterPhoto} alt="After repair evidence"/></div>}
        {issue.status==="awaiting_verification"&&!isAdmin&&issue.reporterId===user.uid&&<div className="verify-panel"><div className="verify-heading"><ShieldCheck size={20}/><div><b>Does the repair look complete?</b><p>Review the submitted evidence and confirm the outcome.</p></div></div><div className="verify-actions"><button className="btn-primary" onClick={()=>onVerify(issue,true)}><Check size={16}/> Yes, it's fixed</button><button className="btn-outline" onClick={()=>onVerify(issue,false)}>Still needs attention</button></div></div>}
      </div>
      <aside className="detail-side">
        <div className="side-panel"><div className="eyebrow">COMMUNITY SUPPORT</div><div className="support-number">{issue.supportCount||0}</div><p>people have supported this report.</p><button className="btn-outline full" disabled={hasVoted} onClick={()=>onSupport(issue)}><ThumbsUp size={15}/>{hasVoted?"You supported this":"Support this issue"}</button></div>
        <div className="side-panel"><div className="eyebrow">REPORT DETAILS</div><div className="detail-field"><span>Category</span><b>{categories.find(c=>c.id===issue.category)?.label||issue.category}</b></div><div className="detail-field"><span>Reported by</span><b>{issue.reporterName||"Community member"}</b></div><div className="detail-field"><span>Department</span><b>{issue.department||"Not assigned"}</b></div><div className="detail-field"><span>Last updated</span><b>{fmtDate(issue.updatedAt)}</b></div></div>
        {isAdmin&&<div className="side-panel admin-controls"><div className="eyebrow">ADMIN CONTROLS</div><label>Assign department</label><select value={department} onChange={e=>setDepartment(e.target.value)}>{departments.map(d=><option key={d.id}>{d.name}</option>)}</select><button className="btn-outline full" onClick={()=>update("assigned",`Assigned to ${department}.`,{department})}>Save assignment</button><label>Update status</label><select value={issue.status} onChange={e=>update(e.target.value,`Status updated to ${statusLabels[e.target.value]}.`)}>{Object.entries(statusLabels).filter(([k])=>!["verified_resolved"].includes(k)).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><label>Repair evidence</label><label className="upload-mini">{afterPhoto?<img src={afterPhoto}/>:<><UploadCloud size={17}/> Add after-photo</>}<input type="file" accept="image/*" onChange={e=>readImage(e.target.files?.[0],setAfterPhoto)}/></label><button className="btn-primary full" disabled={busy} onClick={uploadEvidence}>{busy?"Uploading...":"Submit repair evidence"}</button><label>Admin note</label><textarea value={note} onChange={e=>setNote(e.target.value)} placeholder="Add a progress note..."/><button className="btn-outline full" onClick={()=>{if(note.trim()){update(issue.status,note.trim());setNote("");}}}>Add update</button></div>}
      </aside>
    </div>
  </div>;
}
function AdminPage({issues,onOpen,onStatus}) {
  const [tab,setTab]=useState("active");
  const list=issues.filter(i=>tab==="active"?!["verified_resolved","rejected"].includes(i.status):i.status==="awaiting_verification");
  const counts={active:issues.filter(i=>!["verified_resolved","rejected"].includes(i.status)).length,verify:issues.filter(i=>i.status==="awaiting_verification").length};
  return <div className="page-enter">
    <SectionTitle eyebrow="OPERATIONS" title="Good work starts with clarity." description="Review incoming reports, direct work to the right team, and close the loop with evidence."/>
    <div className="stat-grid three"><StatCard label="Open workload" value={counts.active} change="Needs review or action" icon={ClipboardList}/><StatCard label="Awaiting verification" value={counts.verify} change="Evidence submitted" icon={ShieldCheck} tone="amber"/><StatCard label="Verified resolutions" value={issues.filter(i=>i.status==="verified_resolved").length} change="Confirmed by residents" icon={CheckCircle2} tone="green"/></div>
    <div className="section-head"><div><div className="eyebrow">WORK QUEUE</div><h2>Issues that need a decision.</h2></div><div className="tabs"><button className={tab==="active"?"selected":""} onClick={()=>setTab("active")}>Active ({counts.active})</button><button className={tab==="verify"?"selected":""} onClick={()=>setTab("verify")}>Verify ({counts.verify})</button></div></div>
    <div className="admin-table"><div className="table-head"><span>ISSUE</span><span>PRIORITY</span><span>STATUS</span><span>REPORTED</span><span/></div>{list.sort((a,b)=>b.priorityScore-a.priorityScore).map(i=><button className="table-row" key={i.id} onClick={()=>onOpen(i)}><span className="table-issue"><b>{i.title}</b><small>{i.id} · {i.area}</small></span><span><span className={`priority-pill ${i.priorityScore>=4?"high":""}`}>{i.priorityScore}/5</span></span><span><StatusBadge status={i.status}/></span><span className="table-date">{fmtDate(i.createdAt)}</span><ChevronRight size={16}/></button>)}{!list.length&&<EmptyState title="Queue is clear" text="No issues in this view right now."/>}</div>
  </div>;
}
function AnalyticsPage({issues,stats}) {
  const byCategory=categories.map(c=>({name:c.label.split(" ")[0],reports:issues.filter(i=>i.category===c.id).length}));
  const byStatus=Object.entries(statusLabels).map(([key,name])=>({name,reports:issues.filter(i=>i.status===key).length})).filter(x=>x.reports);
  const rate=stats.total?Math.round(stats.verified/stats.total*100):0;
  return <div className="page-enter">
    <SectionTitle eyebrow="COMMUNITY INSIGHTS" title="A more informed neighborhood." description="A transparent snapshot of reported issues and verified outcomes."/>
    <div className="stat-grid three"><StatCard label="Reports received" value={stats.total} change="All time" icon={ClipboardList}/><StatCard label="Verified resolution rate" value={`${rate}%`} change="Citizen-confirmed fixes" icon={ShieldCheck} tone="green"/><StatCard label="Active issues" value={stats.active} change="Currently open" icon={Activity} tone="amber"/></div>
    <div className="chart-grid"><div className="chart-card"><div className="chart-title"><div><div className="eyebrow">BY CATEGORY</div><h3>What the community reports.</h3></div></div><div className="bar-list">{byCategory.map(x=><div className="bar-item" key={x.name}><div><span>{x.name}</span><b>{x.reports}</b></div><div className="bar-track"><i style={{width:`${Math.max(3,stats.total?x.reports/stats.total*100:0)}%`}}/></div></div>)}</div></div><div className="chart-card"><div className="eyebrow">STATUS BREAKDOWN</div><h3>Where things stand.</h3><div className="status-breakdown">{byStatus.map((x,i)=><div className="status-line" key={x.name}><span className={`status-swatch sw-${i%5}`}/><span>{x.name}</span><b>{x.reports}</b></div>)}</div><div className="insight-callout"><Sparkles size={16}/><span>Resolution figures only count issues confirmed by citizens.</span></div></div></div>
  </div>;
}
function ReportModal({onClose,onSubmit,notify}) {
  const [form,setForm]=useState({title:"",description:"",category:"roads",severity:3,safetyRisk:3,affectedLevel:3,area:"Central District",lat:17.385,lng:78.486,photo:""});
  const [busy,setBusy]=useState(false);
  const set=(k,v)=>setForm(f=>({...f,[k]:v}));
  const submit=async e=>{e.preventDefault();if(!form.title.trim()||!form.description.trim())return notify("Add a title and description.");setBusy(true);try{await onSubmit(form);}catch(err){notify(err.message||"Could not submit report.");}finally{setBusy(false);}};
  return <Modal onClose={onClose} wide><div className="modal-head"><div><div className="eyebrow">MAKE A DIFFERENCE</div><h2>Report a local issue.</h2><p>Clear details help the right people take action.</p></div><button className="icon-btn" onClick={onClose}><X/></button></div><form className="report-form" onSubmit={submit}>
    <label>What needs attention?<input required value={form.title} onChange={e=>set("title",e.target.value)} placeholder="e.g. Pothole near the school crossing"/></label>
    <div className="form-two"><label>Category<select value={form.category} onChange={e=>set("category",e.target.value)}>{categories.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label><label>Neighborhood<input value={form.area} onChange={e=>set("area",e.target.value)} placeholder="Area or landmark"/></label></div>
    <label>Describe the issue<textarea required rows="3" value={form.description} onChange={e=>set("description",e.target.value)} placeholder="What happened? How does it affect people?"/></label>
    <div className="form-three">{[["severity","Severity"],["safetyRisk","Safety risk"],["affectedLevel","People affected"]].map(([k,l])=><label key={k}>{l}<select value={form[k]} onChange={e=>set(k,Number(e.target.value))}>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n} / 5</option>)}</select></label>)}</div>
    <div className="form-two"><label>Latitude<input type="number" step="any" value={form.lat} onChange={e=>set("lat",Number(e.target.value))}/></label><label>Longitude<input type="number" step="any" value={form.lng} onChange={e=>set("lng",Number(e.target.value))}/></label></div>
    <label className="upload-box">{form.photo?<img src={form.photo} alt="Report preview"/>:<><UploadCloud size={22}/><b>Add a photo</b><span>JPEG or PNG · Keep personal details out of the frame</span></>}<input type="file" accept="image/*" onChange={e=>readImage(e.target.files?.[0],v=>set("photo",v))}/></label>
    <div className="score-preview"><Sparkles size={16}/><span>Priority scoring will be calculated automatically from severity, safety, impact and waiting time.</span></div>
    <div className="modal-actions"><button type="button" className="btn-outline" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy}>{busy?"Submitting...":"Submit report"} <ArrowRight size={16}/></button></div>
  </form></Modal>;
}
function AuthModal({mode,setMode,busy,onClose,onSubmit,onDemo}) {
  const [name,setName]=useState("");const [email,setEmail]=useState("");const [password,setPassword]=useState("");
  return <Modal onClose={onClose}><div className="modal-head"><div><div className="eyebrow">WELCOME TO CIVICPULSE</div><h2>{mode==="login"?"Good to see you.":"Join your community."}</h2><p>{mode==="login"?"Sign in to follow the issues that matter.":"Create an account to report and track local issues."}</p></div><button className="icon-btn" onClick={onClose}><X/></button></div><form className="report-form" onSubmit={e=>{e.preventDefault();onSubmit(email,password,name);}}>{mode==="register"&&<label>Your name<input required value={name} onChange={e=>setName(e.target.value)}/></label>}<label>Email address<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label><label>Password<input type="password" minLength="6" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 6 characters"/></label><button className="btn-primary full" disabled={busy}>{busy?"Please wait...":mode==="login"?"Sign in":"Create account"}</button></form><div className="auth-divider">or explore the interactive demo</div><div className="demo-buttons"><button className="btn-outline" onClick={()=>onDemo("citizen")}>Enter as citizen</button><button className="btn-outline" onClick={()=>onDemo("admin")}>Enter as admin</button></div><p className="auth-switch">{mode==="login"?"New to CivicPulse?":"Already have an account?"} <button onClick={()=>setMode(mode==="login"?"register":"login")}>{mode==="login"?"Create an account":"Sign in"}</button></p></Modal>;
}
function NotificationsModal({items,onClose,onRead}) {useEffect(()=>onRead(),[]);return <Modal onClose={onClose}><div className="modal-head"><div><div className="eyebrow">UPDATES</div><h2>Notifications</h2><p>Small updates. Meaningful progress.</p></div><button className="icon-btn" onClick={onClose}><X/></button></div><div className="notification-list">{items.map(n=><div className="notification-item" key={n.id}><div className="notification-icon"><Bell size={16}/></div><div><b>{n.text}</b><span>{timeAgo(n.at)}</span></div></div>)}</div></Modal>;}
function ProfileModal({user,onClose,onRole,onLogout,onSignIn}) {return <Modal onClose={onClose}><div className="modal-head"><div><div className="eyebrow">YOUR ACCOUNT</div><h2>{user.name}</h2><p>{user.email||"Demo account"} · {user.role}</p></div><button className="icon-btn" onClick={onClose}><X/></button></div><div className="profile-actions"><button className="btn-primary full" onClick={onSignIn}>Sign in / Create account</button><button className="btn-outline full" onClick={()=>{onRole("citizen");onClose();}}>Switch to citizen demo</button><button className="btn-outline full" onClick={()=>{onRole("admin");onClose();}}>Switch to admin demo</button><button className="btn-quiet full" onClick={onLogout}><LogOut size={15}/> Sign out</button></div></Modal>;}
function HelpModal({onClose}) {return <Modal onClose={onClose}><div className="modal-head"><div><div className="eyebrow">QUICK GUIDE</div><h2>How CivicPulse works.</h2><p>One report can start a better outcome.</p></div><button className="icon-btn" onClick={onClose}><X/></button></div><div className="guide-list">{[["01","Report","Share what happened, where it happened and a photo if you have one."],["02","Prioritize","Reports are organized by safety, severity, impact and waiting time."],["03","Track","Follow reviews, assignments and progress updates."],["04","Verify","Review repair evidence and confirm whether the problem is fixed."]].map(x=><div key={x[0]}><span>{x[0]}</span><div><b>{x[1]}</b><p>{x[2]}</p></div></div>)}</div></Modal>;}
function Modal({children,onClose,wide=false}) {return <div className="modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&onClose()}><div className={`modal ${wide?"modal-wide":""}`}>{children}</div></div>;}
function EmptyState({title,text}) {return <div className="empty-state"><div><Search size={23}/></div><b>{title}</b><p>{text}</p></div>;}
function readImage(file,callback) {if(!file)return;if(!file.type.startsWith("image/"))return; if(file.size>5*1024*1024){alert("Please choose an image smaller than 5 MB.");return;}const reader=new FileReader();reader.onload=()=>callback(reader.result);reader.readAsDataURL(file);}

export default App;