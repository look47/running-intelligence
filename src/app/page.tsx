
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";

type Activity = {
  id: string;
  startTime: string;
  distanceM: number;
  durationS: number;
  avgHr?: number;
  trainingLoad?: number;
  elevationGainM?: number;
};

const fmtTime = (s?: number | null) => {
  if (s == null || !Number.isFinite(s)) return "—";
  const n = Math.round(s);
  const h = Math.floor(n / 3600);
  const m = Math.floor((n % 3600) / 60);
  const sec = n % 60;
  return h
    ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
    : `${m}:${String(sec).padStart(2, "0")}`;
};

const fmtPace = (a: Activity) => {
  if (a.distanceM <= 0 || a.durationS <= 0) return "—";
  const pace = Math.round(a.durationS / (a.distanceM / 1000));
  return `${Math.floor(pace / 60)}:${String(pace % 60).padStart(2, "0")}/km`;
};

const num = (v?: number | null, d = 1) =>
  v == null || !Number.isFinite(Number(v)) ? "—" : Number(v).toFixed(d);

const date = (s?: string) =>
  s ? new Date(s).toLocaleDateString("it-IT") : "—";

const styles = `
*{box-sizing:border-box}
body{margin:0;background:#0b0d10;color:#e8eaed;font-family:system-ui}
.wrap{max-width:1120px;margin:auto;padding:24px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}
.card{background:#161a20;border:1px solid #29313c;border-radius:12px;padding:16px;margin:10px 0}
.label{font-size:12px;color:#9aa5b4;text-transform:uppercase}
.value{font-size:25px;font-weight:700;margin-top:5px}
h2{font-size:17px;margin:24px 0 8px}
button,input{padding:11px;border-radius:8px;border:1px solid #394454;font:inherit}
button{background:#2563eb;color:white;border:0;cursor:pointer}
button:disabled{opacity:.5}
.muted{color:#9aa5b4;font-size:13px}
.error{color:#ff929d}
.tablewrap{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:14px}
td,th{padding:9px;text-align:left;border-bottom:1px solid #29313c;white-space:nowrap}
a{color:#8db8ff}
.pill{display:inline-block;border:1px solid #394454;border-radius:999px;padding:4px 9px;color:#c7d2e0;font-size:12px}
.clickcard{display:block;color:inherit;text-decoration:none;transition:border-color .15s,transform .15s}
.clickcard:hover{border-color:#5685d8;transform:translateY(-1px)}
.dashboard-top{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(300px,.9fr);gap:14px;margin:18px 0 28px;align-items:stretch}
.dashboard-top .card{margin:0;height:100%}.feature-card{min-height:205px;display:flex;flex-direction:column;justify-content:space-between}
.workout-card{border-left:3px solid #6d9b88;background:#151b1a}.race-card{border-left:3px solid #bb8b58;background:#1b1916}
.feature-title{font-size:21px;margin:0 0 8px}.workout-pace{display:flex;align-items:center;gap:12px;border-top:1px solid #34403c;padding-top:12px;margin-top:10px}.workout-pace span{font-size:11px;color:#a6b4ac;text-transform:uppercase;letter-spacing:.08em}.workout-pace strong{font-size:18px;color:#e3eee6}
.prediction-section{margin-bottom:28px}.mileage-title{margin-top:26px}
.linkbutton{background:#202a38;border:1px solid #394454;color:#dce8ff;margin:4px 6px 4px 0}
.pace-input{width:100px;background:#0b0d10;color:#e8eaed;margin-left:6px}
tr:hover{background:#1c2430}
summary{cursor:pointer;color:#8db8ff}
.week-card{background:radial-gradient(ellipse at 88% 4%,rgba(59,130,246,.2),transparent 37%),linear-gradient(145deg,#171d27,#12161c);overflow:hidden}
.week-chart-layout{display:grid;grid-template-columns:38px minmax(0,1fr);gap:8px;margin-top:16px}
.week-axis{height:220px;display:flex;flex-direction:column;justify-content:space-between;text-align:right;color:#9aa5b4;font-size:11px;padding-bottom:24px}
.week-chart{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));align-items:stretch;gap:clamp(4px,1vw,12px);height:220px;padding:0 6px;background:repeating-linear-gradient(to bottom,transparent 0,transparent 53px,rgba(148,163,184,.14) 54px,transparent 55px)}
.week-column{height:100%;min-width:0;display:flex;flex-direction:column;align-items:center}
.week-stack{height:calc(100% - 22px);width:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;border-bottom:1px solid #576273}
.week-column.selected .week-stack{outline:1px solid #d0d6df;outline-offset:2px}
.week-segment{display:block;width:min(100%,38px);min-height:1px;padding:0!important;border-radius:2px 2px 0 0;border-top:1px solid rgba(255,255,255,.42);transition:filter .12s,transform .12s}
.week-segment:hover{filter:brightness(1.16);transform:scaleX(1.08)}
.week-empty{height:3px;width:min(100%,38px);padding:0!important;background:#596273!important}
.week-label{font-size:10px;color:#9aa5b4;white-space:nowrap;margin-top:6px}.week-selected{border-color:#394454;background:#13171c}
.week-activities{display:flex;flex-direction:column;gap:6px;margin-top:10px}.week-run{padding:7px 9px!important;background:#1c222a!important;border:1px solid #333c48!important;color:#dce2e9!important;text-decoration:none;font-size:13px}.week-run:hover{border-color:#76869b!important}
.intensity-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin-top:10px}.intensity-item{min-width:0;text-align:center;padding:10px 3px;background:#202a38;border-radius:8px}.intensity-item span{display:block;font-size:clamp(9px,2.7vw,11px);line-height:1.2;color:#aab6c5;text-transform:uppercase;letter-spacing:.02em;white-space:normal}.intensity-item strong{display:block;margin-top:7px;font-size:clamp(12px,3.5vw,18px);line-height:1.15;white-space:nowrap}.intensity-item small{font-size:.7em;font-weight:500;color:#aab6c5}
.year-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:14px}
.month-tile{min-height:102px;text-align:left;padding:13px;background:#1b222b;border:1px solid #303b48;color:#e8eaed;transition:background .15s,border-color .15s,transform .15s}
.month-tile:hover{background:#222d39;border:1px solid #7291b8;transform:translateY(-2px)}.month-tile.selected{background:#263545;border:1px solid #8db8ff}
.month-name{font-size:12px;color:#aab6c5;text-transform:uppercase;letter-spacing:.06em}.month-km{display:block;font-size:22px;font-weight:700;margin-top:8px}.month-count{display:block;font-size:12px;color:#9aa5b4;margin-top:1px}
.year-activities{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.year-run{display:block;padding:9px 11px;background:#1c222a;border:1px solid #333c48;border-radius:8px;color:#dce2e9;text-decoration:none}.year-run:hover{border-color:#8db8ff}
.sync-footer{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;margin-top:36px;padding-top:16px;border-top:1px solid #29313c}
@media(max-width:760px){.dashboard-top{grid-template-columns:1fr}.feature-card{min-height:0}.year-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:480px){.year-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.month-tile{min-height:88px;padding:10px}.month-km{font-size:19px}}
@media(max-width:560px){.week-chart-layout{grid-template-columns:30px minmax(0,1fr);gap:5px}.week-chart,.week-axis{height:190px}.week-chart{gap:3px;padding-inline:2px}.week-label{font-size:9px}.week-column:nth-child(even) .week-label{visibility:hidden}.week-segment{width:min(100%,22px)}}
`;

