/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Plus, 
  ChevronDown, 
  ArrowLeftRight, 
  Circle, 
  CheckCircle2, 
  ClipboardList, 
  Users, 
  Layers,
  LayoutDashboard,
  LogOut,
  Calendar
} from 'lucide-react';
import { storage } from './storage';

// --- Types & Constants ---

type UserRole = 'v' | 'n' | 'a';

interface Task {
  done: boolean;
  doneAt: number | null;
  doneBy: UserRole | null;
}

interface EpisodeTasks {
  [phaseIndex: number]: {
    [role in UserRole]: Task[];
  };
}

interface Episode {
  id: string;
  title: string;
  weekNum: number;
  uploadDate: string;
  status: 'planning' | 'production' | 'post' | 'delivered';
  createdAt: number;
  tasks: EpisodeTasks;
  notes: string;
}

const ROLES: Record<UserRole, { name: string; role: string; color: string; initials: string }> = {
  v: { name: "Vishal Singh", role: "3D Animator & Generalist", color: "#9f7aea", initials: "VS" },
  n: { name: "Neha Singh", role: "Writer & Story Director", color: "#2ec4a0", initials: "NS" },
  a: { name: "Aman Singh", role: "Editor · VO · Sound · Manager", color: "#f0a500", initials: "AS" }
};

const PHASES = [
  { title: "Pre-Production", days: "Mon – Tue", tasks: {
    v: ["Review script for 3D feasibility", "Estimate scene complexity & render time", "Plan asset list (chars, props, envs)", "Set up scene files & project folders"],
    n: ["Finalize story concept & outline", "Write full screenplay & dialogue", "Create shot list & scene breakdown", "Deliver locked script to team"],
    a: ["Review client brief / YouTube topic", "Set episode title & thumbnail concept", "Build production timeline & deadlines", "Brief Vishal & Neha on deliverables"]
  }},
  { title: "Production", days: "Wed – Thu", tasks: {
    v: ["3D modeling of new assets", "Rigging & scene setup", "Animation blocking & polish", "Submit to render farm / monitor progress", "Deliver raw renders to Aman"],
    n: ["Polish VO script to final draft", "Record rough reference audio", "Coordinate VO session with Aman", "Review story changes from 3D stage"],
    a: ["Record voice-over (VO session)", "Source & clear music & SFX", "Draft thumbnail design", "Track render progress from Vishal", "Handle client check-ins & updates"]
  }},
  { title: "Post-Production", days: "Fri – Sat", tasks: {
    v: ["Final render QC & patch fixes", "Export in all required formats", "Deliver final files to Aman", "Archive project files"],
    n: ["Review cut for story accuracy", "Feedback on pacing & dialogue", "Write YouTube description & tags", "Draft social media copy"],
    a: ["Assemble edit from renders", "Sync VO, SFX & music", "Sound design & mixing", "Color correction & grading", "Final export & quality check", "Share draft with team for approval"]
  }},
  { title: "Delivery", days: "Sunday", tasks: {
    v: ["Archive all project assets", "Note 3D improvements for next ep", "Begin asset research for ep+1"],
    n: ["Post-upload story feedback review", "Begin concept & outline for ep+1", "Update content calendar"],
    a: ["Upload to YouTube (scheduled)", "Publish with optimized title/tags/desc", "Post on all social platforms", "Monitor first 24hr views & metrics", "Log ROI & audience retention notes", "Send weekly report to partners"]
  }}
];

const STATUS_MAP = {
  planning: { lbl: "Planning", cls: "b-plan", color: "#505050" },
  production: { lbl: "In Production", cls: "b-prod", color: "#9f7aea" },
  post: { lbl: "Post-Production", cls: "b-post", color: "#f0a500" },
  delivered: { lbl: "Delivered", cls: "b-done", color: "#4ade80" }
};

// --- Helpers ---

