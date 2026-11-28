"use client";

import { useEffect, useState } from "react";

const styles = `
*{box-sizing:border-box}body{margin:0;background:#0b0d10;color:#e8eaed;font-family:system-ui}.wrap{max-width:1120px;margin:auto;padding:24px}a{color:#9cc4ff}.muted{color:#9aa5b4;font-size:13px}.error{color:#ff929d}.card{background:#161a20;border:1px solid #29313c;border-radius:12px;padding:16px;margin:10px 0}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px}.target{color:#9aa5b4;font-size:13px;text-transform:uppercase}.time{font-size:25px;font-weight:750;margin:5px 0}.band{font-size:16px}.badge{display:inline-block;border:1px solid #394454;border-radius:999px;padding:4px 9px;font-size:12px;margin:4px 0}.alta{color:#8be0aa}.media{color:#f3d27b}.bassa{color:#ffad9e}.clickcard{display:block;color:inherit;text-decoration:none;transition:border-color .15s,transform .15s}.clickcard:hover{border-color:#5685d8;transform:translateY(-1px)}table{border-collapse:collapse;width:100%;font-size:14px}td,th{padding:10px;text-align:left;border-bottom:1px solid #29313c}tr:hover{background:#1c2430}.tablewrap{overflow-x:auto}details{cursor:pointer}summary{color:#9cc4ff}.nav{display:flex;gap:16px;flex-wrap:wrap;margin:12px 0 20px}input,button{padding:11px;border-radius:8px;border:1px solid #394454;font:inherit}input{background:#0b0d10;color:#e8eaed}button{background:#2563eb;color:white;border:0;cursor:pointer}
`;
const fmtTime = (s?: number | null) => {
  if (s == null || !Number.isFinite(s)) return "—";
  const n = Math.round(s), h = Math.floor(n / 3600), m = Math.floor(n % 3600 / 60), sec = n % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};
const fmtDate = (s: string) => new Date(s).toLocaleDateString("it-IT", { dateStyle: "medium" });
const pace = (d: number, t: number) => {
  const n = Math.round(t / (d / 1000));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}/km`;
};

export default function PredictionsPage() {
  const [data, setData] = useState<any>(null), [error, setError] = useState("Caricamento…"), [key, setKey] = useState("");
  useEffect(() => {
    const k = sessionStorage.getItem("ri_key") || "";
    setKey(k);
    if (!k) { setError("Accedi prima dalla dashboard Running Intelligence."); return; }
    fetch("/api/coach/context", { headers: { "X-API-Key": k } })
      .then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error || `Errore ${r.status}`); setData(j); setError(""); })
      .catch(e => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const predictions = data?.raceDistancePredictions ?? [];
  const activities = data?.predictionActivities ?? [];
  const dates = activities.map((a: any) => new Date(a.date).getTime()).filter(Number.isFinite);
  const period = dates.length ? `${new Date(Math.min(...dates)).toLocaleDateString("it-IT")} – ${new Date(Math.max(...dates)).toLocaleDateString("it-IT")}` : "nessuna attività recente";
  const count = activities.length;

  return <><style>{styles}</style><main className="wrap">
    <nav className="nav"><a href="/">← Dashboard</a><a href="/#pace-analysis">Analisi del passo</a><a href="#sessions">Corse considerate</a><a href="#method">Metodo e affidabilità</a></nav>
    <h1>Previsioni di gara</h1>
    <p className="muted">Sei distanze calcolate sulle corse degli ultimi 84 giorni · {count} attività · periodo: {period}</p>
    {!data && <section className="card">{error}{!key && <> <a href="/">Vai alla dashboard per accedere.</a></>}</section>}
    {data && <>
      <div className="grid">{predictions.map((item: any) => {
        const p = item.prediction;
        return <a className="card clickcard" href={p ? `#activity-${encodeURIComponent(p.basis.id)}` : "#method"} key={item.key}>
          <div className="target">{item.key}</div>
          {p ? <>
            <div className="time">{fmtTime(p.timeMidS)}</div>
            <div className="band">Intervallo: {fmtTime(p.timeLowS)} – {fmtTime(p.timeHighS)}</div>
            <div className={`badge ${p.reliabilityLabel}`}>Affidabilità {p.reliabilityLabel} · {p.reliability}/100</div>
            <div className="muted">Passo previsto {pace(item.distanceM, p.timeMidS)}</div>
            <div className="muted">Riferimento: {p.basis.name} · {fmtDate(p.basis.date)} · {(p.basis.distanceM / 1000).toFixed(2)} km</div>
            <div className="muted">Apri la corsa di riferimento →</div>
          </> : <><p>{item.unavailable}</p><div className="muted">Vedi il metodo per i limiti della stima.</div></>}
        </a>;
      })}</div>
      <section id="method" className="card">
        <h2>Come leggere queste stime</h2>
        <p>Il tempo centrale usa la formula di Riegel applicata al passo della corsa recente utilizzabile più veloce e comparabile. Per le distanze da 30 km in su si applica un esponente più prudente. Sono proiezioni indicative: un allenamento con recuperi può alterare il passo medio e non equivale a una prova massimale.</p>
        <p>La fascia mostrata è costruita intorno alla stima centrale e la sua ampiezza totale è circa l’1% del tempo previsto (±0,5%), al massimo. È una fascia convenzionale di visualizzazione, non un intervallo statistico né una garanzia che il risultato reale vi ricada.</p>
        <p>L’indice 0–100 è euristico, non una probabilità: considera quanto la distanza della corsa di riferimento è vicina al traguardo, quanto è recente, quante corse sono disponibili e il volume settimanale per le distanze lunghe. Alta ≥75, media ≥55, bassa &lt;55. Le previsioni usano il riepilogo Garmin (distanza e durata); non distinguono automaticamente gli sforzi massimali dalle sedute con recuperi.</p>
        <p className="muted">Le distanze visualizzate come 21 km e 42 km corrispondono ai traguardi standard di mezza maratona (21,0975 km) e maratona (42,195 km). Aggiorna le attività Garmin dalla <a href="/">dashboard</a> per ricalcolare.</p>
      </section>
      <h2 id="sessions">Corse recenti considerate</h2>
      <p className="muted">Clicca una riga per aprire i dati del riepilogo. Le stime sono basate sulla corsa di riferimento indicata in ciascuna scheda.</p>
      <section className="card tablewrap"><table><thead><tr><th>Data</th><th>Attività</th><th>Distanza</th><th>Durata riepilogo</th><th>Passo medio</th></tr></thead><tbody>
        {activities.map((a: any) => <tr id={`activity-${a.id}`} key={a.id}><td><a href={`#activity-${encodeURIComponent(a.id)}`}>{fmtDate(a.date)}</a></td><td><details><summary>{a.name}</summary><p className="muted">Identificativo attività: {a.id}</p></details></td><td>{(a.distanceM / 1000).toFixed(2)} km</td><td>{fmtTime(a.timeS)}</td><td>{pace(a.distanceM, a.timeS)}</td></tr>)}
      </tbody></table></section>
    </>}
  </main></>;
}