const parsePace = (v: string) => {
  const m = v.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m || Number(m[2]) > 59) return null;
  return Number(m[1]) * 60 + Number(m[2]);
};
const paceText = (seconds?: number | null) => seconds == null || !Number.isFinite(seconds)
  ? "—" : `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}/km`;
const paceInput = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export default function Dashboard() {
  const [token, setToken] = useState("");
  const [authReady, setAuthReady] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [authMessage, setAuthMessage] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [syncMessage, setSyncMessage] = useState("");
  const [paceMin, setPaceMin] = useState("4:25");
  const [paceMax, setPaceMax] = useState("4:45");
  const [paceReport, setPaceReport] = useState<any>(null);
  const [paceError, setPaceError] = useState("");
  const [paceBusy, setPaceBusy] = useState(false);
  const [paceMessage, setPaceMessage] = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null);
  const [selectedWeekRun, setSelectedWeekRun] = useState<string | null>(null);
  const [selectedYearMonth, setSelectedYearMonth] = useState<number | null>(null);
  const [garminStatus, setGarminStatus] = useState<any>(null);
  const [garminKey, setGarminKey] = useState("");
  const [garminMessage, setGarminMessage] = useState("");
  const paceRange = useRef({ min: "4:25", max: "4:45" });
  paceRange.current = { min: paceMin, max: paceMax };

  const requestPaceAnalysis = useCallback(async (k: string, minText = paceRange.current.min, maxText = paceRange.current.max) => {
    const min = parsePace(minText), max = parsePace(maxText);
    if (min == null || max == null || min >= max) {
      setPaceError("Inserisci due passi validi nel formato m:ss; il limite più lento deve essere maggiore.");
      return;
    }
    setPaceBusy(true);
    setPaceError("");
    try {
      const r = await fetch(`/api/pace/analysis?min=${min}&max=${max}`, { headers: { Authorization: `Bearer ${k}` } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? `Errore API ${r.status}`);
      setPaceReport(j);
    } catch (e) {
      setPaceError(e instanceof Error ? e.message : String(e));
    } finally { setPaceBusy(false); }
  }, []);

  const load = useCallback(async (k: string) => {
    setBusy(true);
    setError("");

    try {
      const r = await fetch("/api/coach/context", {
        headers: { Authorization: `Bearer ${k}` },
      });

      if (r.status === 401) {
        setData(null);
        setError("La sessione è scaduta. Accedi di nuovo.");
        return;
      }

      if (!r.ok) throw new Error(`Errore API ${r.status}`);

      const j = await r.json();

      if (
        !j ||
        !Array.isArray(j.recent) ||
        !Array.isArray(j.weeklyKm12) ||
        !Array.isArray(j.weeklyBreakdown) ||
        !j.load ||
        !j.intensityKm28d
      ) {
        throw new Error(
          "La risposta del server non ha il formato atteso. Controllare /api/coach/context."
        );
      }

      setData(j);
      void requestPaceAnalysis(k);

    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setData(null);
    } finally {
      setBusy(false);
    }
  }, [requestPaceAnalysis]);

  useEffect(() => {
    const auth = supabaseBrowser();
    const { data: { subscription } } = auth.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") setRecoveryMode(true);
      const nextToken = session?.access_token ?? "";
      setToken(nextToken); setAuthReady(true);
      if (nextToken) void load(nextToken); else setData(null);
    });
    void auth.auth.getSession().then(({ data }) => {
      const nextToken = data.session?.access_token ?? "";
      setToken(nextToken); setAuthReady(true);
      if (nextToken) void load(nextToken);
    }).catch(e => { setError(e instanceof Error ? e.message : String(e)); setAuthReady(true); });
    return () => subscription.unsubscribe();
  }, [load]);

  useEffect(() => {
    if (!token) { setGarminStatus(null); return; }
    void fetch('/api/garmin/credentials', { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()).then(setGarminStatus).catch(() => setGarminStatus(null));
  }, [token]);

  const authenticate = async (event: React.FormEvent) => {
    event.preventDefault(); setAuthBusy(true); setAuthMessage(""); setError("");
    try {
      const auth = supabaseBrowser();
      if (authMode === "signup") {
        const response = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: email.trim(), displayName: fullName.trim(), password }),
        });
        const created = await response.json();
        if (!response.ok) throw new Error(created.error ?? "Non è stato possibile creare l’account.");
      }
      if (authMode === "login" && !email.trim().includes("@")) {
        const response = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: email.trim(), password }),
        });
        const result = await response.json();
        if (!response.ok || !result.session) throw new Error(result.error ?? "Nome utente o password non corretti.");
        const { data: signedIn, error: sessionError } = await auth.auth.setSession({
          access_token: result.session.access_token,
          refresh_token: result.session.refresh_token,
        });
        if (sessionError) throw sessionError;
        const accessToken = signedIn.session?.access_token ?? result.session.access_token;
        setToken(accessToken); await load(accessToken);
      } else {
        const loginEmail = email.trim().includes("@")
          ? email.trim()
          : `${email.trim().toLowerCase()}@users.running-intelligence.app`;
        const result = await auth.auth.signInWithPassword({ email: loginEmail, password });
        if (result.error) throw result.error;
        if (!result.data.session) setAuthMessage("Accesso non completato. Riprova.");
        else { setToken(result.data.session.access_token); await load(result.data.session.access_token); }
      }
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setAuthBusy(false); }
  };

  const resetPassword = async () => {
    setAuthBusy(true); setAuthMessage(""); setError("");
    try {
      if (email.trim().includes("@")) {
        const { error } = await supabaseBrowser().auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
        if (error) throw error;
      } else {
        const response = await fetch("/api/auth/reset", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: email.trim() }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Non è stato possibile inviare il ripristino.");
      }
      setAuthMessage("Se l’indirizzo è registrato, riceverai un link per reimpostare la password.");
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setAuthBusy(false); }
  };

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault(); setAuthBusy(true); setAuthMessage("");
    try { const { error } = await supabaseBrowser().auth.updateUser({ password: newPassword }); if (error) throw error; setRecoveryMode(false); setNewPassword(""); setAuthMessage("Password aggiornata."); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setAuthBusy(false); }
  };

  const saveGarmin = async (event: React.FormEvent) => {
    event.preventDefault(); setGarminMessage("Verifica e salvataggio della connessione…");
    try {
      const r = await fetch('/api/garmin/credentials', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ apiKey: garminKey }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error ?? `Errore ${r.status}`);
      setGarminStatus(j); setGarminKey(""); setGarminMessage("Garmin collegato.");
    } catch (e) { setGarminMessage(e instanceof Error ? e.message : String(e)); }
  };

  const signOut = async () => { await supabaseBrowser().auth.signOut({ scope: 'local' }); setToken(""); setData(null); setPaceReport(null); };

  const sync = async () => {
    setBusy(true);
    setSyncMessage("Sincronizzazione in corso…");

    try {
      let total = 0, pages = 0, finished = false;
      while (!finished && pages < 100) {
        const r = await fetch("/api/sync", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
        total += Number(j.imported ?? 0); pages++;
        finished = !String(j.mode ?? "").startsWith("backfill-partial");
        setSyncMessage(finished ? `Sincronizzazione completata: ${total} attività aggiunte o aggiornate.` : `Importazione storico in corso · ${total} attività elaborate…`);
      }
      if (!finished) setSyncMessage("Importazione in pausa dopo 100 pagine. Premi di nuovo per continuare.");
    } catch (e) {
      setSyncMessage(`Sync non completato: ${e instanceof Error ? e.message : String(e)}`);
    } finally { await load(token); }
  };

  const importDetails = async (retryFailed = false) => {
    setPaceBusy(true); setPaceError(""); setPaceMessage("Preparazione importazione FIT…");
    try {
      let retry = retryFailed, batches = 0, result: any;
      do {
        const r = await fetch("/api/pace/import", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ retryFailed: retry }) });
        retry = false;
        result = await r.json();
        if (!r.ok || !result.ok) throw new Error(result.error ?? `HTTP ${r.status}`);
        batches++;
        setPaceMessage(`FIT importati: ${result.imported} in quest’ultimo gruppo · ${result.remaining} corse da elaborare · ${result.errors} errori`);
      } while (!result.done && batches < 1000);
      if (result?.done) setPaceMessage(`Dettagli FIT completati. ${result.errors} corse senza FIT leggibile; apri gli errori per i dettagli.`);
      else setPaceMessage("Importazione in pausa dopo 1.000 gruppi. Premi Continua per riprendere.");
      await load(token);
      await requestPaceAnalysis(token);
    } catch (e) { setPaceError(e instanceof Error ? e.message : String(e)); }
    finally { setPaceBusy(false); }
  };

  if (!authReady) return <main className="wrap"><p>Caricamento…</p></main>;
  if (recoveryMode) return <><style>{styles}</style><main className="wrap"><h1>Imposta una nuova password</h1><form onSubmit={changePassword} style={{ maxWidth: 420, display: "grid", gap: 10 }}><input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="Nuova password (almeno 8 caratteri)" minLength={8} required /><button disabled={authBusy}>{authBusy ? "Salvataggio…" : "Aggiorna password"}</button></form>{error && <p className="error">{error}</p>}</main></>;
  if (!token) {
    return (
      <>
        <style>{styles}</style>
        <main className="wrap">
          <h1>Running Intelligence</h1>
          <p>Accedi con nome utente e password. Ogni account ha corse e collegamento Garmin separati.</p>
          <form onSubmit={authenticate} style={{ maxWidth: 420, display: "grid", gap: 10 }}>
            {authMode === "signup" && <input value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Nome" autoComplete="name" required />}
            <input value={email} onChange={e => setEmail(e.target.value)} placeholder={authMode === "signup" ? "Nome utente" : "Nome utente o email"} autoComplete="username" required />
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Password (almeno 6 caratteri)" autoComplete={authMode === "signup" ? "new-password" : "current-password"} minLength={6} required />
            <button disabled={authBusy}>{authBusy ? "Attendi…" : authMode === "signup" ? "Crea account" : "Accedi"}</button>
          </form>
          <p><button className="linkbutton" onClick={() => { setAuthMode(authMode === "login" ? "signup" : "login"); setError(""); setAuthMessage(""); }}>{authMode === "login" ? "Crea un nuovo account" : "Ho già un account"}</button>{authMode === "login" && <button className="linkbutton" onClick={() => void resetPassword()} disabled={authBusy}>Reimposta password</button>}</p>
          {authMessage && <p className="muted">{authMessage}</p>}
          {error && <p className="error">{error}</p>}
        </main>
      </>
    );
  }
  if (!data) return <><style>{styles}</style><main className="wrap"><h1>Running Intelligence</h1><p>{error || "Caricamento dei tuoi dati…"}</p><button className="linkbutton" onClick={() => void signOut()}>Esci</button></main></>;

  const activities: Activity[] = data.recent ?? [];
  const weeklyBreakdown: any[] = data.weeklyBreakdown ?? [];
  const selectedWeekData = weeklyBreakdown[selectedWeek ?? weeklyBreakdown.length - 1] ?? weeklyBreakdown.at(-1);
  const weekPeak = Math.max(...weeklyBreakdown.map((w: any) => Number(w.km) || 0), 1);
  const weekScale = Math.ceil(Math.max(weekPeak, 20) / 20) * 20;
  const weekTicks = [weekScale, weekScale * .75, weekScale * .5, weekScale * .25, 0];
  const latest = activities[0];
  const predictions = data.racePredictions ?? {};
  const distancePredictions: any[] = data.raceDistancePredictions ?? [];
  const raceDistanceM = Number(data.activeRace?.distance_m);
  const racePrediction = raceDistanceM > 0 ? distancePredictions.filter((p: any) => p.prediction).sort((a: any, b: any) => Math.abs(a.distanceM - raceDistanceM) - Math.abs(b.distanceM - raceDistanceM))[0] : null;
  const paceSummary = paceReport?.summary;
  const paceActivities: any[] = paceReport?.activities ?? [];
  const monthlyPace: any[] = paceReport?.monthly ?? [];
  const topPace: any[] = paceReport?.top10 ?? [];
  const shownPaceActivities = selectedMonth
    ? paceActivities.filter((a) => String(a.startTime).slice(0, 7) === selectedMonth)
    : paceActivities;

  return (
    <>
      <style>{styles}</style>
      <main className="wrap">
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div>
            <h1 style={{ margin: "0 0 4px" }}>{data.displayName || "Running Intelligence"}</h1>
            <div className="muted">Running Intelligence</div>
          </div>
          <button className="linkbutton" onClick={() => void signOut()}>Esci</button>
        </header>

        <div className="dashboard-top">
          <section className="card feature-card workout-card">
            <div><div className="label">Prossimo allenamento</div><h2 className="feature-title">{data.fallbackWorkout?.title ?? "Dati insufficienti"}</h2><p>{data.fallbackWorkout?.detail ?? "Non è disponibile un allenamento."}</p></div>
            <div><div className="workout-pace"><span>Passo</span><strong>{data.fallbackWorkout?.pace ?? "—"}</strong></div>{data.fallbackWorkout?.reason && <div className="muted" style={{ marginTop: 8 }}>{data.fallbackWorkout.reason}</div>}</div>
          </section>

          {data.activeRace && <section className="card feature-card race-card">
            <div><div className="label">Prossima gara</div><h2 className="feature-title">{data.activeRace.name}</h2><div className="muted">{date(data.activeRace.race_date)} · {(Number(data.activeRace.distance_m) / 1000).toFixed(1)} km</div></div>
            <div className="grid" style={{ marginTop: 14 }}>
              <div><div className="label">Obiettivo</div><div className="value" style={{ fontSize: 20 }}>{data.activeRace.goal_time_s ? fmtTime(data.activeRace.goal_time_s) : "Non impostato"}</div></div>
              <a href="/previsioni" className="clickcard"><div className="label">Stima · {racePrediction ? `${(racePrediction.distanceM / 1000).toFixed(0)} km` : "—"}</div><div className="value" style={{ fontSize: 20 }}>{racePrediction ? fmtTime(racePrediction.prediction.timeMidS) : "—"}</div>{racePrediction && <div className="muted">{fmtTime(racePrediction.prediction.timeLowS)}–{fmtTime(racePrediction.prediction.timeHighS)} · affidabilità {racePrediction.prediction.reliability}%</div>}</a>
            </div>
          </section>}
        </div>

        <h2>Previsioni gara</h2>
        <section className="card tablewrap prediction-section">
          <table>
            <thead>
              <tr>
                <th>Distanza</th>
                <th>Stima prudente</th>
                <th>Stima centrale</th>
                <th>Stima ottimistica</th>
                <th>Riferimento</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries<any>(predictions).map(([name, p]) => (
                <tr key={name}>
                  <td>{name}</td>
                  {p.unavailable ? (
                    <td colSpan={4}>{p.unavailable}</td>
                  ) : (
                    <>
                      <td>{fmtTime(p.high)}</td>
                      <td>
                        <b>{fmtTime(p.mid)}</b>
                      </td>
                      <td>{fmtTime(p.low)}</td>
                      <td>{p.basis ?? "—"}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">Per 1, 5, 10, 21, 30 e 42 km · <a href="/previsioni">Apri previsioni dettagliate →</a></p>
        </section>

        <h2 className="mileage-title">Chilometri · ultimi 7 giorni</h2>


        <div className="grid">
          <div className="card">
            <div className="label">Km ultimi 7 giorni</div>
            <div className="value">
              {num(data.weeklyKm12.at(-1))} km
            </div>
            <div className="muted">
              Media 4 settimane: {num(data.avgWeeklyKm?.w4)} km
            </div>
          </div>

          <div className="card">
            <div className="label">Carico acuto / cronico</div>
            <div className="value">
              {num(data.load.acute)} / {num(data.load.chronic)}
            </div>
            <div className="muted">
              Rapporto: {num(data.load.acwr, 2)} · monotonia:{" "}
              {num(data.load.monotony, 2)}
            </div>
          </div>

          <div className="card">
            <div className="label">Ultima corsa</div>
            <div className="value">
              {latest ? `${num(latest.distanceM / 1000)} km` : "—"}
            </div>
            <div className="muted">
              {latest
                ? `${date(latest.startTime)} · ${fmtPace(latest)} · FC ${latest.avgHr ?? "—"}`
                : "Nessuna attività importata"}
            </div>
          </div>

          <div className="card">
            <div className="label">Km totali</div>
            <div className="value">{num(data.allTime?.km)} km</div>
            <div className="muted">{data.allTime?.firstRun ? `Prima corsa · ${date(data.allTime.firstRun)}` : "Nessuna corsa importata"}</div>
          </div>

          <div className="card">
            <div className="label">Distribuzione km per FC media</div>
            <div className="intensity-grid" role="group" aria-label="Chilometri per intensità cardiaca">
              <div className="intensity-item"><span>Facile</span><strong>{num(data.intensityKm28d.easy)} <small>km</small></strong></div>
              <div className="intensity-item"><span>Moderato</span><strong>{num(data.intensityKm28d.moderate)} <small>km</small></strong></div>
              <div className="intensity-item"><span>Soglia</span><strong>{num(data.intensityKm28d.threshold)} <small>km</small></strong></div>
            </div>
            <div className="muted">
              Facile / moderato / soglia · ultime 4 settimane
            </div>
          </div>
        </div>

        <section id="weekly-chart" className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "end", gap: 12, flexWrap: "wrap" }}>
            <div><div className="label">Km corsi · intervalli di 7 giorni</div><div className="value" style={{ fontSize: 22 }}>{num(selectedWeekData?.km)} km</div></div>
            <a href="#weekly-detail">Vai alle corse ↓</a>
          </div>
          <div className="week-chart-layout">
            <div className="week-axis" aria-label="Scala chilometri">{weekTicks.map((tick, i) => <span key={i}>{num(tick, 0)}</span>)}</div>
            <div className="week-chart" role="group" aria-label="Chilometri corsi per ciascuna finestra di sette giorni">
              {weeklyBreakdown.map((w: any, i: number) => {
                const isSelected = i === (selectedWeek ?? weeklyBreakdown.length - 1);
                const colors = ["#477ba8", "#568f9a", "#657da3", "#6c8d71", "#947c58", "#80719b", "#548a83"];
                return <div className={`week-column${isSelected ? " selected" : ""}`} key={w.start}>
                  <div className="week-stack">
                    {w.sessions.map((a: any, j: number) => <button key={a.id} className="week-segment" aria-label={`${a.activityName}, ${num(a.distanceM / 1000)} km, ${date(a.startTime)}. Seleziona per i dettagli`} title={`${a.activityName} · ${num(a.distanceM / 1000)} km · ${date(a.startTime)}`} style={{ height: `${a.distanceM / 1000 / weekScale * 100}%`, background: colors[j % colors.length] }} onClick={() => { setSelectedWeek(i); setSelectedWeekRun(String(a.id)); }} />)}
                    {!w.sessions.length && <button className="week-empty" aria-label={`${date(w.start)}: 0 km`} title={`${date(w.start)} · 0 km`} onClick={() => { setSelectedWeek(i); setSelectedWeekRun(null); }} />}
                  </div>
                  <span className="week-label">{new Date(w.start).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit" })}</span>
                </div>;
              })}
            </div>
          </div>
          <div id="weekly-detail" className="card week-selected" style={{ margin: "16px 0 0" }}>
            <div className="label">{selectedWeekData ? `${date(selectedWeekData.start)} – ${date(selectedWeekData.end)}` : "Dettaglio intervallo"}</div>
            {selectedWeekRun && selectedWeekData?.sessions?.some((a: any) => String(a.id) === selectedWeekRun) && (() => { const run = selectedWeekData.sessions.find((a: any) => String(a.id) === selectedWeekRun); return <p style={{ margin: "8px 0 0" }}>Corsa selezionata: <a href={`https://connect.garmin.com/modern/activity/${encodeURIComponent(run.id)}`} target="_blank" rel="noreferrer">{run.activityName} · {num(run.distanceM / 1000)} km · {fmtPace(run)} ↗</a></p>; })()}
            {selectedWeekData?.sessions?.length ? <div className="week-activities" style={{ marginTop: 10 }}>
              {selectedWeekData.sessions.map((a: any) => <a className="week-run" key={a.id} href={`https://connect.garmin.com/modern/activity/${encodeURIComponent(a.id)}`} target="_blank" rel="noreferrer">{a.activityName} · {num(a.distanceM / 1000)} km · {fmtPace(a)}</a>)}
            </div> : <p className="muted">Nessuna corsa in questo intervallo.</p>}
          </div>
          <div className="muted" style={{ marginTop: 10 }}>Ogni segmento colorato rappresenta una corsa. Selezionalo per i dettagli.</div>
        </section>


        <h2 id="anno">Quest’anno · {data.yearly?.year}</h2>
        <section className="card">
          <div className="label">Chilometri corsi mese per mese · clicca un mese per vedere le corse</div>
          <div className="year-grid" role="group" aria-label={`Chilometri corsi nel ${data.yearly?.year}, mese per mese`}>
            {(data.yearly?.months ?? []).map((m: any) => {
              const monthName = new Date(Number(data.yearly.year), m.month, 1).toLocaleDateString("it-IT", { month: "long" });
              return <button key={m.month} className={`month-tile${selectedYearMonth === m.month ? " selected" : ""}`} aria-pressed={selectedYearMonth === m.month} onClick={() => setSelectedYearMonth(selectedYearMonth === m.month ? null : m.month)}>
                <span className="month-name">{monthName}</span><span className="month-km">{num(m.km)} km</span><span className="month-count">{m.count} {m.count === 1 ? "corsa" : "corse"}</span>
              </button>;
            })}
          </div>
          {selectedYearMonth != null && (() => {
            const month = data.yearly.months[selectedYearMonth];
            const monthName = new Date(Number(data.yearly.year), selectedYearMonth, 1).toLocaleDateString("it-IT", { month: "long" });
            return <div className="card week-selected" style={{ margin: "14px 0 0" }}><div className="label">{monthName} · {num(month.km)} km · {month.count} corse</div>
              {month.sessions.length ? <div className="year-activities">{month.sessions.map((a: any) => <a className="year-run" key={a.id} href={`https://connect.garmin.com/modern/activity/${encodeURIComponent(a.id)}`} target="_blank" rel="noreferrer">{date(a.startTime)} · {a.activityName} · {num(a.distanceM / 1000)} km · {fmtPace(a)} ↗</a>)}</div> : <p className="muted">Nessuna corsa registrata in questo mese.</p>}
            </div>;
          })()}
        </section>

        <h2 id="account">Il tuo account Garmin</h2>
        <section className="card">
          <p className="muted" style={{ marginTop: 0 }}>{garminStatus?.connected ? "Connessione Garmin attiva per questo account." : "Collega il tuo account Garmin per importare le tue corse. Ogni account Running Intelligence usa una connessione Garmin separata."}</p>
          {garminStatus?.source === "legacy" && <p className="muted">Connessione già presente sul profilo proprietario.</p>}
          <form onSubmit={saveGarmin} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <input type="password" value={garminKey} onChange={e => setGarminKey(e.target.value)} placeholder="Chiave personale Garmin" autoComplete="new-password" style={{ minWidth: 260, maxWidth: 480, flex: "1 1 260px", background: "#0b0d10", color: "#e8eaed" }} />
            <button disabled={!garminKey.trim()}>{garminStatus?.connected ? "Aggiorna connessione" : "Collega Garmin"}</button>
            {garminStatus?.source === "account" && <button type="button" className="linkbutton" onClick={async () => { const r = await fetch('/api/garmin/credentials', { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }); const j = await r.json(); if (r.ok) { setGarminStatus(j); setGarminMessage("Connessione rimossa."); } else setGarminMessage(j.error ?? "Errore nel rimuovere la connessione."); }}>Rimuovi</button>}
          </form>
          {garminMessage && <p className="muted">{garminMessage}</p>}
        </section>

        <section id="pace-analysis">
          <h2>Analisi del passo scelto</h2>
          <section className="card">
            <p className="muted" style={{ marginTop: 0 }}>
              Scegli gli estremi inclusivi in min/km. La distanza conteggiata usa velocità e distanza dei campioni FIT; pause, recuperi marcati nel FIT e campioni con intervalli temporali incompleti sono esclusi.
            </p>
            <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
              <label>Da <input className="pace-input" aria-label="Passo minimo" value={paceMin} onChange={(e) => setPaceMin(e.target.value)} /></label>
              <label>A <input className="pace-input" aria-label="Passo massimo" value={paceMax} onChange={(e) => setPaceMax(e.target.value)} /></label>
              <button className="linkbutton" onClick={() => { setPaceMin("4:25"); setPaceMax("4:45"); void requestPaceAnalysis(token, "4:25", "4:45"); }}>Maratona 4:25–4:45</button>
              <button disabled={paceBusy} onClick={() => void requestPaceAnalysis(token)}>{paceBusy ? "Analisi…" : "Analizza intervallo"}</button>
              <button className="linkbutton" disabled={paceBusy} onClick={() => void importDetails(false)}>Importa campioni FIT</button>
              {(paceSummary?.errors ?? 0) > 0 && <button className="linkbutton" disabled={paceBusy} onClick={() => void importDetails(true)}>Riprova FIT non riusciti</button>}
            </div>
            {paceMessage && <p className="muted">{paceMessage}</p>}
            {paceError && <p className="error">{paceError}</p>}
            {paceSummary && <p className="muted">Analisi FIT completate: {paceSummary.analyzed} / {paceSummary.activities} corse · in attesa: {paceSummary.pending} · errori: {paceSummary.errors}</p>}
          </section>

          {paceReport && <>
            <div className="grid">
              <a className="card clickcard" href="#pace-monthly"><div className="label">Km misurati nella fascia</div><div className="value">{num(paceSummary.total_km, 2)} km</div><div className="muted">Clicca per il totale mensile</div></a>
              <a className="card clickcard" href="#pace-activities"><div className="label">Allenamenti analizzati</div><div className="value">{paceSummary.analyzed} / {paceSummary.activities}</div><div className="muted">Clicca per l’elenco completo</div></a>
              <a className="card clickcard" href="#pace-top10"><div className="label">Periodo importato</div><div className="value" style={{ fontSize: 18 }}>{paceSummary.first_date ? `${date(paceSummary.first_date)} – ${date(paceSummary.last_date)}` : "—"}</div><div className="muted">Clicca per le 10 sessioni principali</div></a>
            </div>

            <h2 id="pace-monthly">Totale mensile · {paceMin}–{paceMax}/km</h2>
            <section className="card tablewrap">
              <button className="linkbutton" onClick={() => setSelectedMonth("")}>Tutti i mesi</button>
              <table><thead><tr><th>Mese</th><th>Km misurati</th></tr></thead><tbody>
                {monthlyPace.map((m) => <tr key={m.month}>
                  <td><a href="#pace-activities" onClick={() => setSelectedMonth(m.month)}>{m.month}{selectedMonth === m.month ? " · selezionato" : ""}</a></td>
                  <td>{num(m.km, 2)} km</td>
                </tr>)}
              </tbody></table>
            </section>

            <h2 id="pace-top10">Le 10 sessioni con più chilometri</h2>
            <section className="card tablewrap"><table><thead><tr><th>Data</th><th>Attività</th><th>Km fascia</th><th>Passo medio dei tratti</th></tr></thead><tbody>
              {topPace.map((a) => <tr key={a.id}><td><a href={`#pace-${a.id}`}>{date(a.startTime)}</a></td><td><a href={`#pace-${a.id}`}>{a.activityName ?? a.sport ?? "Corsa"} · {a.sport ?? "attività"}</a></td><td>{num(a.inBandM / 1000)} km</td><td>{paceText(a.paceSPerKm)}</td></tr>)}
              {!topPace.length && <tr><td colSpan={4}>Nessun campione FIT importato nella fascia selezionata.</td></tr>}
            </tbody></table></section>

            <h2 id="pace-activities">Tutte le corse · {selectedMonth || "tutto il periodo"}</h2>
            <p className="muted">Ogni corsa è espandibile. Percentuale = km misurati nella fascia / distanza totale. Il passo medio è ponderato sui soli campioni conteggiati.</p>
            <section className="card tablewrap"><table><thead><tr><th>Data</th><th>Nome / tipo</th><th>Distanza</th><th>Km nella fascia</th><th>%</th><th>Passo dei tratti</th><th>Dati</th></tr></thead><tbody>
              {shownPaceActivities.map((a) => <tr key={a.id} id={`pace-${a.id}`}>
                <td><a href={`#pace-${a.id}-detail`}>{date(a.startTime)}</a></td>
                <td><a href={`#pace-${a.id}-detail`}>{a.activityName ?? a.sport ?? "Corsa"}{a.sport ? ` · ${a.sport}` : ""}</a></td>
                <td>{num(a.distanceM / 1000)} km</td>
                <td>{num(a.inBandM / 1000)} km</td>
                <td>{num(a.percentage)}%</td>
                <td>{paceText(a.paceSPerKm)}</td>
                <td>{a.detailStatus === "done" ? `FIT · ${a.sampleCount} campioni` : a.detailStatus === "error" ? "FIT non disponibile" : "FIT in attesa"}</td>
              </tr>)}
            </tbody></table></section>
            <section aria-label="Dettagli delle corse">
              {shownPaceActivities.map((a) => <details className="card" key={`${a.id}-detail`} id={`pace-${a.id}-detail`}>
                <summary>{date(a.startTime)} · {a.activityName ?? a.sport ?? "Corsa"} · {num(a.inBandM / 1000)} km nella fascia</summary>
                <p>Distanza {num(a.distanceM / 1000)} km · {num(a.percentage)}% · passo nei tratti conteggiati {paceText(a.paceSPerKm)} · stato dati: {a.detailStatus}.</p>
                {a.detailError && <p className="error">{a.detailError}</p>}
                {a.laps?.length > 0 && <div className="tablewrap"><table><thead><tr><th>Lap</th><th>Distanza</th><th>Passo lap</th><th>Intensità FIT</th><th>Nella fascia</th></tr></thead><tbody>
                  {a.laps.map((lap: any) => <tr key={lap.index}><td>{lap.index}</td><td>{num(lap.distanceM / 1000)} km</td><td>{paceText(lap.paceSPerKm)}</td><td>{lap.intensity ?? "—"}</td><td>{lap.inBand ? "Sì" : "No"}</td></tr>)}
                </tbody></table></div>}
                <a href="#pace-activities">Torna all’elenco corse</a>
              </details>)}
            </section>
            <p className="muted">Il conteggio della fascia è misurato sui campioni FIT conservati e ha risoluzione pari alla frequenza di registrazione del dispositivo. La media per lap è solo dettaglio di supporto. Le corse ancora senza FIT sono escluse dal totale finché non vengono importate; le corse con errore sono indicate separatamente.</p>
          </>}
        </section>

        <h2>Corse recenti</h2>
        <section className="card tablewrap">
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Km</th>
                <th>Passo</th>
                <th>FC media</th>
                <th>Carico Garmin</th>
                <th>Dislivello</th>
              </tr>
            </thead>
            <tbody>
              {activities.map((a) => (
                <tr key={a.id}>
                  <td>{date(a.startTime)}</td>
                  <td>{num(a.distanceM / 1000)}</td>
                  <td>{fmtPace(a)}</td>
                  <td>{a.avgHr ?? "—"}</td>
                  <td>{a.trainingLoad ?? "—"}</td>
                  <td>{a.elevationGainM ?? "—"} m</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <h2>Lunghi recenti</h2>
        <section className="card tablewrap">
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Km</th>
                <th>FC media</th>
                <th>Disaccoppiamento</th>
              </tr>
            </thead>
            <tbody>
              {(data.longRuns ?? []).map((a: any) => (
                <tr key={a.date}>
                  <td>{date(a.date)}</td>
                  <td>{num(a.km)}</td>
                  <td>{a.avgHr ?? "—"}</td>
                  <td>
                    {a.decoupling == null
                      ? "—"
                      : `${num(a.decoupling)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <footer className="sync-footer">
          <div><div className="label">Garmin · {data.backfill?.status === "done" ? "storico completo" : data.backfill ? `importazione storico in corso · ${data.backfill.imported} attività elaborate` : "stato storico non disponibile"}</div>
            <div className="muted">{data.dataQuality?.runsImported ?? 0} corse · ultimo sync {data.lastSync ? `${date(data.lastSync.started_at)} · ${data.lastSync.status}` : "mai"}{syncMessage ? ` · ${syncMessage}` : ""}</div>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}><a href="/admin">Strumenti</a><button disabled={busy} onClick={() => void sync()}>{busy ? "Attendi…" : "Sincronizza Garmin"}</button></div>
        </footer>
      </main>
    </>
  );
}