const genId = () => `ep_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;

const mkInitialTasks = (): EpisodeTasks => {
  const t: any = {};
  PHASES.forEach((_, pi) => {
    t[pi] = {};
    (['v', 'n', 'a'] as UserRole[]).forEach(m => {
      t[pi][m] = PHASES[pi].tasks[m].map(() => ({ done: false, doneAt: null, doneBy: null }));
    });
  });
  return t;
};

const getProg = (e: Episode) => {
  let total = 0, done = 0;
  PHASES.forEach((_, pi) => {
    (['v', 'n', 'a'] as UserRole[]).forEach(m => {
      e.tasks[pi][m].forEach(tk => {
        total++;
        if (tk.done) done++;
      });
    });
  });
  return { total, done, pct: total ? Math.round((done / total) * 100) : 0 };
};

const getRoleProg = (e: Episode, m: UserRole) => {
  let total = 0, done = 0;
  PHASES.forEach((_, pi) => {
    e.tasks[pi][m].forEach(tk => {
      total++;
      if (tk.done) done++;
    });
  });
  return total ? Math.round((done / total) * 100) : 0;
};

const getPhaseProg = (e: Episode, pi: number) => {
  let total = 0, done = 0;
  (['v', 'n', 'a'] as UserRole[]).forEach(m => {
    e.tasks[pi][m].forEach(tk => {
      total++;
      if (tk.done) done++;
    });
  });
  return total ? Math.round((done / total) * 100) : 0;
};

const autoStatus = (e: Episode): Episode['status'] => {
  if (getPhaseProg(e, 3) === 100) return "delivered";
  if (getPhaseProg(e, 2) > 0 || getPhaseProg(e, 3) > 0) return "post";
  if (getPhaseProg(e, 1) > 0) return "production";
  return "planning";
};

// --- Main App Component ---

export default function App() {
  const [user, setUser] = useState<UserRole | null>(null);
  const [loading, setLoading] = useState(true);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [curEpId, setCurEpId] = useState<string | null>(null);
  const [view, setView] = useState<'dashboard' | 'pipeline' | 'episodes' | 'team'>('dashboard');
  const [curPhase, setCurPhase] = useState(0);
  const [ddOpen, setDdOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [newEp, setNewEp] = useState({ title: '', date: '' });

  const curEp = episodes.find(e => e.id === curEpId) || null;

  // Persistence
  useEffect(() => {
    const init = async () => {
      const uRes = await storage.get('sp:user');
      if (uRes.value) setUser(uRes.value as UserRole);

      const dRes = await storage.get('sp:data');
      if (dRes.value) {
        const data = JSON.parse(dRes.value);
        setEpisodes(data.episodes || []);
        if (data.episodes?.length > 0) {
          setCurEpId(data.episodes[data.episodes.length - 1].id);
        }
      }
      setLoading(false);
    };
    init();
  }, []);

  const saveData = useCallback(async (newEps: Episode[]) => {
    await storage.set('sp:data', JSON.stringify({ episodes: newEps }));
  }, []);

  useEffect(() => {
    if (!loading) {
      saveData(episodes);
    }
  }, [episodes, loading, saveData]);

  const handleLogin = async (role: UserRole) => {
    setUser(role);
    await storage.set('sp:user', role);
  };

  const handleLogout = async () => {
    setUser(null);
    await storage.set('sp:user', '');
  };

  const createEpisode = () => {
    if (!newEp.title.trim()) return;
    const ne: Episode = {
      id: genId(),
      title: newEp.title,
      weekNum: episodes.length + 1,
      uploadDate: newEp.date,
      status: 'planning',
      createdAt: Date.now(),
      tasks: mkInitialTasks(),
      notes: ''
    };
    const updated = [...episodes, ne];
    setEpisodes(updated);
    setCurEpId(ne.id);
    setModalOpen(false);
    setView('pipeline');
    setNewEp({ title: '', date: '' });
  };

  const toggleTask = (pi: number, m: UserRole, ti: number) => {
    if (!curEp) return;
    const updatedEps = episodes.map(e => {
      if (e.id === curEpId) {
        const newTasks = { ...e.tasks };
        const task = { ...newTasks[pi][m][ti] };
        task.done = !task.done;
        task.doneAt = task.done ? Date.now() : null;
        task.doneBy = task.done ? user : null;
        newTasks[pi][m][ti] = task;
        const updatedEp = { ...e, tasks: newTasks };
        updatedEp.status = autoStatus(updatedEp);
        return updatedEp;
      }
      return e;
    });
    setEpisodes(updatedEps);
  };

  const updateNotes = (val: string) => {
    if (!curEp) return;
    const updatedEps = episodes.map(e => (e.id === curEpId ? { ...e, notes: val } : e));
    setEpisodes(updatedEps);
  };

  if (loading) return <div className="flex items-center justify-center min-h-screen text-t3 animate-pulse">Initialising studio...</div>;

  if (!user) return (
    <div className="min-h-screen bg-bg flex flex-col items-center justify-center p-6 text-center">
      <div className="text-[10px] tracking-[0.4em] text-t3 uppercase mb-2">Studio Pipeline</div>
      <h1 className="text-3xl font-bold tracking-tight mb-1">Who are you?</h1>
      <p className="text-xs text-t3 mb-10">Select your profile to continue</p>
      
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full max-w-lg">
        {(Object.entries(ROLES) as [UserRole, typeof ROLES[UserRole]][]).map(([key, info]) => (
          <button 
            key={key} 
            onClick={() => handleLogin(key)}
            className="bg-s1 border border-b2 rounded-2xl p-6 hover:border-gold hover:-translate-y-1 transition-all group"
          >
            <div 
              className="w-14 h-14 rounded-full flex items-center justify-center text-lg font-bold mx-auto mb-4 border"
              style={{ backgroundColor: `${info.color}15`, color: info.color, borderColor: `${info.color}30` }}
            >
              {info.initials}
            </div>
            <div className="font-semibold mb-0.5">{info.name}</div>
            <div className="text-[10px] text-t3 uppercase tracking-wider">{info.role.split(' ')[0]}</div>
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-bg text-t1 selection:bg-gold/30">
      {/* Header */}
      <header className="bg-s1 border-b border-b1 px-4 py-2.5 flex items-center gap-3 sticky top-0 z-30">
        <div className="text-[11px] font-bold tracking-widest text-gold uppercase shrink-0">▶ Studio</div>
        <div className="w-px h-4 bg-b2 shrink-0"></div>
        
        <div className="relative flex-1 min-w-0">
          <button 
            onClick={() => setDdOpen(!ddOpen)}
            className="bg-s2 border border-b2 rounded-lg py-1.5 px-3 flex items-center gap-2 max-w-[240px] w-full text-left transition-all hover:border-b3"
          >
            <div className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: curEp ? STATUS_MAP[curEp.status].color : '#505050' }}></div>
            <span className="text-xs font-medium truncate flex-1">
              {curEp ? `EP${curEp.weekNum} — ${curEp.title}` : 'No episode selected'}
            </span>
            <ChevronDown size={14} className="text-t3 shrink-0" />
          </button>

          <AnimatePresence>
            {ddOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setDdOpen(false)}></div>
                <motion.div 
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 4 }}
                  className="absolute top-full left-0 mt-1.5 bg-s2 border border-b2 rounded-xl min-w-[240px] max-h-60 overflow-y-auto z-50 p-1 shadow-2xl"
                >
                  {episodes.length === 0 ? (
                    <div className="p-4 text-center text-xs text-t3">No episodes found</div>
                  ) : (
                    [...episodes].reverse().map(e => {
                      const prog = getProg(e);
                      return (
                        <button
                          key={e.id}
                          onClick={() => { setCurEpId(e.id); setDdOpen(false); }}
                          className={`w-full flex items-center gap-2.5 p-2.5 rounded-lg text-left text-xs transition-colors hover:bg-s3 ${e.id === curEpId ? 'bg-gold/10' : ''}`}
                        >
                          <div className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: STATUS_MAP[e.status].color }}></div>
                          <span className="flex-1 truncate">EP{e.weekNum} — {e.title}</span>
                          <span className="text-[10px] font-mono text-t3">{prog.pct}%</span>
                        </button>
                      );
                    })
                  )}
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </div>

        <button 
          onClick={() => setModalOpen(true)}
          className="bg-transparent border border-b2 rounded-lg py-1.5 px-3 text-t3 text-xs flex items-center gap-1.5 hover:border-gold hover:text-gold transition-colors shrink-0"
        >
          <Plus size={14} />
          <span className="hidden sm:inline">New Episode</span>
        </button>

        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1.5 text-[10px] text-green tracking-tight font-medium">
            <div className="w-1.5 h-1.5 rounded-full bg-green live-dot"></div>
            LIVE
          </div>
          <div className="flex items-center gap-2 group cursor-pointer" onClick={handleLogout}>
            <div 
              className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold border transition-all group-hover:scale-105"
              style={{ backgroundColor: `${ROLES[user].color}15`, color: ROLES[user].color, borderColor: `${ROLES[user].color}30` }}
            >
              {ROLES[user].initials}
            </div>
            <div className="hidden md:block">
              <div className="text-[11px] font-medium leading-none mb-0.5">{ROLES[user].name.split(' ')[0]}</div>
              <div className="text-[9px] text-t3 uppercase">Switch</div>
            </div>
          </div>
        </div>
      </header>

      {/* Nav */}
      <nav className="bg-s1 border-b border-b1 flex px-4 gap-0 sticky top-[52px] z-20">
        {[
          { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
          { id: 'pipeline', label: 'Pipeline', icon: ClipboardList },
          { id: 'episodes', label: 'All Episodes', icon: Layers },
          { id: 'team', label: 'Team', icon: Users }
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setView(tab.id as any)}
            className={`flex items-center gap-2 py-3 px-4 text-xs font-medium border-b-2 transition-all hover:text-t2 ${view === tab.id ? 'text-gold border-gold' : 'text-t3 border-transparent'}`}
          >
            <tab.icon size={14} />
            {tab.label}
          </button>
        ))}
      </nav>

      {/* Content */}
      <main className="p-4 max-w-4xl mx-auto">
        {!curEp ? (
           <div className="text-center py-24 px-6 text-t3">
             <div className="text-4xl mb-4 opacity-30">🎬</div>
             <p className="text-sm mb-6">No episodes created yet.<br/>Start by mapping out your first production.</p>
             <button 
               onClick={() => setModalOpen(true)}
               className="bg-gold text-bg px-6 py-2.5 rounded-xl text-sm font-bold shadow-lg shadow-gold/20 hover:scale-[1.02] transition-all active:scale-95"
             >
               + Create First Episode
             </button>
           </div>
        ) : (
          <AnimatePresence mode="wait">
            {view === 'dashboard' && (
              <motion.div 
                key="dash"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                className="space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-s1 border border-b1 rounded-2xl p-4">
                    <div className="stat-lbl">Overall Progress</div>
                    <div className="stat-v">{getProg(curEp).pct}<span className="text-sm text-t3 ml-1">%</span></div>
                    <div className="text-[11px] text-t3 mt-1">{getProg(curEp).done} of {getProg(curEp).total} tasks complete</div>
                  </div>
                  <div className="bg-s1 border border-b1 rounded-2xl p-4">
                    <div className="stat-lbl">Active Status</div>
                    <div className="mt-1.5">
                      <span className={`badge ${STATUS_MAP[curEp.status].cls}`}>
                        {STATUS_MAP[curEp.status].lbl}
                      </span>
                    </div>
                    <div className="text-[11px] text-t3 mt-2 flex items-center gap-1.5">
                      <Calendar size={12} />
                      {curEp.uploadDate ? `Upload: ${curEp.uploadDate}` : 'No date set'}
                    </div>
                  </div>
                </div>

                <div className="text-[10px] tracking-widest text-t3 uppercase mt-4 mb-2">Pipeline Phases</div>
                <div className="space-y-2">
                  {PHASES.map((ph, pi) => {
                    const p = getPhaseProg(curEp, pi);
                    const isActive = STATUS_MAP[curEp.status].lbl === ph.title || (pi === 0 && curEp.status === 'planning');
                    return (
                      <div 
                        key={pi} 
                        onClick={() => { setCurPhase(pi); setView('pipeline'); }}
                        className={`prow ${isActive ? 'cur' : ''}`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold">{ph.title}</span>
                          <div className="flex items-center gap-3">
                            <span className="text-[10px] text-t3">{ph.days}</span>
                            <span className="text-[11px] font-mono font-bold text-t2">{p}%</span>
                          </div>
                        </div>
                        <div className="h-[2px] bg-b2 rounded-full overflow-hidden">
                          <motion.div 
                             initial={{ width: 0 }}
                             animate={{ width: `${p}%` }}
                             className="h-full bg-gold"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="text-[10px] tracking-widest text-t3 uppercase mt-6 mb-2">Member Contributions</div>
                <div className="bg-s1 border border-b1 rounded-2xl p-4 space-y-3">
                  {(Object.entries(ROLES) as [UserRole, typeof ROLES[UserRole]][]).map(([key, info]) => {
                    const p = getRoleProg(curEp, key);
                    return (
                      <div key={key} className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-t3">{info.name.split(' ')[0]}</span>
                          <span className="font-mono text-t2">{p}%</span>
                        </div>
                        <div className="h-1 bg-b2 rounded-full overflow-hidden">
                          <motion.div 
                            initial={{ width: 0 }}
                            animate={{ width: `${p}%` }}
                            className="h-full"
                            style={{ backgroundColor: info.color }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="bg-s1 border border-b1 rounded-2xl p-4 mt-4">
                  <div className="text-[10px] tracking-widest text-t3 uppercase mb-2">Episode Buffer / Notes</div>
                  <textarea 
                    value={curEp.notes}
                    onChange={(e) => updateNotes(e.target.value)}
                    placeholder="Add specific episode notes, client feedback or render blockers..."
                    className="w-full bg-transparent border-none text-xs leading-relaxed text-t1 outline-none resize-none min-h-[80px]"
                  />
                </div>
              </motion.div>
            )}

            {view === 'pipeline' && (
              <motion.div 
                key="pipe"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-6"
              >
                <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
                  {PHASES.map((ph, pi) => {
                    const p = getPhaseProg(curEp, pi);
                    return (
                      <button 
                        key={pi}
                        onClick={() => setCurPhase(pi)}
                        className={`flex-none px-4 py-1.5 rounded-full text-xs font-medium border transition-all ${curPhase === pi ? 'bg-gold/10 border-gold text-gold' : 'bg-s2 border-b2 text-t3'}`}
                      >
                        {ph.title} <span className="opacity-60 ml-1 font-mono">{p}%</span>
                      </button>
                    );
                  })}
                </div>

                <p className="text-[11px] text-t3">
                  {PHASES[curPhase].days} — Tap tasks to update. Live syncing enabled.
                </p>

                {(['v', 'n', 'a'] as UserRole[]).map(m => {
                  const info = ROLES[m];
                  const isUser = m === user;
                  const tasks = curEp.tasks[curPhase][m];
                  const doneCnt = tasks.filter(t => t.done).length;

                  return (
                    <div key={m} className="space-y-2">
                       <div className="flex items-center gap-2 pb-1.5 border-b border-b1">
                        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: info.color }}></div>
                        <span className={`text-xs font-bold ${isUser ? '' : 'text-t2'}`}>
                          {info.name} {isUser && <span className="text-[10px] text-t3 font-normal ml-1">(You)</span>}
                        </span>
                        <span className="ml-auto text-[10px] text-t3 font-mono">{doneCnt}/{tasks.length}</span>
                      </div>
                      
                      <div className="space-y-0.5">
                        {PHASES[curPhase].tasks[m].map((txt, ti) => {
                          const t = tasks[ti];
                          const byTxt = t.doneBy && t.doneBy !== m ? ` · ${ROLES[t.doneBy].name.split(' ')[0]}` : "";
                          return (
                            <div 
                              key={ti} 
                              onClick={() => toggleTask(curPhase, m, ti)}
                              className={`task ${t.done ? 'done' : ''} ${isUser ? 'bg-gold/[0.02]' : ''}`}
                            >
                              <div className={`tcheck ${t.done ? 'done' : ''}`}></div>
                              <div className="flex-1">
                                <div className="tlbl">{txt}</div>
                                {t.doneAt && (
                                  <div className="text-[9px] text-t3 mt-0.5 font-mono">
                                    {new Date(t.doneAt).toLocaleDateString()} {new Date(t.doneAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                    {byTxt}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </motion.div>
            )}

            {view === 'episodes' && (
              <motion.div 
                key="eps"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-2"
              >
                {[...episodes].reverse().map(e => {
                  const p = getProg(e);
                  const st = STATUS_MAP[e.status];
                  return (
                    <button
                      key={e.id}
                      onClick={() => { setCurEpId(e.id); setView('dashboard'); }}
                      className={`w-full flex items-center gap-4 bg-s1 border rounded-2xl p-4 text-left transition-all hover:border-b3 ${e.id === curEpId ? 'border-gold/40' : 'border-b1'}`}
                    >
                      <div className="shrink-0 text-center w-10">
                        <div className="text-[10px] text-t3 font-mono leading-none">EP</div>
                        <div className="text-lg font-bold leading-none">{e.weekNum}</div>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-sm truncate mb-0.5">{e.title}</div>
                        <div className="text-[11px] text-t3 mb-2">{e.uploadDate || 'No date'} · {p.done}/{p.total} tasks</div>
                        <div className="flex items-center gap-2">
                           <div className="flex-1 h-1 bg-b2 rounded-full overflow-hidden">
                             <div className="h-full bg-gold" style={{ width: `${p.pct}%` }}></div>
                           </div>
                           <span className="text-[10px] font-mono text-t3">{p.pct}%</span>
                        </div>
                      </div>
                      <span className={`badge ${st.cls}`}>{st.lbl}</span>
                    </button>
                  );
                })}
              </motion.div>
            )}

            {view === 'team' && (
              <motion.div 
                key="team"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="space-y-4"
              >
                <div className="text-xs text-t3 px-1">
                  Active Phase: <span className="text-gold font-bold">{PHASES[curPhase].title}</span>
                </div>
                {(Object.entries(ROLES) as [UserRole, typeof ROLES[UserRole]][]).map(([key, info]) => {
                  const p = getRoleProg(curEp, key);
                  const tasks = curEp.tasks[curPhase][key];
                  return (
                    <div key={key} className="bg-s1 border border-b1 rounded-2xl p-4 flex flex-col gap-3">
                      <div className="flex items-center gap-3">
                        <div 
                          className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold border"
                          style={{ backgroundColor: `${info.color}15`, color: info.color, borderColor: `${info.color}30` }}
                        >
                          {info.initials}
                        </div>
                        <div className="flex-1">
                          <div className="font-semibold">{info.name}</div>
                          <div className="text-[11px] text-t3">{info.role}</div>
                        </div>
                        <div className="text-sm font-mono" style={{ color: info.color }}>{p}%</div>
                      </div>
                      <div className="h-1 bg-b2 rounded-full overflow-hidden">
                        <div className="h-full" style={{ backgroundColor: info.color, width: `${p}%` }}></div>
                      </div>
                      <div className="space-y-1 mt-2">
                        <div className="text-[9px] tracking-widest text-t3 uppercase mb-1">Upcoming in {PHASES[curPhase].title}</div>
                        {PHASES[curPhase].tasks[key].map((txt, ti) => {
                          const done = tasks[ti].done;
                          return (
                            <div key={ti} className="flex items-center gap-2 text-[11px]">
                              {done ? <CheckCircle2 size={12} className="text-green" /> : <Circle size={12} className="text-t3" />}
                              <span className={done ? 'text-t3 line-through' : 'text-t2'}>{txt}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </main>

      {/* New Episode Modal */}
      <AnimatePresence>
        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
              onClick={() => setModalOpen(false)}
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative bg-s2 border border-b3 rounded-3xl p-6 w-full max-w-sm shadow-2xl"
            >
              <h3 className="text-xl font-bold mb-5 flex items-center gap-2">
                <Plus className="text-gold" />
                New Episode
              </h3>
              
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[10px] text-t3 uppercase tracking-widest ml-1">Title</label>
                  <input 
                    autoFocus
                    className="w-full bg-s1 border border-b2 rounded-xl py-3 px-4 text-sm outline-none focus:border-gold transition-colors"
                    placeholder="e.g. The Lost Kingdom"
                    value={newEp.title}
                    onChange={(e) => setNewEp({ ...newEp, title: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] text-t3 uppercase tracking-widest ml-1">Upload Target Date</label>
                  <input 
                    type="date"
                    className="w-full bg-s1 border border-b2 rounded-xl py-3 px-4 text-sm outline-none focus:border-gold transition-colors text-t1 [color-scheme:dark]"
                    value={newEp.date}
                    onChange={(e) => setNewEp({ ...newEp, date: e.target.value })}
                  />
                </div>
              </div>

              <p className="mt-4 text-[10px] text-t3 leading-normal">
                Week {episodes.length + 1} • Create a new slate with {PHASES.reduce((acc, p) => acc + p.tasks.v.length + p.tasks.n.length + p.tasks.a.length, 0)} standard pipeline tasks.
              </p>

              <div className="flex gap-3 mt-6">
                <button 
                  onClick={() => setModalOpen(false)}
                  className="flex-1 py-3 border border-b2 rounded-xl text-xs font-semibold text-t3 hover:text-t2 transition-colors"
                >
                  Cancel
                </button>
                <button 
                  onClick={createEpisode}
                  disabled={!newEp.title.trim()}
                  className="flex-1 py-3 bg-gold text-bg rounded-xl text-xs font-bold hover:bg-gold2 transition-colors disabled:opacity-50"
                >
                  Create Episode
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
