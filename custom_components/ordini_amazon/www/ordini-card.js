// igor-ordini-card — registro ordini Amazon (wizard 11 passi, riepilogo, elimina, carica foto)
// API: GET ordini_amazon/lista, POST ordini_amazon/salva, POST ordini_amazon/elimina,
//      GET/POST ordini_amazon/impostazioni
(() => {
  const VERSIONE = '1.31';
  let TASSE_OK = null;
  const cpyBtn = s => '<button class="cpy" data-a="copy" data-v="' + esc(s) + '" title="Copia"><ha-icon icon="mdi:content-copy"></ha-icon></button>';
  const cellHtml = (k, v, nr) => {
    const raw = v == null || v === '' ? '–' : v; const t = esc(raw);
    const pill = (bg, fg) => '<span class="vpill" style="background:' + bg + ';color:' + fg + '">' + t + '</span>';
    if (k === 'N. ordine') return '<span class="vblue">' + t + '</span>' + (v ? cpyBtn(v) : '');
    if (k === 'Prezzo intero' || k === 'Prezzo') return '<span class="vred">' + t + '</span>';
    if (k === 'Tasse PayPal coperte' && nr != null) {
      const cur = v || 'No';
      const btn = o => { const conf = TASSE_OK === nr + '|' + o; return '<button class="tg' + (cur === o ? ' on' : '') + (conf ? ' conf' : '') + '" data-a="tasse" data-v="' + nr + '|' + o + '">' + (conf ? 'Conferma ' + o : o) + '</button>'; };
      return '<span class="tgrp">' + btn('Sì') + btn('No') + '</span>';
    }
    if (k === 'ASIN' && v) return '<a class="asinl" style="color:#2dd4bf" href="https://www.amazon.it/dp/' + esc(v) + '" target="_blank" rel="noopener" onclick="event.stopPropagation()">' + esc(v) + ' ↗</a>' + cpyBtn(v);
    if (k === 'Link recensione' && v) return '<a class="link" href="' + esc(v) + '" target="_blank" rel="noopener" onclick="event.stopPropagation()">Link Recensione Amazon ↗</a>' + cpyBtn(v);
    if (k === 'Stato' && STC[v]) return pill(STC[v], '#06202a');
    if (k === 'Tipologia' && TIPO_COL[v]) return pill(TIPO_COL[v], '#06202a');
    if (k === 'Profilo' && PROF_COL[v]) return pill(PROF_COL[v], '#1b1206');
    if (k === 'Pagato') return '<span class="vred">' + t + '</span>';
    if (k === 'Rimborso') return '<span class="vgreen">' + t + '</span>';
    if (k === 'Costo a carico mio') return '<span class="vorange">' + t + '</span>';
    return t;
  };
  const costoOf = x => { const c = toNum(x.costo); if (c != null) return c; const p = toNum(x.prezzo), r = toNum(x.rimborso); return p != null && r != null ? r2(p - r) : null; };
  const calcRimb = (prezzo, costo, pct) => { const p = toNum(prezzo), c = toNum(costo); if (p != null && c != null) return String(r2(p - c)).replace('.', ','); if (p != null && pct != null) return String(r2(p * pct / 100)).replace('.', ','); return null; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parseYmd = s => { const p = String(s).slice(0, 10).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const addBizDays = (s, n) => { const d = parseYmd(s); let k = 0; while (k < n) { d.setDate(d.getDate() + 1); if (d.getDay() !== 0 && d.getDay() !== 6) k++; } return ymd(d); };
  const diffDays = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 86400000);
  const toNum = v => { const x = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isNaN(x) ? null : x; };
  const r2 = n => Math.round(n * 100) / 100;
  const fEur = v => v == null || v === '' || isNaN(v) ? '–' : Math.round(Number(v)).toLocaleString('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const fDate = s => s ? parseYmd(s).toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' }) : '–';
  const oggiYmd = () => ymd(new Date());

  const STATI_ORD = ['Spedito', 'Da recensire', 'Recensione scritta', 'Attesa Rimborso', 'Rimborsato'];
  const STATI_EXTRA = ['Reso', 'Sollecito'];
  const STC = { 'Spedito': '#38bdf8', 'Da recensire': '#fb923c', 'Recensione scritta': '#2dd4bf', 'Attesa Rimborso': '#facc15', 'Rimborsato': '#34d399', 'Sollecito': '#f87171', 'Reso': '#a78bfa' };
  const SEQ = STATI_ORD;

  const TIPI_PCT = ['Review 100%', 'Review 90%', 'Review 80%', 'Review 70%', 'Review 60%'];
  const TIPI_ALTRI = ['Acquisto', 'Rating', 'Review x%'];
  const TIPO_COL = { 'Review 100%': '#22d3ee', 'Review 90%': '#a3e635', 'Review 80%': '#a78bfa', 'Review 70%': '#f472b6', 'Review 60%': '#fbbf24', 'Acquisto': '#60a5fa', 'Rating': '#fb7185', 'Review x%': '#2dd4bf' };
  const tipoSenzaPct = t => TIPI_ALTRI.includes(t);

  const PROFILI = ['Ivano83C', 'Mariana', 'Natalia', 'Zina'];
  const HCOL = { 'NR': '#fbbf24', 'Data': '#38bdf8', 'Profilo': '#e879f9', 'Articolo': '#e8f1fb', 'Venditore': '#f472b6', 'N. ordine': '#60a5fa', 'ASIN': '#2dd4bf', 'Tipo': '#a3e635', 'Prezzo': '#f87171', 'Rimborso': '#34d399', 'Pagato': '#fb923c', 'Stato': '#facc15', 'Agg.': '#c084fc', 'Avviso': '#fca5a5' };
  const RCOL = { 'Data': '#38bdf8', 'Venditore': '#f472b6', 'N. ordine': '#60a5fa', 'Articolo': '#e8f1fb', 'ASIN': '#2dd4bf', 'Link recensione': '#2dd4bf', 'Tipologia': '#fbbf24', 'Tasse PayPal coperte': '#a3e635', 'Stato': '#fb923c', 'Ultimo aggiornamento ordine': '#facc15', 'Canale': '#c084fc' };
  const profColor = n => { const k = Object.keys(PROF_COL).find(c => String(n || '').toLowerCase().startsWith(c.toLowerCase().slice(0, 4))); return k ? PROF_COL[k] : '#93a9c4'; };
const PROF_COL = { 'Ivano83C': '#eab308', 'Mariana': '#86efac', 'Natalia': '#d946ef', 'Zina': '#fca5a5' };
  const CANALI = ['@testiamazonitabot', '@crisbugia'];
  const CANALE_COL = { '@testiamazonitabot': '#38bdf8', '@crisbugia': '#f472b6' };

  const ORD_RE = /^\d{3}-\d{7}-\d{7}$/;
  const ASIN_RE = /^[A-Z0-9]{10}$/;
  const DEFAULT_SET = { giorni_recensione: 6, giorni_rimborso_lavorativi: 7 };

  const maskOrdine = v => {
    const d = String(v || '').replace(/\D/g, '').slice(0, 17);
    const a = d.slice(0, 3), b = d.slice(3, 10), c = d.slice(10, 17);
    return [a, b, c].filter((x, i) => x.length || (i === 0 && d.length)).reduce((acc, x, i) => acc + (i ? '-' : '') + x, '');
  };
  const asinDaLink = s => {
    const m = /\/(?:dp|gp\/product|product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[\/?#]|$)/i.exec(String(s || ''));
    return m ? m[1].toUpperCase() : null;
  };
  const asinDaInput = s => asinDaLink(s) || String(s || '').trim().toUpperCase();

  // Da recensire = giorni di calendario; Attesa Rimborso = giorni lavorativi
  const scadenza = (x, cfg) => {
    if (!x.ultima) return null;
    const per = toNum(x.avvisoGg);
    if (x.stato === 'Da recensire') {
      const g = per != null ? per : cfg.giorni_recensione;
      return { data: addDays(x.ultima, g), giorni: g, tipo: 'cal' };
    }
    if (x.stato === 'Attesa Rimborso') {
      const g = per != null ? per : cfg.giorni_rimborso_lavorativi;
      return { data: addBizDays(x.ultima, g), giorni: g, tipo: 'lav' };
    }
    return null;
  };
  // giorni lavorativi tra a (escluso) e b (incluso)
  const bizBetween = (a, b) => { let n = 0; const d = parseYmd(a), end = parseYmd(b); while (d < end) { d.setDate(d.getDate() + 1); if (d.getDay() !== 0 && d.getDay() !== 6) n++; } return n; };
  const scaduto = (x, cfg) => { const s = scadenza(x, cfg); return !!s && diffDays(s.data, oggiYmd()) >= 0; };

  // Wizard: 11 passi come nelle schermate
  const STEPS = [
    { k: 'data', l: 'Data dell\'ordine', t: 'date' },
    { k: 'venditore', l: 'Venditore', t: 'text' },
    { k: 'ordine', l: 'Numero ordine', t: 'ordine', hint: 'Formato Amazon: 3 cifre - 7 cifre - 7 cifre' },
    { k: 'articolo', l: 'Articolo', t: 'text' },
    { k: 'asin', l: 'ASIN o link articolo', t: 'asin', hint: 'Incolla il link: il codice ASIN viene estratto da solo' },
    { k: 'tipo', l: 'Tipologia', t: 'tipo', hint: 'Con una percentuale il rimborso si calcola da solo' },
    { k: 'prezzo', l: 'Prezzo e rimborso', t: 'prezzo' },
    { k: 'avvisoGg', l: 'Avviso dopo quanti giorni da recensire', t: 'num', hint: 'Vale solo per lo stato Da recensire. Precompilato con il default ⚙️' },
    { k: 'profilo', l: 'Profilo', t: 'profilo' },
    { k: 'stato', l: 'Stato', t: 'stato' },
    { k: 'note', l: 'Note', t: 'note', o: true },
  ];
  const LABELS = { data: 'Data', venditore: 'Venditore', ordine: 'N. ordine', articolo: 'Articolo', asin: 'ASIN', tipo: 'Tipologia', prezzo: 'Prezzo intero', costo: 'Costo a carico mio', rimborso: 'Rimborso', tasse: 'Tasse PayPal coperte', avvisoGg: 'Avviso gg', amazon: 'Amazon', telegram: 'Telegram', paypal: 'PayPal', stato: 'Stato', ultima: 'Ultima data', note: 'Note', canale: 'Canale', recensione: 'Link recensione', foto: 'Foto' };

  const ICO_A = '<svg width="34" height="34" viewBox="0 0 34 34"><rect width="34" height="34" rx="10" fill="#2a2f3a"/><text x="17" y="21" text-anchor="middle" font-family="Arial" font-size="17" font-weight="700" fill="#fff">a</text><path d="M8 25 Q17 30 26 25" stroke="#fb923c" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>';
  const ICO_T = '<svg width="34" height="34" viewBox="0 0 34 34"><circle cx="17" cy="17" r="17" fill="#38bdf8"/><path d="M8 16 L25 9 L22 25 L16 21 L13 24 L13 19 L21 12 L12 18 Z" fill="#fff"/></svg>';
  const ICO_P = '<svg width="34" height="34" viewBox="0 0 34 34"><rect width="34" height="34" rx="10" fill="#1e3a8a"/><text x="17" y="24" text-anchor="middle" font-family="Arial" font-size="20" font-weight="900" font-style="italic" fill="#60a5fa">P</text></svg>';
  const CSS = `
:host{display:block}
*{box-sizing:border-box}
ha-card{position:relative;overflow:visible;background:radial-gradient(120% 80% at 0% 0%,#3a2a10 0%,rgba(58,42,16,0) 60%),linear-gradient(165deg,#10243b 0%,#0a1a2e 55%,#07121f 100%);border:1px solid rgba(148,190,230,.12);color:#e8f1fb;border-radius:22px}
ha-card::before{content:'';position:absolute;left:0;right:0;top:0;height:3px;background:linear-gradient(90deg,#fb923c,#fbbf24 45%,#38bdf8);opacity:.9}
.w{padding:14px}
.head{display:flex;align-items:center;gap:8px;margin-bottom:12px}
.logo{width:42px;height:42px;flex:none;border-radius:14px;background:linear-gradient(145deg,rgba(251,146,60,.28),rgba(251,146,60,.08));border:1px solid rgba(251,146,60,.35);display:flex;align-items:center;justify-content:center;color:#fb923c;--mdc-icon-size:24px}
.title{font-size:17px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;flex:1;min-width:0;color:#f3f9ff}
button{font-family:inherit;cursor:pointer}
.ico{border:0;background:rgba(255,255,255,.07);color:#cfe0f5;width:38px;height:38px;flex:none;border-radius:12px;display:flex;align-items:center;justify-content:center;--mdc-icon-size:20px}
.add{border:0;border-radius:12px;padding:10px 12px;font-weight:800;font-size:14px;background:linear-gradient(135deg,#fb923c,#fbbf24);color:#1b1206;display:flex;align-items:center;gap:6px;--mdc-icon-size:18px;flex:none;white-space:nowrap}
.srow{display:grid;grid-template-columns:1fr 1fr;gap:8px;align-items:start;margin-bottom:10px}
.search{width:100%;font:inherit;font-size:14px;padding:11px 14px;border-radius:14px;border:1px solid rgba(143,195,230,.25);background:rgba(0,0,0,.25);color:#e8f1fb;outline:none;margin-bottom:0}
.search:focus{border-color:#fb923c}
.alerts{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}
.achip{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;border:1px solid var(--c);background:color-mix(in srgb,var(--c) 14%,transparent);color:#e8f1fb;font-size:12px;font-weight:700;line-height:1.3}
.achip b{color:var(--c)}
.ablink{font-style:normal;font-weight:800;color:var(--c)}
.achip.due{outline:2px solid #fb923c;outline-offset:-1px;animation:dueBlink 1.4s ease-in-out infinite}
@keyframes ablink{0%,100%{opacity:1}50%{opacity:.2}}
@media (prefers-reduced-motion:reduce){.ablink{animation:none}}
@media (max-width:720px){
  .fdd{position:relative}
  .fdd{position:static}
  .fmenu{position:fixed!important;left:12px!important;right:12px!important;top:30%!important;width:auto!important;max-height:60vh;overflow-y:auto;display:grid!important;grid-template-columns:1fr 1fr!important;gap:8px!important;padding:10px!important;z-index:60;box-sizing:border-box;background:#14243a;border:1px solid rgba(148,190,230,.25);border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.5)}
  .fopt{position:relative!important;left:auto!important;top:auto!important;transform:none!important;width:auto!important;min-width:0;margin:0!important;font-size:14px;padding:10px 12px;justify-content:flex-start;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:6px}
  .fopt:first-child{grid-column:1/-1}
  .fopt small{margin-left:auto}
}
/* v1.0.71 — tema chiaro: sfondo chiaro su tutta la vista, testi e importi con i colori della versione scura */
ha-card.chiaro{background:linear-gradient(165deg,#f4f8fd 0%,#e4edf7 100%)!important;color:#0f1b2e}
ha-card.chiaro .w,ha-card.chiaro .head,ha-card.chiaro .toprow,ha-card.chiaro .tot-wrap,ha-card.chiaro .srow,ha-card.chiaro .fdd{background:transparent!important}
ha-card.chiaro .head .logo{background:#e8eef6;border:1px solid rgba(60,90,130,.2)}
ha-card.chiaro .head .title,ha-card.chiaro .head .tcol{color:#0f1b2e}
ha-card.chiaro .head .ver{color:#40566f}
.alert{border-radius:14px;padding:10px 12px;font-size:13px;font-weight:700;line-height:1.4;background:rgba(248,113,113,.12);border:1px solid rgba(248,113,113,.45);color:#fecaca}
.alert.rimb{background:rgba(250,204,21,.1);border-color:rgba(250,204,21,.45);color:#fde68a}
.fdd{position:relative;margin-bottom:0;z-index:50}
.fbtn{width:100%;text-align:left;border:1px solid rgba(143,195,230,.25);background:rgba(0,0,0,.25);color:#e8f1fb;border-radius:14px;padding:11px 14px;font:inherit;font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fbtn .car{float:right;color:#93a9c4;margin-left:6px}
.fmenu{position:absolute;left:0;right:0;top:calc(100% + 6px);background:#0f2238;border:1px solid rgba(143,195,230,.25);border-radius:14px;padding:6px;display:grid;grid-template-columns:1fr 1fr;gap:4px;box-shadow:0 10px 30px rgba(0,0,0,.6);max-height:260px;overflow:auto;z-index:60}
.fopt{display:flex;align-items:center;gap:6px;border:0;background:transparent;color:#e8f1fb;padding:8px 8px;border-radius:10px;font:inherit;font-size:12px;font-weight:700;text-align:left;min-width:0;white-space:nowrap}
.fopt i{width:12px;height:12px;border-radius:50%;border:2px solid var(--c);flex:none}
.fopt.on{background:color-mix(in srgb,var(--c) 18%,transparent)}
.fopt.on i{background:var(--c)}
.fopt small{margin-left:auto;color:#93a9c4;font-weight:600}
.chips{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin-bottom:10px}
.chips::-webkit-scrollbar{display:none}
.chip{flex:none;border:1px solid rgba(143,195,230,.3);background:rgba(255,255,255,.05);color:#cfe0f5;border-radius:999px;padding:7px 14px;font-size:13px;font-weight:700}
.chip.on{background:#fb923c;border-color:#fb923c;color:#1b1206}
.row{display:flex;flex-direction:column;gap:8px;padding:12px 12px 12px 14px;margin:0 0 10px;border-radius:16px;background:linear-gradient(165deg,rgba(255,255,255,.05),rgba(255,255,255,.02));border:1px solid rgba(148,190,230,.12);border-left:4px solid var(--c);cursor:pointer}
.rtop{display:flex;align-items:center;justify-content:space-between;gap:8px}
.rleft{display:flex;align-items:center;gap:8px;min-width:0;flex:1}
.pbadge{flex:none;font-size:12px;font-weight:800;color:#1b1206;padding:4px 10px;border-radius:999px}
.art{font-weight:800;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#f3f9ff}
.pz2{flex:none;font-weight:800;font-size:16px;color:#f3f9ff}
.rmid{display:flex;gap:6px}
.tpill{font-size:12px;font-weight:800;padding:4px 12px;border-radius:999px;color:#06202a}
.rbot{display:flex;align-items:center;gap:8px;justify-content:flex-end}
.info{width:30px;height:30px;border-radius:50%;background:rgba(255,255,255,.07);border:1px solid rgba(148,190,230,.2);display:flex;align-items:center;justify-content:center;font-size:13px;color:#cfe0f5;font-style:italic;font-weight:700;margin-right:auto}
.upd{font-size:12px;color:#93a9c4;margin-right:6px}
.row .st{font-size:12px;padding:5px 12px}
.nr{flex:none;min-width:44px;text-align:center;font-weight:800;font-size:13px;color:#fbbf24;background:rgba(251,191,36,.1);border-radius:10px;padding:6px 4px}
.mid{flex:1;min-width:0}
.sub{font-size:12px;color:#93a9c4;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rt{flex:none;text-align:right}
.st{display:inline-block;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;color:var(--c);background:color-mix(in srgb,var(--c) 16%,transparent);border:1px solid color-mix(in srgb,var(--c) 45%,transparent);white-space:nowrap}
.st.blink,.cd.blink{animation:blink 1s steps(2,start) infinite}
@keyframes blink{to{visibility:hidden}}
.pz{font-size:12px;color:#cfe0f5;margin-top:4px}
.tot{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:0 0 10px;max-width:50%}
@media (max-width:720px){.tot{max-width:100%}.srow{grid-template-columns:1fr}}
.tot div{border-radius:12px;padding:8px 10px;background:rgba(255,255,255,.05);border:1px solid rgba(148,190,230,.12);min-width:0}
.tot small{display:block;font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:#93a9c4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tot b{font-size:15px;white-space:nowrap}
.more{width:100%;margin-top:6px;border:1px dashed rgba(148,190,230,.3);background:none;color:#93a9c4;border-radius:12px;padding:8px;font-size:13px}
.msg{padding:14px;border-radius:14px;background:rgba(248,113,113,.1);border:1px solid rgba(248,113,113,.35);font-size:13px;line-height:1.5}
.empty{padding:18px 6px;text-align:center;color:#93a9c4;font-size:14px}

.ov{position:fixed;inset:0;z-index:99;background:rgba(3,10,20,.72);backdrop-filter:blur(4px);display:flex;align-items:flex-start;justify-content:center;padding:env(safe-area-inset-top,0) 0 0}
@media(min-width:600px){.ov{align-items:center}}
.dlg{width:100%;max-width:460px;max-height:92vh;overflow:auto;background:linear-gradient(165deg,#12304d,#0a1a2e);border:1px solid rgba(148,190,230,.2);border-radius:0 0 24px 24px;padding:18px 18px 22px;color:#e8f1fb;box-shadow:0 10px 50px rgba(0,0,0,.5)}
@media(min-width:600px){.dlg{border-radius:24px}}
.top{display:flex;align-items:center;justify-content:space-between;font-size:12px;color:#93a9c4;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
.x{border:0;background:rgba(255,255,255,.08);color:#cfe0f5;width:34px;height:34px;border-radius:50%;font-size:16px}
.x.rx{display:flex;align-items:center;justify-content:center;padding:0;line-height:1;border:2px solid #f87171;background:transparent;color:#f87171;border-radius:8px;width:34px;height:34px;margin-top:-10px;font-size:15px}
.bar{height:5px;border-radius:9px;background:rgba(255,255,255,.1);margin:10px 0 18px;overflow:hidden}
.bar i{display:block;height:100%;background:linear-gradient(90deg,#fb923c,#fbbf24);border-radius:9px;transition:width .25s}
.q{font-size:22px;font-weight:800;margin-bottom:12px}
.lbl{font-size:13px;color:#93a9c4;font-weight:700;margin:12px 0 6px}
.inp{width:100%;font:inherit;font-size:18px;padding:13px 14px;border-radius:14px;border:1.5px solid rgba(143,195,230,.35);background:rgba(0,0,0,.28);color:#fff;outline:none}
.inp:focus{border-color:#fb923c}
textarea.inp{min-height:90px;font-size:15px;resize:vertical}
.hint{font-size:12px;color:#93a9c4;margin-top:8px}
.err{font-size:13px;color:#fca5a5;margin-top:8px;font-weight:700}
.sug{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.btns{display:flex;gap:10px;margin-top:20px}
.btn{flex:1;border:0;border-radius:14px;padding:14px;font-weight:800;font-size:15px}
.btn.g{background:rgba(255,255,255,.09);color:#cfe0f5;flex:0 0 auto;padding:14px 18px}
.btn.p{background:linear-gradient(135deg,#fb923c,#fbbf24);color:#1b1206}
.sum{border-radius:14px;background:rgba(0,0,0,.25);padding:4px 12px}
.sum div{display:flex;justify-content:space-between;gap:12px;padding:7px 0;border-bottom:1px solid rgba(148,190,230,.08);font-size:14px}
.sum div:last-child{border:0}
.sum span{color:#93a9c4;flex:none}
.sum b{text-align:right;word-break:break-all}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.pair label{font-size:13px;color:#93a9c4;font-weight:700;display:block;margin-bottom:6px}
.tog{display:flex;gap:8px}
.tog button{flex:1;border:1px solid rgba(143,195,230,.3);background:rgba(255,255,255,.05);color:#cfe0f5;border-radius:14px;padding:12px;font-weight:800;font-size:15px}
.tog button.on{background:#fb923c;border-color:#fb923c;color:#1b1206}
.pills{display:flex;flex-wrap:wrap;gap:8px}
.pill{border:1px solid rgba(255,255,255,.15);border-radius:999px;padding:9px 14px;font-weight:800;font-size:14px;color:#1b1206;background:#2a3a52;opacity:.55;cursor:pointer}
.pill.on{opacity:1;box-shadow:0 0 0 2px #e8f1fb inset}
.pill.ask{opacity:1;background:#f97316 !important;color:#fff !important;box-shadow:0 0 0 2px #fbbf24 inset;animation:askBlink 1s ease-in-out infinite}
.pill.plain{background:#2a3a52;color:#cfe0f5}
.pill.plain.on{background:#fb923c;color:#1b1206}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.grid2 .pill{width:100%;text-align:center;border-radius:16px;padding:14px}
.plat{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px}
.plat div{display:flex;flex-direction:column;align-items:center;gap:6px;font-size:12px;font-weight:700}
.ico2{width:34px;height:34px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:17px}
.wrapsel{font-size:13px;color:#93a9c4;margin:8px 0}
.okw{text-align:center;padding:10px 0 4px}
.ck{width:84px;height:84px;margin:6px auto 14px;border-radius:50%;background:rgba(52,211,153,.15);border:2px solid #34d399;display:flex;align-items:center;justify-content:center;color:#34d399;--mdc-icon-size:46px;animation:pop .4s cubic-bezier(.2,1.6,.4,1)}
@keyframes pop{from{transform:scale(.3);opacity:0}to{transform:scale(1);opacity:1}}
.okw h2{margin:0 0 6px;font-size:22px}
.okw p{margin:0;color:#b6c8de;font-size:14px;line-height:1.5}
.sett{display:flex;flex-direction:column;gap:12px}
.sett label{font-size:13px;color:#cfe0f5;font-weight:700}
.sett small{display:block;font-size:12px;color:#93a9c4;font-weight:400;margin-top:2px}
.sett .inp{font-size:16px;padding:11px 12px}
.dcard{border-left:4px solid var(--c);background:rgba(255,255,255,.04);border-radius:16px;padding:12px;margin-bottom:12px}
.dtile{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px}
.dtile div{border:1px solid rgba(148,190,230,.18);border-radius:14px;padding:8px}
.dtile small{display:block;font-size:10px;font-weight:700;letter-spacing:.5px;color:#93a9c4}
.dtile b{font-size:15px}
.link{color:#60a5fa;text-decoration:underline;font-weight:700;word-break:break-all}
.dnext{width:100%;height:50px;border:0;border-radius:14px;background:#6ed3a0;color:#0f1b2e;font-weight:800;font-size:15px;margin-bottom:10px}
.dbtn{display:flex;gap:10px;margin-top:10px}
.dbtn button{flex:1;height:48px;border-radius:14px;border:0;font-weight:800;font-size:15px}
.dbtn .g{background:#1e293b;color:#cbd5e1;flex:0 0 auto;padding:0 18px}
.dbtn .p{background:linear-gradient(90deg,#f0a050,#f5c44e);color:#1c1408}
.dbtn .d{background:rgba(248,113,113,.14);color:#fca5a5;border:1px solid rgba(248,113,113,.4)}
.cd{font-size:12px;font-weight:800;padding:4px 10px;border-radius:999px;color:var(--c);border:1px solid color-mix(in srgb,var(--c) 45%,transparent);background:color-mix(in srgb,var(--c) 14%,transparent);white-space:nowrap}
@media(max-width:420px){.tot b{font-size:13px}.add{padding:10px}.add span{display:none}}
.ov.full{align-items:stretch;justify-content:stretch;padding:0;backdrop-filter:none;background:#0a1a2e}
.full-dlg{max-width:none;width:100%;height:100%;max-height:none;border-radius:0;overflow:auto;display:block;padding:14px 14px 10px;box-shadow:none;border:0}
.full-dlg .sum{flex:none;overflow:visible}
.prog{margin-bottom:4px}
.progn{display:inline-block;font-size:13px;font-weight:800;color:#fbbf24;background:rgba(251,191,36,.12);border:1px solid rgba(251,191,36,.35);border-radius:10px;padding:3px 10px}
.recbtn{display:block;text-align:center;text-decoration:none;background:#2dd4bf;color:#06202a;font-weight:800;font-size:14px;border-radius:14px;padding:10px 12px;margin:0}
.full-dlg .dbtn{margin-top:8px}
.rplats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:8px 0 10px}
.rplat{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11px;font-weight:700;color:#cfe0f5}
.rpb{font-size:12px;font-weight:800;color:#1b1206;padding:4px 10px;border-radius:999px;width:100%;text-align:center}
.tbl{overflow-x:auto;-webkit-overflow-scrolling:touch}
.thead,.trow{display:grid;grid-template-columns:52px 76px 112px minmax(110px,2fr) minmax(80px,1.1fr) minmax(110px,1.5fr) minmax(100px,1.2fr) 106px 76px 82px 74px minmax(200px,max-content) minmax(130px,1.4fr) 108px;align-items:center;gap:0;min-width:1420px;width:100%}
.thead{padding:6px 12px 6px 6px;font-size:10px;font-weight:800;letter-spacing:.8px;text-transform:uppercase;color:#7f95b2}
.thead .r,.trow .r{text-align:right;justify-self:stretch}
.thead span,.trow .c{padding:0 8px;min-width:0}
.thead span+span,.trow .c+.c{border-left:1px solid rgba(148,190,230,.18)}
.lrow{display:flex;gap:8px;margin:8px 0;align-items:center}
.lrow .inp{flex:1;min-width:0}
.rplats{display:flex;flex-wrap:wrap;gap:12px 48px;justify-content:flex-start;align-items:center;margin:8px 0 10px}
.rplat{display:flex;flex-direction:row;align-items:center;gap:6px;font-size:12px;font-weight:700;color:#cfe0f5}
.rplat svg{width:26px;height:26px;flex:none}
.dnrow{display:flex;gap:8px;margin-bottom:10px}
.dnrow .dnext{flex:1;margin-bottom:0}
.dnno{flex:0 0 auto !important;width:auto !important;background:#3a2a2a !important;color:#f0c8c8 !important;padding:0 14px}
.dnmod{background:#93c5fd !important;color:#0f1b2e !important}
.notebox{margin:10px 0;display:flex;flex-direction:column;gap:6px}
.notebox textarea{width:100%;box-sizing:border-box;resize:vertical}
.rplats{justify-content:flex-start;gap:12px 48px}
.pbtn{border:0;font:inherit;font-size:11px;font-weight:800;color:#1b1206;padding:3px 10px;border-radius:999px;cursor:pointer}
.dnrow .dnext,.dbtn button{height:40px;font-size:14px;margin-bottom:6px}
.dbtn{margin-bottom:6px}
.rbot{display:grid;grid-template-columns:1fr 1fr;gap:10px;align-items:start;margin-top:10px}
.rbot .notebox{margin:0;gap:6px}
.nlbl{color:#fbbf24;margin:0}
.linkbox{display:flex;gap:8px;align-items:stretch;margin-bottom:4px}
.linkbox .inp,.linkbox .recbtn{flex:1;min-width:0;font-size:14px;padding:10px 12px}
.linkbox .nsave{flex:none;width:60px;height:auto;align-self:stretch;border:0;border-radius:12px;background:#6ed3a0;color:#0f1b2e;font-weight:800;font-size:11px;line-height:1.15;padding:4px;cursor:pointer}
.nrow{display:flex;gap:8px;align-items:stretch}
.nrow textarea{flex:1;min-width:0}
.rbot .nrow textarea{height:auto;min-height:58px}
.nsave{flex:none;width:60px;height:auto;align-self:stretch;border:0;border-radius:12px;background:#6ed3a0;color:#0f1b2e;font-weight:800;font-size:11px;line-height:1.15;padding:4px;cursor:pointer}
.rbot textarea{height:58px;width:100%;box-sizing:border-box;resize:none}
.rrow{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.rrow3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px}
.rrow3.r2{grid-template-columns:1fr 1fr}
.rrow3 button{height:44px;border-radius:14px;border:0;font-weight:800;font-size:13px}
.rrow3 .p{background:#6ed3a0;color:#0f1b2e}
.rrow3 .d{background:rgba(248,113,113,.14);color:#fca5a5;border:1px solid rgba(248,113,113,.4)}
.rrow3 .g{background:#1e293b;color:#cbd5e1}

@keyframes warnBlink{0%,100%{box-shadow:0 0 0 0 rgba(251,191,36,0)}50%{box-shadow:0 0 0 3px rgba(251,191,36,.9)}}
.rrow3 .d.ask{background:rgba(248,113,113,.35);color:#fff;animation:askBlink 1s ease-in-out infinite}
@keyframes askBlink{0%,100%{box-shadow:0 0 0 0 rgba(248,113,113,0)}50%{box-shadow:0 0 0 3px rgba(248,113,113,.9)}}
@media (max-width:720px){
  .dlg{width:calc(100vw - 16px)!important;max-width:calc(100vw - 16px)!important;box-sizing:border-box;overflow-x:hidden}
  .dlg input,.dlg select,.dlg textarea,.dlg .grid2>*{min-width:0;max-width:100%;box-sizing:border-box}
  .rplats{flex-wrap:nowrap!important;justify-content:space-evenly;gap:4px 14px}
  .rplat{font-size:10px;gap:3px;min-width:0}
  .rplat svg{width:20px;height:20px}
  .pbtn{font-size:10px;padding:2px 6px}
  .plat{gap:4px}
  .plat div{font-size:10px}
  .rbot{grid-template-columns:1fr;gap:8px}
  .rrow3{gap:6px}
  .rrow3 button{font-size:12px;height:42px;padding:0 4px}
  .rrow{gap:6px}
}
.rrow .dnext{margin:0}
.dnedit{background:linear-gradient(90deg,#f0a050,#f5c44e) !important;color:#1c1408 !important}
.full-dlg .sum div{padding:10px 8px}
.full-dlg .sum b{font-size:15px}
.full-dlg .sum div.alt{background:rgba(148,190,230,.09);border-radius:8px}
.full-dlg{display:flex;flex-direction:column}
.full-dlg .rbot{margin-top:auto}
.full-dlg .dcard{margin-bottom:8px}
.dcd{display:flex;justify-content:flex-end;margin-top:6px}
.rcol{display:flex;flex-direction:column;gap:8px}
.rcol .dnext{margin:0;height:40px;font-size:13px}
.rcol .dnext.ask{animation:askBlink 1s ease-in-out infinite;background:#f97316;color:#fff}
@keyframes wipeA{from{background-size:0% 100%}to{background-size:100% 100%}}
@keyframes wipeB{from{background-size:0% 100%}to{background-size:100% 100%}}
.rfoot{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-top:10px}
.rfoot button{height:46px;border-radius:14px;border:0;font-weight:800;font-size:14px}
.rfoot .p{background:#6ed3a0;color:#0f1b2e}
.rfoot .d{background:rgba(248,113,113,.14);color:#fca5a5;border:1px solid rgba(248,113,113,.4)}
.rfoot .g{background:#1e293b;color:#cbd5e1}
.vblue{color:#60a5fa;font-weight:800;font-size:15px}
.cdd{width:100%;display:flex;align-items:center;gap:10px;background:#0f2238;color:#e6f0fb;border:1px solid rgba(143,195,230,.25);border-radius:14px;padding:12px 14px;font-weight:800;font-size:14px;text-align:left;cursor:pointer}
.cdd .car{margin-left:auto;color:#93a9c4}
.cdot{width:10px;height:10px;border-radius:50%;flex:none}
.cmenu{margin-top:6px;background:#0f2238;border:1px solid rgba(143,195,230,.25);border-radius:14px;padding:6px;display:grid;gap:4px;box-shadow:0 10px 30px rgba(0,0,0,.6)}
.copt{display:flex;align-items:center;gap:10px;background:transparent;border:0;border-radius:10px;padding:11px 12px;color:var(--c);font-weight:800;font-size:14px;text-align:left;cursor:pointer}
.copt i{width:10px;height:10px;border-radius:50%;background:var(--c);flex:none}
.copt:hover{background:rgba(255,255,255,.06)}
.cgrid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:6px}
.csel{padding:14px 10px;border-radius:14px;border:1px solid var(--c);background:color-mix(in srgb,var(--c) 18%,transparent);color:var(--c);font-weight:800;font-size:14px;cursor:pointer;opacity:.5;transition:opacity .15s}
.csel.on{opacity:1;box-shadow:0 0 0 2px var(--c) inset}
.tgrp{display:inline-flex;gap:6px}
.tg{border:1px solid rgba(148,190,230,.3);background:rgba(255,255,255,.04);color:#93a9c4;border-radius:10px;padding:4px 12px;font:inherit;font-size:12px;font-weight:800}
.tg.on{background:#6ed3a0;color:#0f1b2e;border-color:#6ed3a0}
.tg.conf{background:#fb923c;color:#1b1206;border-color:#fb923c}
.vred{color:#f87171;font-weight:800}
.vblue{color:#60a5fa;font-weight:800;font-size:15px}
.vpill{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:800}
.vgreen{color:#34d399;font-weight:800}
.vorange{color:#fb923c;font-weight:800}
.asinl{text-decoration:none;font-weight:700}
.asinl:hover{text-decoration:underline}
.cpy{display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;margin-left:6px;width:26px;height:26px;padding:0;border-radius:8px;border:1px solid rgba(148,190,230,.3);background:rgba(255,255,255,.06);color:#93a9c4;cursor:pointer}
.cpy ha-icon{--mdc-icon-size:15px}
.cpy:hover{color:#e8f1fb;border-color:rgba(148,190,230,.6)}
.cpy.ok{background:#34d399;color:#06202a;border-color:#34d399}
.arr{color:#fbbf24;font-weight:900;align-self:center;padding:0 2px}
.thead .sort{cursor:pointer;user-select:none}
.thead .sort:hover{color:#e6f0fb}
.trow.alt{background:rgba(96,165,250,.17)}
.trow .asinl{color:#60a5fa;text-decoration:none;font-weight:600}
.trow .asinl:hover{text-decoration:underline}
@media (max-width:720px){.thead{display:none}.tbl{overflow-x:visible}.trow{min-width:0;display:flex;flex-wrap:wrap;gap:6px 12px;padding:10px 12px}.trow .c{white-space:normal;overflow:visible;text-overflow:clip}.trow .art{flex-basis:100%;font-size:15px;white-space:normal}.trow .ven{flex:1 1 auto}.trow .c.r{margin-left:auto}}
.trow{padding:6px 12px 6px 6px;margin:0 0 6px;border-radius:12px;background:linear-gradient(165deg,rgba(255,255,255,.05),rgba(255,255,255,.02));border:1px solid rgba(148,190,230,.12);border-left:4px solid var(--c);cursor:pointer;font-size:13px;color:#e6f0fb}
.trow:hover{background:rgba(255,255,255,.07)}
.trow .c{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.trow .nr{font-weight:800;color:#fbbf24;justify-self:start;text-align:left;padding-left:4px;margin:0}
.trow .art{font-weight:700;color:#f3f9ff}
.trow .ven{font-weight:700;color:#f472b6}
.trow .ord,.trow .asin{color:#60a5fa;font-weight:600}
.trow .pz{font-weight:800;color:#f87171}
.trow .rb{color:#34d399}
.trow .agg,.trow .avv{color:#93a9c4;font-size:12px}
.trow .tpill{font-size:11px;font-weight:800;padding:3px 10px;border-radius:999px;color:#06202a;display:inline-block;text-align:center}
.trow .pbadge{font-size:11px;font-weight:800;color:#1b1206;padding:3px 9px;border-radius:999px}
.trow .st{font-size:11px;padding:3px 9px}
.trow .avv .cd{font-size:11px;padding:2px 8px}
.rbtn{display:inline-block;font-size:12px;font-weight:800;color:#e6f0fb;padding:4px 10px;border-radius:10px;border:1px solid rgba(148,190,230,.3);background:rgba(255,255,255,.05);white-space:nowrap}
.ver{font-size:11px;color:#7f95b2;margin-top:2px}
/* v1.0.28 — allineamento colonne, NR, pulsante riepilogo, note compatte */
.thead{border:1px solid transparent;border-left:4px solid transparent}
.thead,.trow{padding:6px 12px 6px 2px;grid-template-columns:52px 76px 112px minmax(110px,2fr) minmax(80px,1.1fr) minmax(110px,1.5fr) minmax(100px,1.2fr) 106px 76px 82px 74px minmax(200px,max-content) minmax(130px,1.4fr) 124px;min-width:1436px}
.thead span:first-child,.trow .nr{padding-left:0}
.trow .c:last-child{overflow:visible}
.trow .rbtn{padding:4px 8px}
.rbot{margin-top:4px;gap:6px}
.notebox{margin:0;gap:4px}
.linkbox{margin-bottom:0}
.rbot .nlbl{margin:2px 0 0}
.rbot .nrow textarea{height:38px;min-height:38px;max-height:38px}
.rbot textarea{height:38px}
/* v1.0.29 — link e note stessa altezza, pulsanti corti e colorati diversi */
.rbot .linkbox .inp,.rbot .nrow textarea{height:36px;min-height:36px;max-height:36px;padding:6px 12px;font-size:14px;line-height:1.3;resize:none;overflow:hidden}
.rbot .nrow textarea{width:100%}
.rbot .linkbox,.rbot .nrow{align-items:center}
.rbot .linkbox .nsave,.rbot .nrow .nsave{align-self:center;height:18px;width:72px;padding:0 6px;font-size:10px;line-height:18px;white-space:nowrap;border-radius:9px}
.rbot .linkbox .nsave{background:#38bdf8;color:#06202a}
.rbot .nrow .nsave{background:#fb923c;color:#1b1206}
.pastez{border:1.5px dashed rgba(143,195,230,.4);border-radius:14px;padding:14px;text-align:center;color:#93a9c4;font-size:14px;font-weight:700;margin-top:6px;outline:none;cursor:text}
.pastez small{font-weight:400;font-size:12px}
.pastez:focus{border-color:#fb923c;color:#e8f1fb}
.rbot .nrow textarea{height:44px;min-height:44px;max-height:44px}
.rbot .nrow .nsave{height:auto;align-self:stretch;width:72px;font-size:11px;line-height:1.15;white-space:normal}
.rbot .linkbox .fotobtn{background:#c4b5fd;color:#1e1b4b}
.rbot .linkbox .fotobtn + .fotobtn{background:#86efac;color:#052e16}
.tcol{flex:1;min-width:0;display:flex;flex-direction:column}
.title{flex:none}
.ver{margin-top:2px}
ha-card.chiaro{background:linear-gradient(165deg,#f4f8fd 0%,#e4edf7 100%);color:#0f1b2e;border-color:rgba(60,90,130,.2)}
ha-card.chiaro .title,ha-card.chiaro .q{color:#0f1b2e}
ha-card.chiaro .ver,ha-card.chiaro .lbl,ha-card.chiaro .hint,ha-card.chiaro .sub,ha-card.chiaro .wrapsel,ha-card.chiaro .top,ha-card.chiaro .empty,ha-card.chiaro .more,ha-card.chiaro .tot small,ha-card.chiaro .fopt small,ha-card.chiaro .fbtn .car,ha-card.chiaro .thead,ha-card.chiaro .sum span,ha-card.chiaro .dtile small,ha-card.chiaro .rplat,ha-card.chiaro .pastez{color:#40566f}
ha-card.chiaro .ico,ha-card.chiaro .x{background:rgba(15,27,46,.08);color:#24364f}
ha-card.chiaro .search,ha-card.chiaro .fbtn,ha-card.chiaro .inp{background:#fff;color:#0f1b2e;border-color:rgba(60,90,130,.35)}
ha-card.chiaro .fmenu{background:#fff;border-color:rgba(60,90,130,.3)}
ha-card.chiaro .fopt{color:#0f1b2e}
ha-card.chiaro .tot div,ha-card.chiaro .dtile div,ha-card.chiaro .dcard,ha-card.chiaro .sum{background:rgba(255,255,255,.75);border-color:rgba(60,90,130,.18)}
ha-card.chiaro .trow{background:linear-gradient(165deg,#ffffff,#f1f6fc);border-color:rgba(60,90,130,.15);color:#0f1b2e}
ha-card.chiaro .trow:hover{background:#fff}
ha-card.chiaro .trow.alt{background:rgba(96,165,250,.14)}
ha-card.chiaro .trow .art{color:#0f1b2e}
ha-card.chiaro .thead span+span,ha-card.chiaro .trow .c+.c{border-left-color:rgba(60,90,130,.18)}
ha-card.chiaro .rbtn{color:#0f1b2e;background:rgba(255,255,255,.9);border-color:rgba(60,90,130,.3)}
ha-card.chiaro .dlg{background:linear-gradient(165deg,#f7fafe,#e4edf7);color:#0f1b2e;border-color:rgba(60,90,130,.2)}
ha-card.chiaro .sum div{border-color:rgba(60,90,130,.12)}
ha-card.chiaro .sum div.alt{background:rgba(96,165,250,.1)}
ha-card.chiaro .sum b{color:#0f1b2e}
ha-card.chiaro .sett label{color:#24364f}
ha-card.chiaro .sett small{color:#40566f}
ha-card.chiaro .g,ha-card.chiaro .btn.g,ha-card.chiaro .rrow3 .g,ha-card.chiaro .rfoot .g,ha-card.chiaro .dbtn .g{background:#dfe8f3;color:#24364f}
ha-card.chiaro .tog button{background:#fff;color:#24364f;border-color:rgba(60,90,130,.3)}
ha-card.chiaro .more{border-color:rgba(60,90,130,.3)}
ha-card.chiaro .pastez{background:rgba(255,255,255,.6);border-color:rgba(60,90,130,.35)}
ha-card.chiaro .msg{color:#7f1d1d}
/* v1.0.34 — riepilogo tutto a schermo, card in 50%, pulsanti foto più visibili */
.full-dlg{padding:10px 12px 8px;overflow:hidden}
.full-dlg .top{margin-bottom:2px}
.full-dlg .dcard{padding:8px 12px;margin-bottom:6px}
.full-dlg .dcard .q{font-size:17px;margin:2px 0}
.full-dlg .dcard .cd{margin-left:8px;vertical-align:middle}
.full-dlg .dtile{width:50%;margin:0 0 6px;grid-template-columns:repeat(3,1fr);justify-self:start}
.full-dlg .dtile div{padding:5px 8px}
.full-dlg .dtile b{font-size:14px}
.full-dlg .rplats{margin:2px 0 4px}
.full-dlg .sum div{padding:4px 8px;font-size:13px}
.full-dlg .sum b{font-size:13px}
.full-dlg .alert{padding:6px 10px;margin:0 0 6px;font-size:12px}
.full-dlg .rbot{margin-top:4px}
.full-dlg .dnext{height:38px;font-size:14px;margin-bottom:6px}
.full-dlg .rrow3 button,.full-dlg .rfoot button,.full-dlg .rcol .dnext{height:40px}
.rbot .linkbox .inp{height:36px}
.rbot .linkbox .nsave{height:30px;width:auto;min-width:78px;padding:0 10px;font-size:12px;line-height:30px;white-space:nowrap;align-self:center;border-radius:10px}
/* v1.0.36 — mobile: card in stile precedente (profilo e prezzo in alto, riepilogo e stato in basso) */
@media (max-width:720px){
  .thead{display:none}
  .thead,.trow{min-width:0;width:auto;padding:0}
  .trow{display:grid;grid-template-columns:1fr auto auto;grid-template-areas:"profilo . pz" "art art art" "nr ven data" "ord ord ord" "asin asin asin" "tipo . rb" "riep . stato" "avv avv avv";gap:4px 8px;padding:10px 12px;align-items:center}
  .trow .c{border-left:none;padding:0;overflow:visible;white-space:normal;text-overflow:clip;font-size:12px}
  .trow > :nth-child(1){grid-area:nr}
  .trow > :nth-child(2){grid-area:data}
  .trow > :nth-child(3){grid-area:profilo}
  .trow > :nth-child(4){grid-area:art;font-size:16px;font-weight:800}
  .trow > :nth-child(5){grid-area:ven}
  .trow > :nth-child(6){grid-area:ord}
  .trow > :nth-child(7){grid-area:asin}
  .trow > :nth-child(8){grid-area:tipo;justify-self:start}
  .trow > :nth-child(9){grid-area:pz;justify-self:end;font-size:18px;font-weight:800}
  .trow > :nth-child(10){grid-area:rb;justify-self:end;font-size:12px}
  .trow > :nth-child(11),.trow > :nth-child(13){display:none}
  .trow > :nth-child(12){grid-area:stato;justify-self:end}
  .trow > :nth-child(14){grid-area:avv;justify-self:start}
  .trow > :nth-child(15){grid-area:riep;justify-self:start}
}
.ibtn{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:50%;background:rgba(96,165,250,.18);color:#7dd3fc;border:1px solid rgba(96,165,250,.45);--mdc-icon-size:20px}
.btn.ok{background:linear-gradient(135deg,#16a34a,#22c55e);color:#fff}
.btn.no{background:linear-gradient(135deg,#dc2626,#ef4444);color:#fff}
ha-card.chiaro{background:linear-gradient(165deg,#ffffff 0%,#f3f7fc 100%);color:#0f1b2e;border:1px solid rgba(60,90,130,.18)}
ha-card.chiaro .w,ha-card.chiaro .dlg{color:#0f1b2e}
ha-card.chiaro .dlg{background:#ffffff;border-color:rgba(60,90,130,.18);box-shadow:0 18px 40px rgba(30,60,100,.18)}
ha-card.chiaro .ov{background:rgba(226,236,248,.72);backdrop-filter:blur(3px)}
ha-card.chiaro .title,ha-card.chiaro .q,ha-card.chiaro .art,ha-card.chiaro .sum b{color:#0f1b2e}
ha-card.chiaro .ver,ha-card.chiaro .lbl,ha-card.chiaro .hint,ha-card.chiaro .sub,ha-card.chiaro .wrapsel,ha-card.chiaro .top,ha-card.chiaro .empty,ha-card.chiaro .more,ha-card.chiaro .tot small,ha-card.chiaro .fopt small,ha-card.chiaro .fbtn .car,ha-card.chiaro .thead,ha-card.chiaro .sum span,ha-card.chiaro .dtile small,ha-card.chiaro .rplats,ha-card.chiaro .pastez,ha-card.chiaro .sett small,ha-card.chiaro .trow .c{color:#40566f}
ha-card.chiaro .trow .c{color:#24364f}
ha-card.chiaro .c.nr,ha-card.chiaro .trow .c.r{color:#0f1b2e}
ha-card.chiaro .ico,ha-card.chiaro .x{background:#e8eef6;color:#24364f;border:1px solid rgba(60,90,130,.15)}
ha-card.chiaro .search,ha-card.chiaro .fbtn,ha-card.chiaro .inp,ha-card.chiaro .sett .inp,ha-card.chiaro .chip{background:#ffffff;color:#0f1b2e;border:1px solid rgba(60,90,130,.32)}
ha-card.chiaro .search::placeholder,ha-card.chiaro .inp::placeholder{color:#7a8ca3}
ha-card.chiaro .fmenu{background:#ffffff;border:1px solid rgba(60,90,130,.25);box-shadow:0 12px 28px rgba(30,60,100,.16)}
ha-card.chiaro .fopt{color:#0f1b2e}
ha-card.chiaro .tot div,ha-card.chiaro .dtile div,ha-card.chiaro .dcard,ha-card.chiaro .sum div,ha-card.chiaro .notebox{background:#ffffff;border-color:rgba(60,90,130,.16)}
ha-card.chiaro .sum div{border-bottom:1px solid rgba(60,90,130,.10)}
ha-card.chiaro .trow{background:#ffffff;border:1px solid rgba(60,90,130,.16);border-left:4px solid var(--c);color:#0f1b2e;box-shadow:0 1px 2px rgba(30,60,100,.06)}
ha-card.chiaro .trow.alt{background:#f5f9ff}
ha-card.chiaro .trow:hover{background:#eef5ff}
ha-card.chiaro .thead span+span,ha-card.chiaro .trow .c+.c{border-left-color:rgba(60,90,130,.14)}
ha-card.chiaro .rbtn,ha-card.chiaro .more{background:#ffffff;color:#24364f;border-color:rgba(60,90,130,.3)}
ha-card.chiaro .ibtn{background:#e6f0fd;color:#1d4ed8;border-color:rgba(37,99,235,.35)}
ha-card.chiaro .dcard{box-shadow:0 1px 2px rgba(30,60,100,.06)}
ha-card.chiaro .btn.g{background:#e8eef6;color:#24364f;border:1px solid rgba(60,90,130,.18)}
ha-card.chiaro .pill{background:#e2e9f2;color:#24364f}
ha-card.chiaro .pill.plain{background:#e2e9f2;color:#24364f}
ha-card.chiaro .pill.plain.on{background:#fb923c;color:#1b1206}
ha-card.chiaro .tg,ha-card.chiaro .tog button{background:#ffffff;color:#24364f;border:1px solid rgba(60,90,130,.3)}
ha-card.chiaro .tg.on,ha-card.chiaro .tog button.on{background:#fb923c;color:#1b1206;border-color:#fb923c}
ha-card.chiaro .bar{background:rgba(60,90,130,.14)}
ha-card.chiaro .okw h2,ha-card.chiaro .okw p{color:#0f1b2e}
ha-card.chiaro a.link,ha-card.chiaro .asinl,ha-card.chiaro .trow a{color:#0b6e8a}
ha-card.chiaro .rbot .linkbox .fotobtn{background:#ddd6fe;color:#3b0764}
ha-card.chiaro .alert{background:#fff7ed;color:#9a3412;border-color:#fdba74}
ha-card.chiaro .err{color:#b91c1c}
ha-card.chiaro .pastez{background:#fbfdff;border-color:rgba(60,90,130,.35)}
ha-card.chiaro .pastez:focus{border-color:#fb923c;color:#0f1b2e}

.clk{display:flex;flex-direction:column;align-items:flex-end;justify-content:center;margin-right:2px;line-height:1.15}
.clk b{font-size:17px;color:#e8f1fb;font-weight:800;font-variant-numeric:tabular-nums}
.clk span{font-size:11px;color:#93a9c4;text-transform:capitalize;white-space:nowrap}
.ico.cal{width:38px}
.toprow{display:flex;gap:8px;align-items:stretch;margin-bottom:10px}
.toprow .tot-wrap{width:50%;flex:none;min-width:0}
.toprow .tot-wrap .tot{margin:0}
.toprow .srow{flex:1;min-width:0;margin-bottom:0;grid-template-columns:1fr 1fr;align-items:stretch}
.toprow .srow .search,.toprow .srow .fdd,.toprow .srow .fbtn{min-width:0;height:100%;box-sizing:border-box}
@media (min-width:721px){
  .thead,.trow{grid-template-columns:52px 76px 112px minmax(110px,2fr) minmax(80px,1.1fr) minmax(110px,1.5fr) minmax(100px,1.2fr) 106px 76px 82px 74px minmax(200px,max-content) minmax(200px,2.4fr) 84px}
}
.trow .pz,.trow .rb,.trow .c.r{font-size:15px;font-weight:800}
.rbot .nrow textarea{height:52px;min-height:52px;max-height:52px;background:rgba(0,0,0,.22)}
.rbot .nrow textarea::placeholder{color:rgba(147,169,196,.55);font-weight:700}
@media (max-width:720px){.toprow{flex-direction:column}.toprow .tot-wrap{width:100%}}
ha-card.chiaro .clk b{color:#0f1b2e}
ha-card.chiaro .clk span{color:#40566f}
ha-card.chiaro .rbot .nrow textarea{background:#ffffff}
ha-card.chiaro .rbot .nrow textarea::placeholder{color:#7a8ca3}

.clk b{font-size:26px;line-height:1}
.clk span{font-size:13px;margin-top:3px}
.fv{width:auto!important;max-width:94vw;max-height:none;overflow:visible;padding:10px 12px 12px}
.fvimg{display:block;max-width:90vw;max-height:calc(100vh - 90px);width:auto;height:auto;object-fit:contain;margin:6px auto 0;border-radius:10px}
.calpop{width:300px!important;max-width:92vw;padding:12px 14px 14px;margin:auto}
.calh{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:15px}
.calh b{color:#e8f1fb}
.calg{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-top:10px;text-align:center}
.calg div{font-size:13px;padding:7px 0;border-radius:9px;color:#cfe0f5;position:relative}
.calg .wd{font-weight:800;font-size:11px;color:#93a9c4}
.calg .today{background:#fb923c;color:#1b1206;font-weight:800}
.calg .mk::after{content:'';position:absolute;left:50%;bottom:2px;transform:translateX(-50%);width:5px;height:5px;border-radius:50%;background:#34d399}
.nwrap{position:relative;flex:1;min-width:0;display:flex}
.nwrap .nta{background:transparent!important}
.nbg{position:absolute;right:14px;top:50%;transform:translateY(-50%);font-size:34px;line-height:1;font-weight:900;letter-spacing:1px;color:rgba(147,169,196,.16);pointer-events:none;user-select:none}
ha-card.chiaro .calh b,ha-card.chiaro .calg div{color:#24364f}
ha-card.chiaro .calg .today{color:#1b1206}
ha-card.chiaro .nbg{color:rgba(60,90,130,.14)}
ha-card.chiaro .calg .wd{color:#40566f}
/* v1.0.40 */
ha-card{overflow-x:clip}
.dlg,.ov{overscroll-behavior:contain}
.thead{font-size:20px;letter-spacing:.2px}
@media (min-width:721px){
  .thead span:first-child,.trow .nr{padding-left:8px}
  .calpop{width:440px!important;padding:18px 20px 20px}
  .calh{font-size:19px}
  .calh .x{width:40px;height:40px}
  .calg{gap:6px;margin-top:14px}
  .calg div{font-size:16px;padding:12px 0}
  .calg .wd{font-size:13px}
}
@media (max-width:720px){
  .clk{display:none}
  .calpop{width:calc(100vw - 24px)!important;max-width:calc(100vw - 24px)!important;padding:14px}
  .calg div{font-size:16px;padding:12px 0}
  .calg{gap:6px}
}
.fbtn{white-space:normal;overflow:visible;text-overflow:clip;height:auto;min-height:46px;line-height:1.45;display:flex;align-items:center;justify-content:space-between;gap:8px}
.fbtn .car{flex:none}
.toprow .srow .fdd{height:auto}
.rbot{align-items:stretch}
.rbot .notebox{display:flex;flex-direction:column;height:100%;margin:0}
.rbot .nrow{flex:1;display:flex;align-items:stretch;min-height:0}
.rbot .nwrap{flex:1;min-height:0}
.rbot .nwrap .nta{height:100%!important;min-height:100%!important;max-height:none!important}
.rbot .nrow .nsave{align-self:stretch;height:auto}
ha-card.chiaro .fbtn{background:#ffffff;color:#0f1b2e}

/* v1.0.41 */
.thead{font-size:16px;letter-spacing:.2px}
.rhead{display:flex;align-items:center;gap:12px}
.rhead .rtitle{flex:1;min-width:0}
.rhead .dtile{width:50%;flex:none;margin:0}
@media (max-width:720px){.rhead{flex-direction:column;align-items:stretch}.rhead .dtile{width:100%}}
.toprow .srow .fbtn{height:auto!important;max-height:none!important;overflow:visible!important;min-height:100%}
.toprow .srow .fdd{height:auto}

/* v1.0.43 */
/* riepilogo più in basso: la parte alta non è tagliata dalla barra di stato */
.ov.full{padding-top:calc(env(safe-area-inset-top,0px) + 40px);overscroll-behavior:contain}
/* niente pull-to-refresh del browser/app quando si trascina il riepilogo verso il basso */
.full-dlg{overscroll-behavior:contain;overscroll-behavior-y:contain}
/* filtri: tutti quelli attivi visibili */
.toprow .srow .fbtn{display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:space-between}
.fpill{display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;border:1px solid var(--c);color:var(--c);background:rgba(255,255,255,.06);font-size:12px;font-weight:800;line-height:1.3;white-space:nowrap}
ha-card.chiaro .fpill{background:rgba(0,0,0,.04)}
/* card mobile: prezzo rosso / rimborso verde / pagato arancio a destra, progressivo in alto a sinistra */
@media (max-width:720px){
  .trow{display:grid!important;grid-template-columns:auto auto 1fr auto auto;grid-template-areas:"nr nr nr nr pz" "prof art art art rb" "ven ven data data co" "ord ord ord ord co" "asin asin asin asin co" "info tipo avv agg stato";gap:4px 8px;align-items:center}
  .trow > :nth-child(2){grid-area:data;justify-self:end}
  .trow > :nth-child(11){display:block!important;grid-area:co;justify-self:end;align-self:start;font-size:18px;font-weight:800}
  .trow > :nth-child(13){display:block!important;grid-area:agg;justify-self:end;font-size:12px}
  .trow > :nth-child(15){grid-area:info;justify-self:start}
  .trow > :nth-child(1){justify-self:start;font-size:12px}
  .trow > :nth-child(3){justify-self:start}
  .trow > :nth-child(9){justify-self:end;align-self:start}
  .trow > :nth-child(10){justify-self:end;align-self:start;font-size:18px;font-weight:800}
  .trow > :nth-child(14){justify-self:start}
}
/* v1.0.45 — mobile: griglia esplicita, 4 colonne */
@media (max-width:720px){
  .trow{display:grid!important;grid-template-columns:auto auto 1fr auto;grid-template-areas:"nr nr nr pz" "prof art art rb" "ven data data co" "ord ord ord co" "asin asin asin co" "info tipo agg stato" "avv avv avv avv";gap:6px 10px;align-items:center}
  .trow > span{border-left:0!important;box-shadow:none!important;background:none}
  .trow > :nth-child(1){grid-area:nr;justify-self:start;font-size:13px}
  .trow > :nth-child(2){grid-area:data;justify-self:end;font-size:12px}
  .trow > :nth-child(3){grid-area:prof;justify-self:start}
  .trow > :nth-child(4){grid-area:art;justify-self:start;font-size:16px;font-weight:800;white-space:normal;overflow:visible;text-overflow:clip;min-width:0}
  .trow > :nth-child(5){grid-area:ven;justify-self:start;font-size:12px}
  .trow > :nth-child(6){grid-area:ord;justify-self:start;font-size:12px;white-space:normal;overflow:visible}
  .trow > :nth-child(7){grid-area:asin;justify-self:start}
  .trow > :nth-child(8){grid-area:tipo;justify-self:start;font-size:11px;white-space:nowrap}
  .trow > :nth-child(8) .tpill{padding:3px 9px;font-size:11px;white-space:nowrap}
  .trow > :nth-child(9){grid-area:pz;justify-self:end;align-self:start;font-size:18px;font-weight:800;color:#f87171}
  .trow > :nth-child(10){grid-area:rb;justify-self:end;align-self:start;font-size:18px;font-weight:800}
  .trow > :nth-child(11){display:block!important;grid-area:co;justify-self:end;align-self:start;font-size:18px;font-weight:800}
  .trow > :nth-child(12){grid-area:stato;justify-self:end}
  .trow > :nth-child(13){display:block!important;grid-area:agg;justify-self:end;font-size:12px;color:#93a9c4}
  .trow > :nth-child(14){grid-area:avv;justify-self:start}
  .trow > :nth-child(15){grid-area:info;justify-self:start}
}
/* v1.0.47 — pulsante filtri basso; filtri attivi che scorrono da destra a sinistra */
.toprow .srow .fbtn{display:flex!important;flex-wrap:nowrap!important;align-items:center;justify-content:space-between;gap:8px;height:46px!important;min-height:46px!important;max-height:46px!important;padding:0 12px 0 14px;overflow:hidden!important}
.toprow .srow .fdd{height:auto}
.fmarq{flex:1;min-width:0;height:100%;position:relative;overflow:hidden;container-type:inline-size;display:block}
.ftrk{position:absolute;left:0;top:50%;transform:translateY(-50%);display:inline-flex;align-items:center;gap:6px;white-space:nowrap;animation:fscroll 10s linear infinite;will-change:transform}
@keyframes fscroll{from{transform:translateY(-50%) translateX(100cqw)}to{transform:translateY(-50%) translateX(-100%)}}
@media (prefers-reduced-motion:reduce){.ftrk{animation:none;transform:translateY(-50%)}}
.fbtn .car{flex:none}
/* v1.0.48 — bordo arancione lampeggiante quando un avviso è scaduto */
.trow.due{outline:2px solid #fb923c;outline-offset:-2px;animation:dueBlink 1.4s ease-in-out infinite}
@keyframes dueBlink{0%,100%{outline-color:#fb923c;box-shadow:0 0 0 rgba(251,146,60,0)}50%{outline-color:rgba(251,146,60,.25);box-shadow:0 0 16px rgba(251,146,60,.55)}}
@media (prefers-reduced-motion:reduce){.trow.due{animation:none}}
/* v1.0.48 — mobile: nome articolo accanto al progressivo, Natalia più grande, prezzi vicini, data acquisto nascosta */
@media (max-width:720px){
  .trow{grid-template-columns:auto auto 1fr auto;grid-template-areas:"nr art art pz" "prof ven ven rb" "ord ord ord co" "asin asin asin co" "info tipo agg stato" "avv avv avv avv";gap:3px 8px;align-items:center}
  .trow > :nth-child(2){display:none!important}
  .trow > :nth-child(1){grid-area:nr;justify-self:start;align-self:start;font-size:13px}
  .trow > :nth-child(4){grid-area:art;justify-self:start;align-self:start;margin-left:0;padding-left:0;font-size:16px;font-weight:800}
  .trow > :nth-child(3){grid-area:prof;justify-self:start;align-self:start;margin-top:-4px}
  .trow > :nth-child(3) .pbadge{font-size:14px;padding:3px 10px}
  .trow > :nth-child(5){grid-area:ven;justify-self:start;align-self:start;margin-top:-2px;font-size:13px}
  .trow > :nth-child(10){grid-area:rb;justify-self:end;align-self:start;line-height:1.1;margin-top:-2px}
  .trow > :nth-child(9){line-height:1.1}
  .trow > :nth-child(11){line-height:1.1;margin-top:-2px}
  .trow > :nth-child(8){justify-self:start;margin-left:-4px}
}
/* v1.0.50 — mobile compatto: avviso sopra lo stato, nome articolo su una riga, tipologia vicino alla "i" */
@media (max-width:720px){
  .trow{grid-template-columns:auto auto 1fr auto;grid-template-areas:"nr art art pz" "prof ven ven rb" "ord ord ord co" "asin asin asin avv" "info tipo agg stato";gap:2px 4px;align-items:center}
  .trow > :nth-child(4){grid-area:art;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;max-width:100%;font-size:15px;font-weight:800}
  .trow > :nth-child(14){grid-area:avv;justify-self:end;text-align:right;font-size:11px;line-height:1.2;max-width:100%}
  .trow > :nth-child(14) .cd{white-space:normal;text-align:right}
  .trow > :nth-child(8){grid-area:tipo;justify-self:start;margin-left:-6px}
  .trow > :nth-child(12){grid-area:stato;justify-self:end}
}
/* v1.0.51 — tipologia accanto alla "i", data non sovrapposta, progressivo più alto, articolo in corsivo */
@media (max-width:720px){
  .trow > :nth-child(1){position:relative;top:-4px}
  .trow > :nth-child(8){grid-area:tipo;justify-self:start;margin-left:0;white-space:nowrap;position:relative;z-index:1}
  .trow > :nth-child(13){grid-area:agg;justify-self:end;white-space:nowrap;font-size:12px;color:#93a9c4}
  .trow > :nth-child(4){font-style:italic;font-weight:700;letter-spacing:.3px;font-size:15px}
}
/* v1.0.52 — data aggiornamento visibile a destra della tipologia */
@media (max-width:720px){
  .trow{grid-template-columns:auto auto minmax(0,1fr) auto}
  .trow > :nth-child(8){grid-area:tipo;justify-self:start;margin-left:0;font-size:11px;padding:3px 9px}
  .trow > :nth-child(13){grid-area:agg;justify-self:start;white-space:nowrap;font-size:11px;margin-left:2px}
}
/* v1.0.53 — desktop: intestazioni più piccole; riepilogo con casella note uguale al link e 4 pulsanti in 2x2 */
@media (min-width:721px){
  .thead{font-size:11px!important;letter-spacing:.5px!important}
  .thead span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .rbot .notebox{display:grid;grid-template-columns:minmax(0,1fr) 130px 130px;grid-template-rows:40px 40px;gap:6px;align-items:stretch}
  .rbot .notebox .linkbox,.rbot .notebox .nrow{display:contents}
  .rbot .notebox > :not(.linkbox):not(.nrow){grid-column:1/-1}
  .rbot .notebox .linkbox .inp{grid-column:1;grid-row:1;width:100%;box-sizing:border-box;height:40px!important;min-height:40px!important;max-height:40px!important;padding:6px 12px}
  .rbot .notebox .nwrap{grid-column:1;grid-row:2;min-width:0;position:relative}
  .rbot .notebox .nwrap textarea{width:100%;box-sizing:border-box;height:40px!important;min-height:40px!important;max-height:40px!important;padding:6px 12px;resize:none;overflow:hidden;font-size:14px;line-height:1.3}
  .rbot .notebox .lkb{grid-column:2;grid-row:1}
  .rbot .notebox .fsb{grid-column:3;grid-row:1}
  .rbot .notebox .vdb{grid-column:2;grid-row:2}
  .rbot .notebox .sv{grid-column:3;grid-row:2}
  .rbot .notebox .lkb,.rbot .notebox .fsb,.rbot .notebox .vdb,.rbot .notebox .sv{width:100%;height:40px!important;min-height:40px!important;max-height:40px!important;box-sizing:border-box;margin:0;padding:4px 6px;font-size:12px;line-height:1.1;font-weight:800;white-space:normal;border:0;border-radius:12px;cursor:pointer}
  .rbot .notebox .lkb{background:#38bdf8;color:#06202a}
  .rbot .notebox .fsb{background:#c4b5fd;color:#1e1b4b}
  .rbot .notebox .vdb{background:#86efac;color:#052e16}
  .rbot .notebox .sv{background:#fb923c;color:#1b1206}
}
/* v1.0.54 — etichette brevi su mobile; riga Review vicino alla "i"; mobile: popup scorrevole e casella link leggibile; desktop: 3 pulsanti in una riga */
.bs{display:none}
@media (max-width:720px){
  .bl{display:inline}
  .bs{display:none}
  .trow > :nth-child(8),.trow > :nth-child(15){padding:0!important;margin:0!important}
  .trow > :nth-child(13){justify-self:end}
  .rbot .bl{display:none}
  .rbot .bs{display:inline}
  .ov.full{padding-top:calc(env(safe-area-inset-top,0px) + 12px)}
  .full-dlg{overflow-y:auto!important;max-height:calc(100dvh - env(safe-area-inset-top,0px) - 16px)}
  .rbot .linkbox{flex-wrap:wrap;gap:6px}
  .rbot .linkbox .inp{flex:1 1 100%;width:100%;height:40px!important;min-height:40px!important;max-height:40px!important;font-size:14px;padding:6px 12px}
  .rbot .linkbox .nsave{flex:1 1 0;height:36px!important;min-height:36px;width:auto;min-width:0;font-size:12px;line-height:1.1;white-space:normal;padding:2px 6px}
  .rbot .nrow textarea{height:64px!important;min-height:64px!important;max-height:64px!important}
  .rcol .rrow3.r3 button{font-size:11px;line-height:1.15;white-space:normal;padding:2px 4px;height:44px}
}
@media (min-width:721px){
  .rbot .rcol{display:flex;flex-direction:column;gap:6px}
  .rbot .rcol .rrow3.r3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
  .rbot .rcol .rrow3 button{height:40px!important;min-height:40px!important;max-height:40px!important;margin:0}
}
/* v1.0.55 — popup link (mobile), riepilogo mobile fisso senza scroll, desktop: info centrato, colonna più stretta, importi più grandi */
.lpop{position:fixed;inset:0;z-index:50;background:rgba(3,10,20,.72);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}
.lpbox{width:100%;max-width:420px;background:#14243a;border:1px solid rgba(148,190,230,.25);border-radius:16px;padding:14px;display:flex;flex-direction:column;gap:10px;box-sizing:border-box}
.lptitle{font-weight:800;font-size:14px;color:#e8f1fb}
.lpbox .inp{width:100%;box-sizing:border-box;height:44px;padding:8px 12px;font-size:14px}
.lpbtns{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.lpbtns .nsave,.lpbtns .g{width:100%;height:42px;border-radius:12px;font-size:13px;font-weight:800;border:0;margin:0}
.lpbtns .lkb{background:#38bdf8;color:#06202a}
.lpbtns .g{background:#1e293b;color:#cbd5e1}
@media (max-width:720px){
  .ov.full{padding-top:calc(env(safe-area-inset-top,0px) + 4px)}
  .full-dlg{height:calc(100dvh - env(safe-area-inset-top,0px) - 8px);max-height:none;overflow:hidden!important;display:flex;flex-direction:column;padding:8px 10px 6px;box-sizing:border-box}
  .full-dlg .top{margin-bottom:0}
  .full-dlg .dcard{padding:6px 10px;margin-bottom:4px}
  .full-dlg .dcard .q{font-size:15px;margin:2px 0}
  .full-dlg .dtile div{padding:3px 6px}
  .full-dlg .rplats{margin:1px 0 2px}
  .full-dlg .alert{padding:4px 8px;margin:0 0 4px;font-size:11px}
  .full-dlg .sum{flex:1 1 auto;min-height:0;overflow:hidden}
  .full-dlg .sum div{padding:2px 8px!important;font-size:12px}
  .full-dlg .sum b{font-size:12px}
  .full-dlg .rbot{flex:none;margin-top:4px}
  .rbot .linkbox .nsave{height:38px!important}
  .rbot .nrow textarea{height:60px!important;min-height:60px!important;max-height:60px!important}
  .rcol .rrow3 button{height:40px!important;min-height:40px!important;max-height:40px!important}
  .full-dlg .rbot .rcol{gap:4px}
}
@media (min-width:721px){
  .thead,.trow{grid-template-columns:52px 76px 112px minmax(110px,2fr) minmax(80px,1.1fr) minmax(110px,1.5fr) minmax(100px,1.2fr) 106px 76px 82px 74px minmax(200px,max-content) minmax(130px,1.4fr) 68px}
  .trow .c:has(.ibtn){display:flex;align-items:center;justify-content:center;padding:0!important}
  .full-dlg .dtile b{font-size:19px!important}
}
/* v1.0.56 — mobile: X non tagliata, nessuno spazio vuoto nel riquadro, Review accanto alla "i" */
@media (max-width:720px){
  .ov.full{padding-top:calc(env(safe-area-inset-top,0px) + 12px)}
  .full-dlg .top{padding-top:4px}
  .full-dlg .sum{flex:none;overflow:visible;min-height:0}
  .full-dlg{justify-content:flex-start}
  .full-dlg .rbot{margin-top:6px}
  .trow{grid-template-columns:40px auto minmax(0,1fr) auto;grid-template-areas:"nr art art pz" "prof prof ven rb" "ord ord ord co" "asin asin asin co" "info tipo agg stato" "avv avv avv avv"}
  .trow > :nth-child(3){grid-area:prof}
  .trow > :nth-child(5){grid-area:ven}
  .trow > :nth-child(15){grid-area:info;justify-self:center}
  .trow > :nth-child(8){grid-area:tipo;justify-self:start}
}
/* v1.0.57 — mobile riepilogo: note più alte con Salva note alla stessa altezza; più spazio profili→data; righe dei dettagli font +1 */
@media (max-width:720px){
  .full-dlg .rbot .nrow textarea{height:76px!important;min-height:76px!important;max-height:76px!important}
  .full-dlg .rbot .nrow .nsave{height:76px!important;min-height:76px!important;max-height:76px!important;align-self:stretch;margin:0}
  .full-dlg .rplats{margin:6px 0 8px}
  .full-dlg .sum div{padding:4px 8px!important;font-size:13px!important}
  .full-dlg .sum b{font-size:13px!important}
}
/* v1.0.59 — card mobile: articolo sulla riga del progressivo (alzato), avviso sopra lo stato, riga in basso: info · tipologia · data · stato */
@media (max-width:720px){
  .trow{grid-template-columns:40px auto minmax(0,1fr) auto;grid-template-areas:"nr art art pz" "prof prof ven rb" "ord ord ord co" "asin asin asin avv" "info tipo agg stato"}
  .trow > :nth-child(4){align-self:center;position:relative;top:-4px}
  .trow > :nth-child(14){grid-area:avv;justify-self:end;text-align:right;align-self:center}
  .trow > :nth-child(8),.trow > :nth-child(15),.trow > :nth-child(13),.trow > :nth-child(12){align-self:center}
}
/* v1.0.60 — desktop: Vedi e Salva note invertiti; pulsante Passa pulsa il testo; card mobile senza ASIN, ordine nella riga dell'ASIN */
.dnext.pulse{animation:txtPulse 1s ease-in-out infinite}
@keyframes txtPulse{0%,100%{color:#0f1b2e}50%{color:#ffffff}}
@media (prefers-reduced-motion:reduce){.dnext.pulse{animation:none}}
@media (min-width:721px){
  .rbot .notebox .sv{grid-column:2;grid-row:2}
  .rbot .notebox .vdb{grid-column:3;grid-row:2}
}
@media (max-width:720px){
  .trow{grid-template-columns:40px auto minmax(0,1fr) auto;grid-template-areas:"nr art art pz" "prof prof ven rb" ". . . co" "ord ord ord avv" "info tipo agg stato"}
  .trow > :nth-child(7){display:none!important}
  .trow > :nth-child(6){grid-area:ord;justify-self:start;align-self:center}
}
/* v1.0.63 — mobile: venditore a sinistra e più grande, sulla riga sotto il profilo; desktop: popup più grandi */
@media (max-width:720px){
  .trow{grid-template-columns:40px auto minmax(0,1fr) auto;grid-template-areas:"nr art art pz" "prof prof prof rb" "ven ven ven co" "ord ord ord avv" "info tipo agg stato"}
  .trow > :nth-child(5){grid-area:ven;justify-self:start;align-self:center;font-size:14px;font-weight:700}
}
@media (min-width:721px){
  .ov:not(.full) .dlg{max-width:min(640px,92vw)!important;width:min(640px,92vw)!important;padding:26px 28px!important;box-sizing:border-box}
  .ov:not(.full) .dlg .q{font-size:26px!important}
  .ov:not(.full) .dlg .lbl{font-size:14px}
  .ov:not(.full) .dlg .inp{font-size:18px!important;padding:14px 16px!important}
  .ov:not(.full) .dlg .btn{height:54px!important;font-size:17px!important}
  .ov:not(.full) .dlg h2{font-size:28px!important}
  .ov:not(.full) .dlg p{font-size:16px}
  .ov:not(.full) .dlg .cdd{font-size:17px;padding:14px 16px}
  .ov:not(.full) .dlg small{font-size:14px}
}
/* v1.0.73 */
.phead{display:flex;align-items:center;justify-content:space-between;gap:8px}
.pdel{height:34px;padding:0 12px;font-size:12px;color:#fca5a5}
@media (min-width:721px){
  .toprow .srow{grid-template-columns:minmax(0,240px) minmax(0,1fr) minmax(0,440px)!important;justify-content:stretch!important}
}
.clk b{color:#fbbf24;text-shadow:0 0 12px rgba(251,191,36,.35)}
.clk span{color:#fcd34d}
ha-card.chiaro .clk b{color:#b45309;text-shadow:none}
ha-card.chiaro .clk span{color:#92400e}
/* v1.0.76 — desktop: Profili | ricerca | filtri su una sola riga, filtro a destra */
@media (min-width:721px){
  .toprow .srow{display:flex!important;flex-wrap:nowrap!important;align-items:center!important;gap:12px!important;grid-template-columns:none!important;justify-content:flex-start!important}
  .toprow .srow .pbtn{flex:0 0 auto;height:46px}
  .toprow .srow .search{flex:1 1 0;min-width:0;width:auto!important;max-width:none!important;margin-top:0!important;align-self:center}
  .toprow .srow .fdd{flex:0 0 440px;width:440px;max-width:440px;position:relative}
}
/* v1.0.77 — ordine desktop: ricerca | Profili | filtro a destra */
@media (min-width:721px){
  .toprow .srow .search{order:1}
  .toprow .srow .pbtn{order:2}
  .toprow .srow .fdd{order:3}
}
.prof-dlg .pills{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px}.prof-dlg .pills .pill{width:100%;text-align:center}.prof-dlg .pills .pnewbtn{border-style:dashed}.toprow .srow{flex-wrap:wrap!important}.toprow .srow .sbox{min-width:240px!important;flex:1 1 240px!important;width:auto!important}.toprow .srow .pbtn{flex:0 0 auto!important}.toprow .srow .fdd{flex:1 1 440px!important;min-width:0!important}.pbtn{height:46px;padding:0 14px;border-radius:12px;border:1px solid rgba(148,190,230,.35);background:rgba(148,190,230,.08);color:inherit;font-weight:800;font-size:13px;cursor:pointer;white-space:nowrap}
.prow{border:1px solid rgba(148,190,230,.2);border-radius:12px;padding:10px 12px;margin:8px 0;display:flex;flex-direction:column;gap:6px}
.pname{font-weight:800;font-size:15px}
.plab{font-size:12px;opacity:.75}
.pline{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;align-items:center}
.pline .pcopy{height:40px;padding:0 12px;white-space:nowrap}
.pnew{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;margin-top:8px}
@media (min-width:721px){
  .toprow .srow{grid-template-columns:auto minmax(0,300px) minmax(0,460px)!important}
}
@media (max-width:720px){
  .toprow .srow .pbtn{grid-column:1/-1}
}
/* v1.0.65 — desktop: ricerca più a sinistra; pulsante filtri largo con tutti i filtri attivi visibili (niente scorrimento) */
@media (min-width:721px){
  .toprow .srow{display:grid!important;grid-template-columns:minmax(0,420px) minmax(0,460px)!important;justify-content:start!important;gap:12px!important}
  .toprow .srow .search{width:100%!important;max-width:420px}
  .toprow .srow .fbtn{display:flex!important;flex-wrap:wrap!important;height:auto!important;min-height:46px!important;max-height:none!important;overflow:visible!important;align-items:center;gap:6px;padding:6px 12px!important;width:100%}
  .toprow .srow .fmarq{overflow:visible!important;height:auto!important;flex:1 1 auto;display:block}
  .toprow .srow .ftrk{position:static!important;transform:none!important;animation:none!important;display:inline-flex!important;flex-wrap:wrap;gap:6px;white-space:normal}
}
/* v1.0.66 — desktop: intestazioni su una barra distinta; filtri a capo allineati a sinistra; ricerca allineata ai filtri */
@media (min-width:721px){
  .thead{background:rgba(148,190,230,.10);border:1px solid rgba(148,190,230,.22);border-radius:10px;padding:6px 8px;margin:0 0 6px}
  .toprow .srow .fbtn{justify-content:flex-start!important;align-items:flex-start!important;padding:8px 12px!important}
  .toprow .srow .ftrk{justify-content:flex-start;align-items:center;width:100%}
  .toprow .srow .search{margin-top:12px!important}
}
/* v1.0.46 — casella ricerca compatta (non si allunga con il pulsante filtri) */
.toprow .srow{align-items:center}
.toprow .srow .search{align-self:center;height:46px;min-height:46px;max-height:46px;box-sizing:border-box}
/* v1.0.78 — desktop: ricerca, Profili e filtro sulla stessa riga (blocco finale, vince sulle regole precedenti) */
@media (min-width:721px){
  .toprow .srow{display:flex!important;flex-wrap:nowrap!important;grid-template-columns:none!important;align-items:center!important;justify-content:flex-start!important;gap:12px!important}
  .toprow .srow .search{order:1!important;flex:1 1 0!important;min-width:0!important;width:auto!important;max-width:none!important;height:46px!important;min-height:46px!important;max-height:46px!important;margin:0!important}
  .toprow .srow .pbtn{order:2!important;flex:0 0 auto!important;height:46px!important;margin:0!important}
  .toprow .srow .fdd{order:3!important;flex:0 0 440px!important;width:440px!important;max-width:440px!important;height:auto!important;margin:0!important;position:relative}
}
/* v1.0.82 — pulsanti profilo grandi in 2 colonne, come il selettore del passo profilo */
.pills{display:grid!important;grid-template-columns:1fr 1fr;gap:10px;margin:10px 0}
.pills .pill{padding:16px 10px;font-size:16px;border-radius:16px;text-align:center;opacity:.6;color:#1b1206;font-weight:800;border:0}
.pills .pill.on{opacity:1;box-shadow:0 0 0 3px #fff inset}
.pills .pnewbtn{grid-column:1/-1;padding:12px;font-size:14px}
/* v1.0.81 */
.pills .pnewbtn{background:rgba(148,190,230,.15)!important;color:inherit;border:1px dashed rgba(148,190,230,.6);opacity:1}
.pnew{align-items:center}
.pills{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
.pills .pill{cursor:pointer;opacity:.6;border:0;padding:8px 14px;border-radius:999px;color:#1b1206;font-weight:800;font-size:13px}
.pills .pill.on{opacity:1;box-shadow:0 0 0 2px #fff inset}
.sbox{position:relative;display:flex;min-width:0}
.sbox .search{width:100%;padding-right:38px!important;box-sizing:border-box}
.search::-webkit-search-cancel-button{-webkit-appearance:none;display:none}
.sclr{position:absolute;right:8px;top:50%;transform:translateY(-50%);width:26px;height:26px;border-radius:50%;border:0;background:rgba(148,190,230,.22);color:inherit;font-size:16px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0}
@media (min-width:721px){
  .toprow .srow .sbox{order:1!important;flex:1 1 0!important;min-width:0!important;height:46px!important}
  .toprow .srow .sbox .search{height:46px!important}
}

.rbot .nbg{font-size:26px;letter-spacing:4px;font-weight:900}
@media(max-width:599px){.ov.prof-ov{padding-top:calc(env(safe-area-inset-top,0px) + 64px)!important}}.prof-dlg .pills .pnewbtn{background:#cfe3f5!important;color:#0f1b2e!important;opacity:1!important;box-shadow:none!important;border:1px dashed #7fb2d9!important;font-weight:800}ha-card.chiaro .pills .pnewbtn{background:#e6f0fa!important;color:#0f1b2e!important;border-color:#7fb2d9!important}.toprow .srow{display:flex!important;flex-wrap:nowrap!important;align-items:center!important;gap:10px!important;grid-template-columns:none!important;justify-content:flex-start!important;width:100%}.toprow .srow .sbox{order:1!important;flex:1 1 0!important;min-width:140px!important;width:auto!important;max-width:none!important;height:46px!important;margin:0!important}.toprow .srow .sbox .search{height:46px!important;min-height:46px!important;box-sizing:border-box}.toprow .srow .pbtn{order:2!important;flex:0 0 auto!important;height:46px!important;margin:0!important;position:relative;z-index:1}.toprow .srow .fdd{order:3!important;flex:0 0 auto!important;width:auto!important;max-width:46vw!important;min-width:0!important;height:auto!important;margin:0!important;position:relative}@media(max-width:720px){.toprow .srow{flex-wrap:wrap!important}.toprow .srow .sbox{flex:1 1 100%!important;order:1!important}.toprow .srow .pbtn{order:2!important}.toprow .srow .fdd{order:3!important;flex:1 1 100%!important;max-width:none!important}}.toprow .srow{flex-wrap:nowrap!important}.toprow .srow .fdd{flex:0 0 400px!important;width:400px!important;max-width:400px!important;min-width:0!important;order:3!important}.toprow .srow .fbtn{height:auto!important;min-height:46px!important;max-height:none!important;overflow:visible!important;flex-wrap:wrap!important;white-space:normal!important}.toprow .srow .fmarq{overflow:visible!important;height:auto!important;display:block!important}.toprow .srow .ftrk{position:static!important;transform:none!important;animation:none!important;display:inline-flex!important;flex-wrap:wrap!important;gap:6px!important;white-space:normal!important}@media(max-width:720px){.toprow .srow .fdd{flex:1 1 100%!important;width:100%!important;max-width:none!important}}@media(max-width:720px){.toprow .srow{flex-wrap:wrap!important;width:100%!important;max-width:100%!important;box-sizing:border-box!important}.toprow .srow .sbox{order:1!important;flex:1 1 0!important;min-width:0!important;width:auto!important}.toprow .srow .pbtn{order:2!important;flex:0 0 auto!important}.toprow .srow .fdd{order:3!important;flex:1 1 100%!important;width:100%!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important}.toprow .srow .fdd .fbtn{width:100%!important;box-sizing:border-box!important}.toprow .fdd .fmenu{max-width:100%!important;left:0!important;right:0!important}}.wm-az{color:#ff9900;font-weight:900;font-size:15px;letter-spacing:-.3px;margin-left:10px}.wm-pp{color:#3b9cff;font-weight:900;font-style:italic;font-size:15px;margin-left:8px}.plogos{display:inline-flex;align-items:center;margin-left:auto;margin-right:10px}.prof-dlg .ptit{font-size:16px;font-weight:800}.prof-dlg .plab{font-size:14px!important;font-weight:700}.prof-dlg .inp{font-size:16px!important}.prof-dlg .pill{font-size:15px!important}.prof-dlg .pcopy{font-size:14px!important}.sett-prof{display:none;width:100%;justify-content:center}@media(max-width:720px){.sett-prof{display:inline-flex!important;align-items:center}.toprow .srow .pbtn{display:none!important}.toprow .srow{flex-wrap:nowrap!important}.toprow .srow .sbox{order:1!important;flex:1 1 0!important;min-width:0!important;width:auto!important}.toprow .srow .fdd{order:2!important;flex:0 0 160px!important;width:160px!important;max-width:160px!important;min-width:0!important}.toprow .srow .fdd .fbtn{width:160px!important;height:46px!important;min-height:46px!important;max-height:46px!important;flex-wrap:nowrap!important;overflow:hidden!important;padding:0 10px!important;display:flex!important;align-items:center!important}.toprow .srow .fdd .fmarq{overflow:hidden!important;height:auto!important;flex:1 1 auto!important;min-width:0!important}}@media(max-width:599px){.ov.prof-ov{padding-top:calc(env(safe-area-inset-top,0px) + 110px)!important}}.prof-dlg .ptit{white-space:nowrap;font-size:15px}.toprow .srow .fdd .fbtn{display:flex!important;flex-wrap:nowrap!important;white-space:nowrap!important;height:46px!important;min-height:46px!important;max-height:46px!important;overflow:hidden!important;align-items:center!important;padding:0 10px 0 12px!important}.toprow .srow .fdd .fmarq{position:relative!important;overflow:hidden!important;height:100%!important;flex:1 1 0!important;min-width:0!important;display:block!important;container-type:inline-size}.toprow .srow .fdd .ftrk{position:absolute!important;left:0!important;top:50%!important;transform:translateY(-50%)!important;display:inline-flex!important;flex-wrap:nowrap!important;white-space:nowrap!important;animation:fscroll 10s linear infinite!important;gap:6px!important}@media(max-width:720px){.toprow .srow .fdd{width:180px!important;flex:0 0 180px!important;max-width:180px!important}.toprow .srow .fdd .fbtn{width:180px!important;max-width:180px!important}}.prof-dlg{border-radius:24px!important}.plogos{display:none}@media(min-width:600px){.plogos{display:inline-flex;align-items:center;margin-left:auto;margin-right:10px}}.toprow .srow .fdd .ftrk{animation:fscroll 16s linear infinite!important}@media(min-width:721px){.toprow .srow{flex-wrap:wrap!important;row-gap:10px!important}.toprow .srow .sbox{flex:1 1 200px!important;min-width:160px!important}.toprow .srow .fdd{flex:1 1 260px!important;width:auto!important;max-width:420px!important;min-width:240px!important}}.trow .stc{display:flex;align-items:center;justify-content:flex-start;gap:8px}.trow .stc .agg{white-space:nowrap}.plogos{display:inline-flex;align-items:center;gap:6px;margin-left:auto;margin-right:10px}.plogos svg{width:26px;height:26px}@media(max-width:720px){.trow .art{white-space:normal!important;overflow:visible!important;text-overflow:clip!important;word-break:break-word}}@media(max-width:720px){.trow > :nth-child(13){justify-self:end!important;margin-right:10px!important}.trow > :nth-child(12){justify-self:end!important;margin-right:0!important}}@media(max-width:720px){.trow > :nth-child(13){justify-self:start!important;margin-left:10px!important;margin-right:0!important}.trow > :nth-child(12){justify-self:end!important;margin-right:0!important}}@media(max-width:720px){.ov:not(.prof-ov) .dlg{margin-left:auto!important;margin-right:auto!important}}.rplat{display:inline-flex;align-items:center;gap:4px}.rplat svg{width:16px!important;height:16px!important}.rpbtn{display:inline-flex;align-items:center;height:auto;min-height:0;padding:3px 9px;font-size:11px;font-weight:800;border-radius:999px;border:0;color:#1b1206;white-space:nowrap;cursor:pointer;max-width:none;margin:0}.pick-dlg .pills{display:flex;flex-wrap:wrap;gap:8px}.pick-dlg .pills .pill{padding:10px 14px;font-size:14px;color:#1b1206;border:0;opacity:1;flex:1 1 40%}@media(max-width:720px){.ov:not(.prof-ov) .dlg{width:calc(100vw - 4px)!important;max-width:calc(100vw - 4px)!important;padding-left:10px!important;padding-right:10px!important;box-sizing:border-box}}.stgrid{display:grid!important;grid-template-columns:1fr 1fr!important;gap:8px!important}.stgrid .pill{width:100%;text-align:center;min-width:0}.rplats{display:flex!important;align-items:center;gap:8px!important;flex-wrap:nowrap!important;justify-content:flex-start!important}.rico{display:inline-flex;align-items:center;gap:4px}.rico svg{width:22px!important;height:22px!important;flex:none}.rplats .rpbtn{font-size:12px;padding:4px 12px}.pick-dlg{border-radius:24px!important}@media(max-width:720px){.trow .art{white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important}}@media(min-width:721px){.ov.full{align-items:center!important;justify-content:center!important;padding:24px!important;background:rgba(3,10,20,.72)!important;backdrop-filter:blur(4px)!important}.full-dlg{width:min(1150px,97vw)!important;max-width:min(1150px,97vw)!important;height:auto!important;max-height:88vh!important;border-radius:24px!important;border:1px solid rgba(148,190,230,.2)!important;box-shadow:0 10px 50px rgba(0,0,0,.5)!important;background:linear-gradient(165deg,#12304d,#0a1a2e)!important;overflow:auto!important;padding:16px 18px 14px!important}}.prof-dlg .pnew{display:flex!important;flex-direction:column;gap:8px}.prof-dlg .pnew .inp{width:100%;box-sizing:border-box}.prof-dlg .pnew .btn{width:100%}@media(min-width:721px){.rbot .nrow textarea{height:72px!important;min-height:72px!important;max-height:72px!important;overflow:auto!important;line-height:1.35!important}.rbot .nrow .nsave{height:72px!important;align-self:stretch}}.rbot .nrow{position:relative}.rbot .nrow textarea:focus{position:absolute!important;left:0;bottom:0;width:100%!important;height:150px!important;min-height:150px!important;max-height:150px!important;z-index:30;box-shadow:0 12px 34px rgba(0,0,0,.65);font-size:15px!important;line-height:1.4!important;overflow:auto!important}.rbot .nrow textarea:focus{background:#0a1a2e!important;color:#e8f1fb!important;opacity:1!important}.toprow .srow .pbtn{background:linear-gradient(135deg,rgba(255,153,0,.22),rgba(59,156,255,.22))!important;border:1px solid rgba(255,153,0,.5)!important;box-shadow:0 0 0 1px rgba(59,156,255,.28),0 6px 16px rgba(0,0,0,.35)!important;border-radius:14px!important;font-weight:800!important;letter-spacing:.3px;color:#f1f6fc!important}.toprow .srow .pbtn:hover{background:linear-gradient(135deg,rgba(255,153,0,.34),rgba(59,156,255,.34))!important}.rbot .nrow textarea{background:#0a1a2e!important;opacity:1!important}.rbot .nrow .nbg{display:none!important}.prof-dlg .pdel{height:44px!important;min-height:44px!important;padding:0 14px!important;font-size:14px!important;font-weight:800!important;border-radius:14px!important;background:#2a1f2e!important;border:1px solid rgba(248,113,113,.55)!important;color:#fca5a5!important;opacity:1!important}.w{display:flex;flex-direction:column;max-height:calc(100vh - 56px);min-height:0}.w > *{flex:none}.w > .list{flex:1 1 auto!important;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain}.thead{position:sticky;top:0;z-index:3}.w > .list{overflow:hidden!important;display:flex!important;flex-direction:column!important}.w > .list > .tbl{flex:1 1 auto!important;min-height:0;overflow-y:auto!important;overflow-x:hidden!important}.thead{position:sticky!important;top:0;z-index:3;background:#0d2238!important}ha-card.chiaro .thead{background:#eef4fb!important}.colfb{margin-left:4px;border:0;background:rgba(148,190,230,.18);color:#93a9c4;border-radius:6px;padding:0 5px;font-size:11px;line-height:16px;cursor:pointer;font-family:inherit}.colfb.on{background:#38bdf8;color:#0a1a2e}.colfp{max-width:420px}.colfl{display:flex;flex-wrap:wrap;gap:8px;max-height:52vh;overflow-y:auto;margin:6px 0 12px}.colfl .pill{flex:1 1 45%;min-width:0}.colfl .hint{width:100%}.colfp{max-width:440px;width:min(440px,94vw)}.xlsort{display:flex;flex-direction:column;gap:4px;margin:4px 0 8px}.xl{display:block;width:100%;text-align:left;background:transparent;border:0;color:#e8f1fb;font-size:14px;padding:7px 8px;border-radius:8px;cursor:pointer;font-family:inherit}.xl:hover,.cbr:hover{background:rgba(148,190,230,.12)}.xl.clr{border-top:1px solid rgba(148,190,230,.18);border-radius:0;margin-bottom:6px;color:#93a9c4}.xltree{display:flex;flex-direction:column;gap:2px;max-height:46vh;overflow-y:auto;border:1px solid rgba(148,190,230,.18);border-radius:10px;padding:6px;margin-bottom:12px}.cbr{display:flex;align-items:center;gap:10px;width:100%;text-align:left;background:transparent;border:0;color:#e8f1fb!important;font-size:14px;padding:6px 8px;border-radius:6px;cursor:pointer;font-family:inherit;opacity:1!important}.cbr.yr{font-weight:800}.cbr.mo{padding-left:30px}.cbr .box{width:16px;height:16px;flex:none;border:1px solid #93a9c4;border-radius:3px;display:inline-flex;align-items:center;justify-content:center;font-size:12px;color:#0a1a2e;background:transparent}.cbr.on .box{background:#38bdf8;border-color:#38bdf8}.cbr.on{color:#ffffff!important}ha-card.chiaro .cbr{color:#0f1b2e!important}ha-card.chiaro .cbr.on{color:#0a4f7a!important}ha-card.chiaro .xl{color:#0f1b2e}.yrrow{display:flex;align-items:center;gap:6px}.yrrow .yr{flex:1 1 auto}.exp{width:24px;height:24px;flex:none;border:1px solid rgba(148,190,230,.45);background:transparent;color:#e8f1fb;border-radius:6px;cursor:pointer;font-size:15px;line-height:1;padding:0;font-family:inherit}ha-card.chiaro .exp{color:#0f1b2e}.thead .sort{white-space:nowrap}.ov:not(.full) .dlg{border-radius:24px!important}@media(max-width:720px){.ov:not(.full) .dlg{width:calc(100vw - 24px)!important;max-width:calc(100vw - 24px)!important;box-sizing:border-box!important;padding:18px 16px!important;overflow-x:hidden}.dlg input[type=date],.dlg input{max-width:100%;box-sizing:border-box;min-width:0}}input[type=date]{width:100%!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;display:block;-webkit-appearance:none;appearance:none;background-color:transparent;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 24 24'><path fill='white' d='M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 15H5V9h14v10z'/></svg>");background-repeat:no-repeat;background-position:right 12px center;background-size:20px 20px;padding-right:44px!important;text-align:left}input[type=date]::-webkit-calendar-picker-indicator{opacity:0;cursor:pointer;width:100%;height:100%;position:absolute;left:0;top:0}input[type=date]::-webkit-date-and-time-value{text-align:left}.ico[data-a="settings"]{background:#8b5a2b!important;color:#fff!important;border-color:#8b5a2b!important}.ico[data-a="settings"] ha-icon{color:#fff!important}.dpick{display:flex;align-items:center;justify-content:space-between;width:100%;box-sizing:border-box;background:#0a1a2e;border:1px solid rgba(148,190,230,.25);border-radius:14px;color:#e8f1fb;font-size:18px;font-weight:700;padding:14px 16px;font-family:inherit;cursor:pointer;text-align:left}.dpick .dpi{display:inline-flex;color:#ffffff}.dpcal{margin-top:8px;background:#0a1a2e;border:1px solid rgba(148,190,230,.25);border-radius:14px;padding:10px;box-sizing:border-box;width:100%}.dph{display:flex;align-items:center;justify-content:space-between;color:#e8f1fb;font-weight:800;font-size:15px;margin-bottom:6px}.dn{width:32px;height:32px;border:0;border-radius:8px;background:rgba(148,190,230,.15);color:#e8f1fb;font-size:18px;cursor:pointer;font-family:inherit}.dpw,.dpg{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;text-align:center}.dpw span{color:#93a9c4;font-size:12px;padding:4px 0;font-weight:700}.dd{height:36px;border:0;border-radius:8px;background:transparent;color:#e8f1fb;font-size:14px;cursor:pointer;font-family:inherit}.dd:hover{background:rgba(148,190,230,.15)}.dd.td{box-shadow:inset 0 0 0 1px #38bdf8}.dd.on{background:#38bdf8;color:#0a1a2e;font-weight:800}.btn.ok.ask{background:#fde047!important;color:#0a1a2e!important;border:2px solid #0a1a2e!important;box-shadow:0 0 0 2px #fde047,0 6px 16px rgba(0,0,0,.4)!important;font-weight:900!important}ha-card.chiaro .btn.ok.ask{background:#facc15!important;color:#0a1a2e!important}.sbox{overflow:visible!important}.sbox .search{padding-right:40px!important}.sbox .sclr{position:absolute!important;right:9px!important;top:50%!important;transform:translateY(-50%)!important;width:26px!important;height:26px!important;min-width:26px;display:flex!important;z-index:5;background:rgba(148,190,230,.28)!important;color:#e8f1fb!important;font-size:17px!important;font-weight:700;opacity:1!important;visibility:visible!important}.toprow .srow .sbox .sclr{display:flex!important}
`;

  class IgorOrdiniCard extends HTMLElement {
    constructor() {
      super();
      this._r = this.attachShadow({ mode: 'open' });
      let _f = []; try { _f = JSON.parse(localStorage.getItem('ordini_amazon_filtri') || '[]') || []; } catch (e) { _f = []; }
      this._s = { items: [], ready: false, err: '', filters: _f, limit: 15, q: '', sort: null, cfg: Object.assign({}, DEFAULT_SET) };
      this._w = null; this._ok = null; this._set = null; this._rec = null; this._foto = null; this._confirmDel = null; this._busy = false; this._statoPop = null; this._statoAsk = null; this._advOk = null; this._linkEdit = null; this._profPop = null;
      this._r.addEventListener('click', e => this._click(e));
      document.addEventListener('click', e => {
        if (this._s && this._s.fddOpen && !e.composedPath().includes(this)) { this._s.fddOpen = false; this._render(); }
      });
      if (!this._popBound) {
        this._popBound = true;
        window.addEventListener('popstate', () => {
          if (this._rec != null) { this._rec = null; this._recPushed = false; this._confirmDel = null; this._render(); }
        });
      }
      this._r.addEventListener('input', e => this._onInput(e));
      this._clkT = setInterval(() => {
        const b = this._r && this._r.querySelector && this._r.querySelector('.clk b');
        const sp = this._r && this._r.querySelector && this._r.querySelector('.clk span');
        if (b) b.textContent = this._clkTime();
        if (sp) sp.textContent = this._clkDate();
      }, 30000);
      this._tema = (() => { try { return localStorage.getItem('ordini_amazon_tema') || 'scuro'; } catch (e) { return 'scuro'; } })();
      this._r.addEventListener('paste', e => this._onPaste(e));
      this._tk = setInterval(() => { if (this._s.ready && !this._w && !this._ok && !this._set && this._foto == null && this._rec == null) this._render(); }, 3600000);
    }
    setConfig(c) { this._c = Object.assign({ title: 'Ordini Amazon' }, c || {}); this._render(); }
    getCardSize() { return 6; }
    static getStubConfig() { return {}; }
    set hass(h) { const first = !this._hass; this._hass = h; if (first) this._load(); }

    async _load() {
      if (!this._hass) return;
      try {
        const [d, cfg] = await Promise.all([
          this._hass.callApi('GET', 'ordini_amazon/lista'),
          this._hass.callApi('GET', 'ordini_amazon/impostazioni').catch(() => null),
        ]);
        const out = (d && d.ordini ? d.ordini : []).slice();
        out.sort((a, b) => (b.nr || 0) - (a.nr || 0));
        this._s.items = out;
        if (cfg) this._s.cfg = Object.assign({}, DEFAULT_SET, cfg);
        this._s.ready = true; this._s.err = '';
      } catch (e) {
        this._s.err = 'Impossibile leggere gli ordini: ' + ((e && e.message) || e);
      }
      this._render();
    }

    _sugsVenditori() {
      const cnt = new Map();
      this._s.items.forEach(x => { if (x.venditore) cnt.set(x.venditore, (cnt.get(x.venditore) || 0) + 1); });
      return [...cnt.entries()].sort((a, b) => b[1] - a[1]).map(a => a[0]).slice(0, 8);
    }

    _onInput(e) {
      const t = e.target;
      if (!t) return;
      if (t.classList && t.classList.contains('search')) { this._s.q = t.value; this._s.limit = 15; this._syncClr(t.value); this._renderList(); return; }
      if (!this._w) return;
      if (t.dataset && t.dataset.k === 'ordine') {
        const m = maskOrdine(t.value);
        if (m !== t.value) t.value = m;
      }
      if (t.dataset && t.dataset.k === 'costo') this._syncRimb('costo');
      if (t.dataset && t.dataset.k === 'prezzo') this._syncRimb('prezzo');
      if (t.dataset && t.dataset.k === 'rimborso') this._syncCosto();
    }
    _syncCosto() {
      const pz = this._r.querySelector('[data-k="prezzo"]');
      const rb = this._r.querySelector('[data-k="rimborso"]');
      const cs = this._r.querySelector('[data-k="costo"]');
      if (!pz || !rb || !cs) return;
      const p = toNum(pz.value), r = toNum(rb.value);
      if (p != null && r != null) cs.value = String(r2(p - r)).replace('.', ',');
    }
    _syncRimb(src) {
      const pz = this._r.querySelector('[data-k="prezzo"]');
      const cs = this._r.querySelector('[data-k="costo"]');
      const rb = this._r.querySelector('[data-k="rimborso"]');
      if (!pz || !rb || !cs) return;
      const p = toNum(pz.value);
      if (p == null) return;
      const c = toNum(cs.value);
      if (src === 'costo' && c != null) { rb.value = String(r2(p - c)).replace('.', ','); return; }
      const pct = this._pct(this._w.v.tipo);
      if (pct != null) {
        const r = r2(p * pct / 100);
        rb.value = String(r).replace('.', ',');
        cs.value = String(r2(p - r)).replace('.', ',');
        return;
      }
      if (c != null) { rb.value = String(r2(p - c)).replace('.', ','); return; }
      const r = toNum(rb.value);
      if (r != null) cs.value = String(r2(p - r)).replace('.', ',');
    }
    _pct(tipo) { const m = /(\d+(?:[.,]\d+)?)\s*%/.exec(tipo || ''); return m ? toNum(m[1]) : null; }

    _copia(testo, btn) {
      const ok = () => { if (btn) { btn.classList.add('ok'); setTimeout(() => btn.classList.remove('ok'), 1500); } };
      const fallback = () => {
        const ta = document.createElement('textarea'); ta.value = testo;
        ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta);
        ta.select(); try { document.execCommand('copy'); ok(); } catch (_) { /* ignora */ }
        ta.remove();
      };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(testo).then(ok, fallback);
      else fallback();
    }

    _click(e) {
      if (e.target && e.target.classList && e.target.classList.contains('ov') && (this._fotoViewUrl || this._cal)) {
        if (this._fotoViewUrl) this._fotoVediClose(); else { this._cal = null; this._render(); }
        return;
      }
      const t = e.target.closest && e.target.closest('[data-a]');
      if (this._s.fddOpen && !(t && (t.dataset.a === 'fdd' || t.dataset.a === 'filter'))) {
        this._s.fddOpen = false;
        if (!t) { this._render(); return; }
      }
      if (!t) return;
      const a = t.dataset.a, v = t.dataset.v || '';
      if (a === 'prof-ok-close') { this._profOk = null; this._profPop = null; this._profSel = null; this._profNew = false; this._profDelAsk = null; clearTimeout(this._profOkT); this._render(); return; }
      if (a === 'colf') { const k = v; const cf = this._s.colf || {}; const all = this._colVals(k); this._colPop = k; this._colDraft = { k, sel: cf[k] === undefined ? all.slice() : cf[k].slice() }; this._render(); return; }
      if (a === 'colf-close') { this._colPop = null; this._colDraft = null; this._render(); return; }
      if (a === 'colf-tog') { const dr = this._colDraft; if (!dr) return; const val = v.split('|')[1]; dr.sel = dr.sel.includes(val) ? dr.sel.filter(z => z !== val) : dr.sel.concat([val]); this._render(); return; }
      if (a === 'colf-yr') { const dr = this._colDraft; if (!dr) return; const y = v.split('|')[1]; const ms = this._colVals('data').filter(m => m.startsWith(y + '-')); const tutti = ms.every(m => dr.sel.includes(m)); dr.sel = tutti ? dr.sel.filter(z => !ms.includes(z)) : [...new Set(dr.sel.concat(ms))]; this._render(); return; }
      if (a === 'colf-all') { const dr = this._colDraft; if (!dr) return; const all = this._colVals(dr.k); dr.sel = all.every(z => dr.sel.includes(z)) ? [] : all.slice(); this._render(); return; }
      if (a === 'colf-ok') { const dr = this._colDraft; if (!dr) return; const all = this._colVals(dr.k); const cf = (this._s.colf = this._s.colf || {}); cf[dr.k] = all.every(z => dr.sel.includes(z)) ? undefined : dr.sel.slice(); this._colPop = null; this._colDraft = null; this._render(); return; }
      if (a === 'colf-clr') { const cf = (this._s.colf = this._s.colf || {}); cf[v] = undefined; this._colPop = null; this._colDraft = null; this._render(); return; }
      if (a === 'colf-sort') { const p = v.split('|'); this._s.sort = { k: p[0], d: +p[1] }; this._colPop = null; this._colDraft = null; this._render(); return; }
      if (a === 'colf-exp') { this._colExp = this._colExp || {}; this._colExp[v] = this._colExp[v] === false; this._render(); return; }
      if (a === 'dup-no') { if (this._w) this._w.dupWarn = null; this._render(); return; }
      if (a === 'dup-ok') { if (this._w) { this._w.dupOk = true; this._w.dupWarn = null; } this._save(); return; }
      if (a === 'dp-open') { const cur = (this._w && this._w.v.data) || oggiYmd(); this._dpOpen = !this._dpOpen; this._dpM = null; this._render(); return; }
      if (a === 'dp-nav') { const cur = (this._w && this._w.v.data) || oggiYmd(); const base = this._dpM || { y: +cur.slice(0, 4), m: +cur.slice(5, 7) - 1 }; const dt = new Date(base.y, base.m + Number(v), 1); this._dpM = { y: dt.getFullYear(), m: dt.getMonth() }; this._render(); return; }
      if (a === 'dp-pick') { if (this._w) this._w.v.data = v; this._dpOpen = false; this._dpM = null; this._render(); return; }
      if (a === 'noop') return;
      if (a === 'set-prof') { this._set = null; this._prof = true; this._loadProf(); this._render(); return; }
      if (a === 'prof-open') { this._prof = true; this._loadProf(); this._render(); return; }
      if (a === 'prof-close') { this._prof = null; this._profPop = null; this._profSel = null; this._profNew = false; this._profDelAsk = null; this._render(); return; }
      if (a === 'prof-sel') { this._profSel = +v; this._profNew = false; this._render(); return; }
      if (a === 'prof-new') { this._profNew = true; this._profSel = null; this._render(); return; }
      if (a === 'prof-new-cancel') { this._profNew = false; this._render(); return; }
      if (a === 'prof-cancel') { this._profSel = null; this._render(); return; }
      if (a === 'prof-add') {
        this._profNew = false;
        this._saveProfInputs();
        const n = ((this._r.querySelector('[data-k="prof-new"]') || {}).value || '').trim().replace(/^./, c => c.toUpperCase());
        const list = this._profList();
        if (n) {
          const usati = list.map(p => p.colore || profColor(p.nome));
          const pal = ['#38bdf8', '#fb923c', '#a3e635', '#c084fc', '#f472b6', '#2dd4bf', '#f87171', '#facc15'];
          const col = pal.find(c => !usati.includes(c)) || '#94a3b8';
          const amzN = ((this._r.querySelector('[data-k="prof-new-amz"]') || {}).value || '').trim();
          const ppN = ((this._r.querySelector('[data-k="prof-new-pp"]') || {}).value || '').trim();
          list.push({ nome: n, amazon: amzN, paypal: ppN, colore: col });
          this._profSel = list.length - 1;
          this._profOk = { tipo: 'add', nome: n }; clearTimeout(this._profOkT); this._profOkT = setTimeout(() => { this._profOk = null; this._profSel = null; this._profNew = false; this._render(); }, 2000);
        }
        this._saveProf(); this._render(); return;
      }
      if (a === 'q-clear') { this._s.q = ''; this._render(); return; }
      if (a === 'prof-del') { this._profDelAsk = +v; this._render(); return; }
      if (a === 'prof-del-no') { this._profDelAsk = null; this._render(); return; }
      if (a === 'prof-del-ok') { const i = this._profDelAsk; const nomeD = (this._profList()[i] || {}).nome || ''; this._profDelAsk = null; this._saveProfInputs(); this._profList().splice(i, 1); this._profSel = null; this._saveProf(); this._profOk = { tipo: 'del', nome: nomeD }; clearTimeout(this._profOkT); this._profOkT = setTimeout(() => { this._profOk = null; this._profSel = null; this._profNew = false; this._render(); }, 2000); this._render(); return; }
      if (a === 'prof-save') { this._saveProfInputs(); const pr = this._profList()[this._profSel] || {}; this._profOk = { tipo: 'upd', nome: pr.nome || '' }; clearTimeout(this._profOkT); this._profOkT = setTimeout(() => { this._profOk = null; this._profSel = null; this._profNew = false; this._render(); }, 2000); this._render(); return; }
      if (a === 'copy') { this._copia(v, t); return; }
      if (a === 'new') { this._w = { i: 0, v: { stato: 'Spedito' }, err: '' }; this._ok = null; this._render(); }
      else if (a === 'close') this._closeAll();
      else if (a === 'back') { this._keepStep(); if (this._w.i > 0) { this._w.i--; this._w.err = ''; this._render(); } }
      else if (a === 'next') this._next();
      else if (a === 'save') { this._keepStep(); this._saveClick('wiz', () => this._save()); }
      else if (a === 'pick' || a === 'tog') {
        this._keepStep();
        const [k, val] = v.split('|');
        this._w.v[k] = val;
        if (k === 'canale') this._w.canaleOpen = false;
        if (k === 'tipo') {
          const pct = this._pct(val);
          const p = toNum(this._w.v.prezzo);
          if (pct != null && p != null) {
            const r = r2(p * pct / 100);
            this._w.v.rimborso = String(r).replace('.', ',');
            this._w.v.costo = String(r2(p - r)).replace('.', ',');
          }
        }
        this._render();
      }
      else if (a === 'canale-open') { this._keepStep(); this._w.canaleOpen = !this._w.canaleOpen; this._render(); }
      else if (a === 'fdd') { this._s.fddOpen = !this._s.fddOpen; this._render(); }
      else if (a === 'filter') {
        const f = this._s.filters;
        if (v === 'Tutti') this._s.filters = [];
        else { const i = f.indexOf(v); if (i >= 0) f.splice(i, 1); else f.push(v); }
        try { localStorage.setItem('ordini_amazon_filtri', JSON.stringify(this._s.filters)); } catch (e) {}
        this._s.limit = 15; this._render();
      }
      else if (a === 'link-pop') { this._linkPop = Number(v); this._render(); }
      else if (a === 'link-close') { this._linkPop = null; this._render(); }
      else if (a === 'salva-link') this._salvaLink(Number(v));
      else if (a === 'foto-upload') this._fotoUpload(Number(v));
      else if (a === 'foto-view') this._fotoVedi(Number(v));
      else if (a === 'foto-view-close') this._fotoVediClose();
      else if (a === 'cal-oggi') { const d = new Date(); this._cal = { y: d.getFullYear(), m: d.getMonth() }; this._render(); }
      else if (a === 'cal-prev' || a === 'cal-next') { const k = a === 'cal-next' ? 1 : -1; const d = new Date(this._cal.y, this._cal.m + k, 1); this._cal = { y: d.getFullYear(), m: d.getMonth() }; this._render(); }
      else if (a === 'cal-close') { this._cal = null; this._render(); }
      else if (a === 'sort') { const cur = this._s.sort; this._s.sort = cur && cur.k === v ? { k: v, d: -cur.d } : { k: v, d: 1 }; this._render(); }
      else if (a === 'riepilogo') {
        this._rec = Number(v);
        this._sweepTok = (this._sweepTok || 0) + 1;
        if (!this._recPushed) { try { history.pushState({ igorOrdiniRec: 1 }, ''); this._recPushed = true; } catch (_) { /* ignora */ } }
        this._render();
      }
      else if (a === 'rec-close') {
        this._rec = null; this._confirmDel = null;
        if (this._recPushed) { this._recPushed = false; try { history.back(); } catch (_) { /* ignora */ } }
        this._render();
      }
      else if (a === 'advance') {
        clearTimeout(this._advT);
        if (this._advOk === Number(v)) { this._advOk = null; this._advance(Number(v)); }
        else {
          this._advOk = Number(v); this._render();
          this._advT = setTimeout(() => { this._advOk = null; this._render(); }, 5000);
        }
      }
      else if (a === 'prof-pop') { const [nr, k] = v.split('|'); this._profPop = { nr: Number(nr), k }; this._render(); }
      else if (a === 'prof-close') { this._profPop = null; this._render(); }
      else if (a === 'prof-set') this._setCampo(this._profPop.nr, this._profPop.k === 'all' ? { amazon: v, telegram: v, paypal: v } : { [this._profPop.k]: v });
      else if (a === 'tasse') {
        const [nr, val] = v.split('|'); const n = Number(nr);
        const x = this._s.items.find(i => i.nr === n); if (!x || (x.tasse || 'No') === val) return;
        clearTimeout(this._tasseT);
        if (TASSE_OK === v) { TASSE_OK = null; this._setCampo(n, { tasse: val }); }
        else {
          TASSE_OK = v; this._render();
          this._tasseT = setTimeout(() => { TASSE_OK = null; this._render(); }, 5000);
        }
      }
      else if (a === 'adv-no') { this._advOk = null; this._render(); }
      else if (a === 'stato-pop') { this._statoPop = Number(v); this._statoAsk = null; this._render(); }
      else if (a === 'stato-close') { clearTimeout(this._statoT); this._statoPop = null; this._statoAsk = null; this._render(); }
      else if (a === 'stato-set') {
        clearTimeout(this._statoT);
        if (this._statoAsk === v) { this._statoAsk = null; this._setStato(this._statoPop, v); }
        else {
          this._statoAsk = v; this._render();
          this._statoT = setTimeout(() => { this._statoAsk = null; this._render(); }, 5000);
        }
      }
      else if (a === 'edit-link') { this._linkEdit = Number(v); this._render(); }
      else if (a === 'salva-note') this._salvaNote(Number(v));
      else if (a === 'edit') {
        const x = this._s.items.find(i => i.nr === Number(v));
        if (x) {
          const vv = {};
          Object.keys(x).forEach(k => { vv[k] = x[k] == null ? '' : String(x[k]); });
          vv.prezzo = x.prezzo == null ? '' : String(x.prezzo);
          vv.rimborso = x.rimborso == null ? '' : String(x.rimborso);
          vv.costo = x.costo == null ? '' : String(x.costo);
          vv.profilo = x.amazon || '';
          this._rec = null;
          this._w = { i: 0, v: vv, err: '', edit: x.nr, orig: { stato: x.stato, ultima: x.ultima || '' } };
          this._render();
        }
      }
      else if (a === 'delete') {
        const nr = Number(v);
        if (this._confirmDel === nr) { clearTimeout(this._delT); this._confirmDel = null; this._del(nr); }
        else {
          clearTimeout(this._delT);
          this._confirmDel = nr; this._delFlash = null; this._render();
          this._delT = setTimeout(() => { this._confirmDel = null; this._delFlash = null; this._render(); }, 5000);
        }
      }
      else if (a === 'del-no') { clearTimeout(this._delT); this._confirmDel = null; this._render(); }
      else if (a === 'del-yes') this._del(Number(v));
      else if (a === 'foto-close') { this._foto = null; this._fotoImg = null; this._fotoLink = null; this._render(); }
      else if (a === 'foto-save') this._saveClick('foto', () => this._saveFoto());
      else if (a === 'more') { this._s.limit += 15; this._render(); }
      else if (a === 'again') { this._ok = null; this._w = { i: 0, v: { stato: 'Spedito' }, err: '' }; this._render(); }
      else if (a === 'export') this._esporta();
      else if (a === 'settings') { this._set = { v: Object.assign({}, this._s.cfg), err: '' }; this._render(); }
      else if (a === 'set-close') { this._set = null; this._render(); }
      else if (a === 'set-save') this._saveClick('set', () => this._saveSettings());
      else if (a === 'tema') { this._tema = v; try { localStorage.setItem('ordini_amazon_tema', v); } catch (e) {} this._render(); }
    }

    async _del(nr) {
      if (this._busy) return;
      this._busy = true;
      try {
        await this._hass.callApi('POST', 'ordini_amazon/elimina', { nr });
        this._confirmDel = null; this._rec = null;
        await this._load();
      } catch (e) { this._s.err = 'Eliminazione non riuscita: ' + ((e && e.message) || e); this._render(); }
      this._busy = false;
    }

    async _setStato(nr, stato) {
      const x = this._s.items.find(i => i.nr === nr); if (!x || this._busy) return;
      this._busy = true;
      try { await this._hass.callApi('POST', 'ordini_amazon/salva', Object.assign({}, x, { stato, ultima: oggiYmd() })); this._statoPop = null; this._statoAsk = null; await this._load(); }
      catch (e) { this._s.err = 'Aggiornamento non riuscito: ' + ((e && e.message) || e); this._statoPop = null; this._statoAsk = null; this._render(); }
      this._busy = false;
    }

    async _salvaNote(nr) {
      const x = this._s.items.find(i => i.nr === nr); if (!x) return;
      const note = ((this._r.querySelector('[data-k="note-edit"]') || {}).value) || '';
      this._busy = true;
      try { await this._hass.callApi('POST', 'ordini_amazon/salva', Object.assign({}, x, { note })); await this._load(); }
      catch (e) { this._s.err = 'Salvataggio note non riuscito: ' + ((e && e.message) || e); this._render(); }
      this._busy = false;
    }

    _statoDialog() {
      const x = this._s.items.find(i => i.nr === this._statoPop); if (!x) return '';
      const btns = [...STATI_ORD, ...STATI_EXTRA].map(st => {
        const ask = this._statoAsk === st;
        return '<button class="pill' + (x.stato === st ? ' on' : '') + (ask ? ' ask' : '') + '" style="background:' + STC[st] + '" data-a="stato-set" data-v="' + esc(st) + '">' + (ask ? 'Confermi?' : esc(st)) + '</button>';
      }).join('');
      return '<div class="ov"><div class="dlg"><div class="top"><span>Modifica stato #' + esc(x.nr) + '</span><button class="x" data-a="stato-close">✕</button></div>' +
        '<div class="q" style="font-size:15px;margin:8px 0">' + (this._statoAsk ? 'Confermi di modificare stato in ' + esc(this._statoAsk) + '?' : 'Scegli il nuovo stato') + '</div><div class="pills">' + btns + '</div></div></div>';
    }

    async _setCampo(nr, patch) {
      const x = this._s.items.find(i => i.nr === nr); if (!x || this._busy) return;
      this._busy = true;
      try { await this._hass.callApi('POST', 'ordini_amazon/salva', Object.assign({}, x, patch)); this._profPop = null; await this._load(); }
      catch (e) { this._s.err = 'Salvataggio non riuscito: ' + ((e && e.message) || e); this._profPop = null; this._render(); }
      this._busy = false;
    }

    _dupDialog() {
      const list = this._w.dupWarn || [];
      return '<div class="ov"><div class="dlg" data-a="noop"><div class="top"><span>Attenzione</span></div>' +
        '<p style="margin:6px 0 10px">Su questo profilo hai già ordinato da <b>' + esc(list[0].venditore || '') + '</b>:</p>' +
        '<div class="colfl">' + list.map(i => '<div class="hint">#' + esc(i.nr) + ' · ' + esc(i.articolo || '') + ' · ' + esc(i.data || '') + '</div>').join('') + '</div>' +
        '<div class="btns"><button class="btn g" data-a="dup-no">Annulla</button><button class="btn p" data-a="dup-ok">Procedi comunque</button></div></div></div>';
    }

    _colVals(k) {
      if (k === 'data') return [...new Set(this._s.items.map(i => String(i.data || '').slice(0, 7)).filter(Boolean))].sort();
      return [...new Set(this._s.items.map(i => String(i.amazon || '')).filter(Boolean))].sort();
    }

    _colPopDialog() {
      const k = this._colPop; const dr = this._colDraft || { k, sel: [] };
      const MN = ['Gennaio','Febbraio','Marzo','Aprile','Maggio','Giugno','Luglio','Agosto','Settembre','Ottobre','Novembre','Dicembre'];
      const box = on => '<span class="box">' + (on ? '✓' : '') + '</span>';
      const all = this._colVals(k);
      const tuttiSel = all.length > 0 && all.every(z => dr.sel.includes(z));
      const nomeCol = k === 'data' ? 'DATA' : 'PROFILO';
      const sortBtn = k === 'data'
        ? '<button class="xl" data-a="colf-sort" data-v="data|1">Ordina dal meno recente al più recente</button><button class="xl" data-a="colf-sort" data-v="data|-1">Ordina dal più recente al meno recente</button>'
        : '<button class="xl" data-a="colf-sort" data-v="profilo|1">Ordina dalla A alla Z</button><button class="xl" data-a="colf-sort" data-v="profilo|-1">Ordina dalla Z alla A</button>';
      let tree = '<button class="cbr all" data-a="colf-all" data-v="' + esc(k) + '">' + box(tuttiSel) + '(Seleziona tutto)</button>';
      if (k === 'data') {
        const anni = [...new Set(all.map(m => m.slice(0, 4)))].sort().reverse();
        anni.forEach(y => {
          const ms = all.filter(m => m.startsWith(y + '-')).sort().reverse();
          const yOn = ms.every(m => dr.sel.includes(m));
          const open = !(this._colExp && this._colExp[y] === false);
          tree += '<div class="yrrow"><button class="exp" data-a="colf-exp" data-v="' + esc(y) + '">' + (open ? '−' : '+') + '</button><button class="cbr yr' + (yOn ? ' on' : '') + '" data-a="colf-yr" data-v="data|' + esc(y) + '">' + box(yOn) + esc(y) + '</button></div>';
          if (open) ms.forEach(m => {
            const on = dr.sel.includes(m); const mn = MN[+m.slice(5, 7) - 1] || m;
            tree += '<button class="cbr mo' + (on ? ' on' : '') + '" data-a="colf-tog" data-v="data|' + esc(m) + '">' + box(on) + esc(mn) + '</button>';
          });
        });
      } else {
        all.forEach(n => {
          const on = dr.sel.includes(n);
          tree += '<button class="cbr mo' + (on ? ' on' : '') + '" data-a="colf-tog" data-v="profilo|' + esc(n) + '">' + box(on) + esc(n) + '</button>';
        });
      }
      return '<div class="ov" data-a="colf-close"><div class="dlg colfp" data-a="noop">' +
        '<div class="xlsort">' + sortBtn + '</div>' +
        '<button class="xl clr" data-a="colf-clr" data-v="' + esc(k) + '">Cancella filtro da "' + nomeCol + '"</button>' +
        '<div class="xltree">' + tree + '</div>' +
        '<div class="btns"><button class="btn g" data-a="colf-close">Annulla</button><button class="btn p" data-a="colf-ok" data-v="' + esc(k) + '">OK</button></div>' +
        '</div></div>';
    }
    _profOkDialog() {
      const d = this._profOk; const del = d.tipo === 'del';
      return '<div class="ov prof-ov" data-a="prof-ok-close"><div class="dlg" data-a="noop"><div class="okw"><div class="ck"><ha-icon icon="mdi:check-bold"></ha-icon></div>' +
        '<h2>' + (del ? 'Profilo eliminato!' : d.tipo === 'upd' ? 'Profilo aggiornato!' : 'Profilo aggiunto!') + '</h2><p><b>' + esc(d.nome) + '</b></p></div>' +
        '</div></div>';
    }

    _profPickDialog() {
      const p = this._profPop; const list = this._profList();
      const lab = p.k === 'all' ? 'per Amazon, Telegram e PayPal' : 'Profilo';
      const pills = list.map(q => '<button class="pill on" style="background:' + (q.colore || profColor(q.nome)) + '" data-a="prof-set" data-v="' + esc(q.nome) + '">' + esc(q.nome) + '</button>').join('');
      return '<div class="ov prof-ov" data-a="prof-close"><div class="dlg pick-dlg" data-a="noop">' +
        '<div class="top"><span>Scegli profilo ' + lab + '</span><button class="x" data-a="prof-close">✕</button></div>' +
        '<div class="pills">' + pills + '</div>' +
        '</div></div>';
    }

    _profDialog() {
      const list = this._profList();
      const sel = this._profSel;
      const pills = list.map((p, i) =>
        '<button class="pill' + (sel === i ? ' on' : '') + '" style="background:' + (p.colore || profColor(p.nome)) + '" data-a="prof-sel" data-v="' + i + '">' + esc(p.nome) + '</button>').join('');
      let detail = '';
      if (sel != null && list[sel]) {
        const p = list[sel];
        const col = p.colore || profColor(p.nome);
        detail = '<div class="prow" style="border-color:' + col + '">' +
          '<div class="phead"><div class="pname"><span class="pill on" style="background:' + col + '">' + esc(p.nome) + '</span></div>' +
          '<button class="d pdel" data-a="prof-del" data-v="' + sel + '">Elimina</button></div>' +
          '<label class="plab">Link profilo Amazon</label>' +
          '<div class="pline"><input class="inp" data-pf="' + sel + '|amazon" value="' + esc(p.amazon || '') + '" placeholder="https://www.amazon.it/…"><button class="btn g pcopy" data-a="copy" data-v="' + esc(p.amazon || '') + '">Copia</button></div>' +
          '<label class="plab">Email PayPal</label>' +
          '<div class="pline"><input class="inp" data-pf="' + sel + '|paypal" value="' + esc(p.paypal || '') + '" placeholder="email@esempio.it"><button class="btn g pcopy" data-a="copy" data-v="' + esc(p.paypal || '') + '">Copia</button></div>' +
          '<div class="btns"><button class="btn g" data-a="prof-cancel">Annulla</button><button class="btn p" data-a="prof-save">Salva</button></div>' +
          '</div>';
      }
      const nuovo = '<button class="pill pnewbtn" data-a="prof-new">+ Nuovo</button>';
      const campoNuovo = this._profNew
        ? '<div class="pnew"><input class="inp" data-k="prof-new" placeholder="Nome nuovo profilo"><input class="inp" data-k="prof-new-amz" placeholder="Link profilo Amazon"><input class="inp" data-k="prof-new-pp" placeholder="Email PayPal"><button class="btn p" data-a="prof-add">Crea</button><button class="btn g" data-a="prof-new-cancel">Annulla</button></div>'
        : '';
      const ask = this._profDelAsk;
      const nomeDel = ask != null && list[ask] ? list[ask].nome : '';
      const confirmHtml = ask != null ? '<div class="ov" style="z-index:120" data-a="prof-del-no"><div class="dlg" data-a="noop" style="max-width:340px;margin:auto">' +
        '<div class="top"><span>Elimina profilo</span></div>' +
        '<p style="margin:8px 0 14px">Confermi di eliminare il profilo <b>' + esc(nomeDel) + '</b>?</p>' +
        '<div class="btns"><button class="btn g" data-a="prof-del-no">Annulla</button><button class="btn p" data-a="prof-del-ok">Confermo</button></div>' +
        '</div></div>' : '';
      return '<div class="ov prof-ov" data-a="prof-close"><div class="dlg prof-dlg" data-a="noop">' +
        '<div class="top"><span class="ptit"><i>Profili <b style="color:#ff9900">Amazon</b> e <b style="color:#3b9cff">PayPal</b></i></span>' + '<span class="plogos">' + ICO_A + ICO_P + '</span>' + '<button class="x" data-a="prof-close">✕</button></div>' +
        '<div class="pills">' + pills + nuovo + '</div>' + campoNuovo + detail +
        '<div class="btns"><button class="btn g" data-a="prof-close">Chiudi</button></div>' +
        '</div></div>' + confirmHtml;
    }

    async _salvaLink(nr) {
      const x = this._s.items.find(i => i.nr === nr); if (!x) return;
      const link = (((this._r.querySelector('[data-k="rec-link"]') || {}).value) || '').trim();
      if (!link) return;
      this._busy = true;
      try { await this._hass.callApi('POST', 'ordini_amazon/salva', Object.assign({}, x, { link_recensione: link })); this._linkEdit = null; this._linkPop = null; await this._load(); }
      catch (e) { this._s.err = 'Salvataggio link non riuscito: ' + ((e && e.message) || e); this._render(); }
      this._busy = false;
    }

    _clkTime() { return new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }); }
    _clkDate() { return new Date().toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); }
    _clockHtml() {
      return '<div class="clk"><b>' + this._clkTime() + '</b><span>' + this._clkDate() + '</span></div>' +
        '<button class="ico cal" data-a="cal-oggi" title="Calendario di oggi"><ha-icon icon="mdi:calendar-today"></ha-icon></button>';
    }
    _calDialog() {
      const { y, m } = this._cal;
      const now = new Date();
      const pad = n => String(n).padStart(2, '0');
      const titolo = new Date(y, m, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
      const primo = (new Date(y, m, 1).getDay() + 6) % 7;
      const giorni = new Date(y, m + 1, 0).getDate();
      const mk = {};
      (this._s.items || []).forEach(o => { const d = String(o.data || ''); if (d.startsWith(y + '-' + pad(m + 1) + '-')) mk[d] = (mk[d] || 0) + 1; });
      let cells = ['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(w => '<div class="wd">' + w + '</div>').join('');
      for (let i = 0; i < primo; i++) cells += '<div></div>';
      for (let d = 1; d <= giorni; d++) {
        const key = y + '-' + pad(m + 1) + '-' + pad(d);
        const oggi = now.getFullYear() === y && now.getMonth() === m && now.getDate() === d;
        cells += '<div class="' + (oggi ? 'today' : '') + (mk[key] ? ' mk' : '') + '"' + (mk[key] ? ' title="' + mk[key] + ' ordine/i"' : '') + '>' + d + '</div>';
      }
      return '<div class="ov"><div class="dlg calpop">' +
        '<div class="calh"><button class="x" data-a="cal-prev">‹</button><b style="text-transform:capitalize">' + esc(titolo) + '</b><button class="x" data-a="cal-next">›</button></div>' +
        '<div class="calg">' + cells + '</div>' +
        '<div class="hint" style="margin-top:8px">Pallino verde: giorno con ordini registrati</div>' +
        '</div></div>';
    }

    _apriCalendario() {
      history.pushState(null, '', '/calendar');
      window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
    }

    _saveClick(key, fn) {
      clearTimeout(this._scT);
      if (this._sc === key) { this._sc = null; fn(); return; }
      this._sc = key;
      this._scT = setTimeout(() => { this._sc = null; this._render(); }, 4000);
      this._render();
    }

    _fotoUpload(nr) {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = async () => {
        const file = inp.files && inp.files[0]; if (!file) return;
        const x = this._s.items.find(i => i.nr === nr); if (!x) return;
        const dati = await this._readDataUrl(file); if (!dati) return;
        this._busy = true;
        try {
          const up = await this._hass.callApi('POST', 'ordini_amazon/foto', { nr, dati, articolo: x.articolo || '', ordine: x.ordine || '', vecchio: x.foto_file || '' });
          await this._hass.callApi('POST', 'ordini_amazon/salva', Object.assign({}, x, { foto_file: (up && up.file) || x.foto_file || '' }));
          await this._load();
        } catch (e) { this._s.err = 'Caricamento screenshot non riuscito: ' + ((e && e.message) || e); this._render(); }
        this._busy = false;
      };
      inp.click();
    }

    async _fotoVedi(nr) {
      try {
        const auth = this._hass.auth || {};
        const tok = auth.accessToken || (auth.data && auth.data.access_token) || '';
        const r = await fetch('/api/ordini_amazon/foto/' + nr, { headers: { Authorization: 'Bearer ' + tok } });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const blob = await r.blob();
        if (this._fotoViewUrl) URL.revokeObjectURL(this._fotoViewUrl);
        this._fotoViewUrl = URL.createObjectURL(blob); this._fotoViewNr = nr;
        this._render();
      } catch (e) { alert('Foto non disponibile: ' + e.message); }
    }

    _fotoVediClose() {
      if (this._fotoViewUrl) URL.revokeObjectURL(this._fotoViewUrl);
      this._fotoViewUrl = null; this._fotoViewNr = null; this._render();
    }

    _onPaste(e) {
      if (this._foto == null) return;
      const items = (e.clipboardData && e.clipboardData.items) || [];
      const it = [...items].find(x => x.type && x.type.startsWith('image/'));
      if (!it) return;
      e.preventDefault();
      const file = it.getAsFile(); if (!file) return;
      const linkNow = (this._r.querySelector('#frec') || {}).value;
      if (linkNow != null) this._fotoLink = linkNow;
      const r = new FileReader();
      r.onload = () => { this._fotoImg = r.result; this._render(); };
      r.readAsDataURL(file);
    }

    _readDataUrl(file) {
      return new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(null); r.readAsDataURL(file); });
    }

    async _saveFoto() {
      const x = this._s.items.find(i => i.nr === this._foto); if (!x || this._busy) return;
      const link = (((this._r.querySelector('#frec') || {}).value) || '').trim() || x.link_recensione || x.recensione || '';
      let dati = this._fotoImg || null;
      if (!dati) {
        const file = (this._r.querySelector('#ffile') || {}).files;
        if (file && file[0]) dati = await this._readDataUrl(file[0]);
      }
      this._busy = true;
      try {
        let fotoFile = x.foto_file || '';
        if (dati) {
          const up = await this._hass.callApi('POST', 'ordini_amazon/foto', { nr: x.nr, dati, articolo: x.articolo || '', ordine: x.ordine || '', vecchio: x.foto_file || '' });
          fotoFile = (up && up.file) || fotoFile;
        }
        await this._hass.callApi('POST', 'ordini_amazon/salva', Object.assign({}, x, { ultima: oggiYmd(), stato: 'Attesa Rimborso', link_recensione: link, foto_file: fotoFile }));
        this._foto = null; this._fotoImg = null; this._fotoLink = null;
        await this._load();
      } catch (e) { this._s.err = 'Salvataggio non riuscito: ' + ((e && e.message) || e); this._render(); }
      this._busy = false;
    }

    async _saveSettings() {
      const s = this._set; if (!s) return;
      const out = {}; let err = '';
      this._r.querySelectorAll('.set-inp').forEach(i => {
        const n = parseInt(i.value, 10);
        if (isNaN(n) || n < 1 || n > 90) err = 'Usa numeri interi tra 1 e 90.';
        out[i.dataset.k] = n;
      });
      if (err) { s.err = err; this._render(); return; }
      try {
        const res = await this._hass.callApi('POST', 'ordini_amazon/impostazioni', out);
        this._s.cfg = Object.assign({}, DEFAULT_SET, res || out);
        this._set = null; this._render();
      } catch (e) { s.err = 'Salvataggio impostazioni non riuscito: ' + ((e && e.message) || e); this._render(); }
    }

    async _advance(nr) {
      const x = this._s.items.find(i => i.nr === nr);
      if (!x || this._busy) return;
      const idx = SEQ.indexOf(x.stato);
      if (idx < 0 || idx >= SEQ.length - 1) return;
      const next = SEQ[idx + 1];
      if (x.stato === 'Da recensire' && next === 'Attesa Rimborso') { this._foto = nr; this._fotoImg = null; this._fotoLink = null; this._render(); return; }
      const d = Object.assign({}, x, { stato: next, ultima: oggiYmd() });
      this._busy = true;
      try { await this._hass.callApi('POST', 'ordini_amazon/salva', d); await this._load(); }
      catch (e) { this._s.err = 'Aggiornamento non riuscito: ' + ((e && e.message) || e); this._render(); }
      this._busy = false;
    }

    _closeAll() {
      this._w = null; this._ok = null; this._set = null; this._rec = null; this._foto = null; this._confirmDel = null; this._statoPop = null; this._statoAsk = null;
      this._render();
    }

    _keepStep() {
      if (!this._w) return;
      const st = STEPS[this._w.i]; if (!st) return;
      if (st.k === 'profilo') return;
      const el = this._r.querySelector('[data-k]');
      if (!el) return;
      if (st.k === 'prezzo') {
        this._w.v.prezzo = (this._r.querySelector('[data-k="prezzo"]') || {}).value || '';
        this._w.v.costo = (this._r.querySelector('[data-k="costo"]') || {}).value || '';
        const rimbDom = (this._r.querySelector('[data-k="rimborso"]') || {}).value || '';
        const pct = this._pct(this._w.v.tipo);
        const cc = calcRimb((this._r.querySelector('[data-k="prezzo"]') || {}).value, this._w.v.costo, pct);
        if (rimbDom.trim() !== '') this._w.v.rimborso = rimbDom;
        else if (cc != null) this._w.v.rimborso = cc;
        else this._w.v.rimborso = '';
      } else if (st.k === 'note') {
        this._w.v.note = el.value || '';
      } else {
        this._w.v[st.k] = (el.value || '').trim();
      }
    }

    _next() {
      const w = this._w; if (!w || w.i >= STEPS.length) return;
      this._keepStep();
      const st = STEPS[w.i], v = w.v;
      let err = '';
      if (st.k === 'ordine') {
        if (!ORD_RE.test(v.ordine || '')) err = 'Numero ordine non valido: servono 3-7-7 cifre separate da trattini.';
        else if (this._s.items.some(x => x.ordine === v.ordine && x.nr !== w.edit)) err = 'Questo ordine è già registrato.';
      } else if (st.k === 'asin') {
        const a = asinDaInput(v.asin || '');
        if (!ASIN_RE.test(a)) err = 'Il codice ASIN deve avere 10 caratteri (oppure incolla il link Amazon).';
        else v.asin = a;
      } else if (st.k === 'prezzo') {
        const p = toNum(v.prezzo), r = toNum(v.rimborso);
        if (p == null || p < 0) err = 'Inserisci il prezzo intero.';
        else if (r == null || r < 0) err = 'Inserisci il rimborso.';
      } else if (st.k === 'avvisoGg') {
        const n = parseInt(v.avvisoGg, 10);
        if (isNaN(n) || n < 1 || n > 90) err = 'Usa un numero intero tra 1 e 90.';
        else v.avvisoGg = String(n);
      } else if (st.k === 'tipo') {
        if (!v.tipo) err = 'Scegli una tipologia.';
      } else if (st.k === 'profilo') {
        if (!v.profilo) err = 'Scegli un profilo.';
        else if (!v.canale) err = 'Scegli il canale Telegram.';
        else { v.amazon = v.profilo; v.telegram = v.profilo; v.paypal = v.profilo; }
      } else if (st.k === 'stato') {
        if (!v.stato) err = 'Scegli uno stato.';
      } else if (st.t === 'date') {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v[st.k] || '')) err = 'Scegli una data.';
      } else if (st.k === 'venditore' || st.k === 'articolo') {
        if (!v[st.k]) err = 'Questo campo è obbligatorio.';
      }
      if (err) { w.err = err; this._render(); return; }
      w.err = ''; w.i++;
      this._render();
    }

    _build() {
      const v = this._w.v;
      const prezzo = toNum(v.prezzo), rimb = toNum(v.rimborso), costo = toNum(v.costo);
      const costoF = costo != null ? costo : (prezzo != null && rimb != null ? r2(prezzo - rimb) : null);
      const nr = (this._w && this._w.edit) || (this._s.items.reduce((m, x) => Math.max(m, x.nr || 0), 0) + 1);
      const ag = toNum(v.avvisoGg);
      return {
        t: 'ord', nr, data: v.data, venditore: v.venditore, ordine: v.ordine, articolo: v.articolo, asin: v.asin,
        tipo: v.tipo, prezzo, rimborso: rimb, costo: costoF, tasse: v.tasse || 'No',
        amazon: v.amazon || '', telegram: v.telegram || '', paypal: v.paypal || '',
        stato: v.stato, ultima: (this._w.orig && this._w.orig.stato === v.stato && this._w.orig.ultima) ? this._w.orig.ultima : oggiYmd(), avviso: v.avviso || '', canale: v.canale || '', note: v.note || '',
        avvisoGg: ag != null && ag >= 1 ? Math.round(ag) : null,
      };
    }

    async _save() {
      const w = this._w; if (!w || this._busy) return;
      this._keepStep();
      const d0 = this._build();
      const orig = this._s.items.find(i => i.nr === d0.nr) || {};
      const d = Object.assign({}, orig, d0);
      const pfD = String(d.amazon || ''); const vnD = String(d.venditore || '').trim().toLowerCase();
      const dup = (!w.edit && pfD && vnD && !/amazon/.test(vnD)) ? this._s.items.filter(i => i.nr !== d.nr && String(i.amazon || '') === pfD && String(i.venditore || '').trim().toLowerCase() === vnD) : [];
      if (dup.length && !w.dupOk) { w.dupWarn = dup; this._render(); return; }
      this._busy = true; w.err = ''; this._render();
      try {
        await this._hass.callApi('POST', 'ordini_amazon/salva', d);
        const wasEdit = !!w.edit; this._w = null; this._ok = Object.assign({}, d, { _upd: wasEdit }); await this._load();
        clearTimeout(this._okT);
        this._okT = setTimeout(() => { this._ok = null; this._render(); }, 2000);
      } catch (e) { w.err = 'Salvataggio non riuscito: ' + ((e && e.message) || e); this._busy = false; this._render(); return; }
      this._busy = false;
    }

    _cd(x) {
      const sc = scadenza(x, this._s.cfg); if (!sc) return '';
      const today = oggiYmd();
      let t, c, late = false;
      if (sc.tipo === 'cal') {
        const d = diffDays(today, sc.data);
        if (d > 0) { t = 'Da recensire tra ' + d + (d === 1 ? ' giorno' : ' giorni'); c = '#c084fc'; }
        else { t = 'Scrivi la recensione: scaduto'; c = '#f87171'; late = true; }
      } else {
        if (sc.data > today) { const d = bizBetween(today, sc.data); t = 'Sollecito tra ' + d + (d === 1 ? ' giorno' : ' giorni'); c = '#c084fc'; }
        else { t = 'Sollecita ora'; c = '#f87171'; late = true; }
      }
      return '<span class="cd' + (late ? ' blink' : '') + '" style="--c:' + c + '">' + esc(t) + '</span>';
    }

    async _esporta() {
      try {
        const auth = this._hass.auth || {};
        const tok = auth.accessToken || (auth.data && auth.data.access_token) || '';
        const r = await fetch('/api/ordini_amazon/esporta', { headers: { Authorization: 'Bearer ' + tok } });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const blob = await r.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'ordini_amazon_' + oggiYmd() + '.xlsx';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 3000);
      } catch (e) { alert('Esportazione non riuscita: ' + e.message); }
    }
    _profDefault() {
      return ['Natalia', 'Mariana', 'Zinaida', 'Ivano'].map(n => ({ nome: n, amazon: '', paypal: '' }));
    }

    _profList() {
      if (!this._profArr) this._profArr = this._profDefault();
      return this._profArr;
    }

    _loadProf() {
      if (this._profLoading || this._profLoaded) return;
      this._profLoading = true;
      this._hass.callApi('GET', 'ordini_amazon/profili')
        .then(arr => {
          if (Array.isArray(arr) && arr.length) { this._profArr = arr; return; }
          // migrazione: profili salvati nel browser con la 1.0.72
          let loc = null;
          try { loc = JSON.parse(localStorage.getItem('ordini_amazon_profili') || 'null'); } catch (e) { loc = null; }
          if (Array.isArray(loc) && loc.length) {
            this._profArr = loc;
            this._saveProf();
            try { localStorage.removeItem('ordini_amazon_profili'); } catch (e) {}
          } else {
            this._profArr = this._profDefault();
          }
        })
        .catch(err => { console.error('Profili non caricati', err); this._profArr = this._profArr || this._profDefault(); alert('Profili non caricati dal server: il backend non risponde. Riavvia Home Assistant.'); })
        .finally(() => { this._profLoaded = true; this._profLoading = false; if (this._prof) this._render(); });
    }

    _saveProf() {
      this._hass.callApi('POST', 'ordini_amazon/profili', this._profList()).catch(err => { console.error('Profili non salvati', err); alert('Profili NON salvati sul server. Controlla che Home Assistant sia stato riavviato con la versione 1.0.73 o successiva del backend.'); });
    }

    _saveProfInputs() {
      const list = this._profList();
      this._r.querySelectorAll('[data-pf]').forEach(el => {
        const [i, k] = el.dataset.pf.split('|');
        if (list[+i]) list[+i][k] = el.value.trim();
      });
      this._saveProf();
    }

    _clkTime() {
      return new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    }

    _clkDate() {
      return new Date().toLocaleDateString('it-IT', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
    }

    _clockHtml() {
      return '<div class="clk"><b>' + this._clkTime() + '</b><span>' + esc(this._clkDate()) + '</span></div>';
    }

    _riepilogoDialog() {
      const x = this._s.items.find(i => i.nr === this._rec); if (!x) return '';
      const col = STC[x.stato] || '#a78bfa';
      const plat = (k, lab, ico) => '<div class="rplat">' + ico + '<span>' + lab + '</span><button class="rpbtn" data-a="prof-pop" data-v="' + esc(x.nr) + '|' + k + '" style="background:' + (PROF_COL[x[k]] || '#93a9c4') + '">' + esc(x[k] || '–') + '</button></div>';
      const pz = toNum(x.prezzo), cs = costoOf(x);
      const daRimb = x.stato === 'Rimborsato' ? 0 : toNum(x.rimborso);
      const recUrl = x.link_recensione || x.recensione || '';
      const hasLink = !!recUrl;
      const rowList = [
        ['Data', x.data ? fDate(x.data) : '–'], ['Venditore', x.venditore], ['N. ordine', x.ordine], ['Articolo', x.articolo],
        ['ASIN', x.asin],
      ];
      if (hasLink) rowList.push(['Link recensione', recUrl]);
      rowList.push(
        ['Tipologia', x.tipo], ['Tasse PayPal coperte', x.tasse], ['Stato', x.stato],
        ['Ultimo aggiornamento ordine', x.ultima ? fDate(x.ultima) : '–'], ['Canale', x.canale]
      );
      const rows = rowList.filter(([k]) => !(window.matchMedia('(max-width:720px)').matches && k === 'Stato')).map(([k, v], i) => '<div' + (i % 2 ? ' class="alt"' : '') + '><span style="color:' + (RCOL[k] || '#93a9c4') + '">' + esc(k) + '</span><b>' + cellHtml(k, v, x.nr) + '</b></div>').join('');
      const editingLink = this._linkEdit === x.nr;
      const fotoHint = '';
      const vedi = x.foto_file ? '<button class="nsave fotobtn vdb" data-a="foto-view" data-v="' + esc(x.nr) + '">Vedi screenshot</button>' : '';
      const linkBlockFull = '<div class="linkbox"><input class="inp" data-k="rec-link" type="text" value="' + esc(hasLink ? '' : recUrl) + '" placeholder="' + (hasLink ? 'Link già salvato: incolla il nuovo per aggiornarlo' : 'Incolla il link della recensione') + '"><button class="nsave lkb" data-a="salva-link" data-v="' + esc(x.nr) + '">' + '<span class="bl">' + (hasLink ? 'Aggiorna Link' : 'Salva link') + '</span><span class="bs">Link</span>' + '</button><button class="nsave fotobtn fsb" data-a="foto-upload" data-v="' + esc(x.nr) + '">' + '<span class="bl">' + (x.foto_file ? 'Aggiorna screenshot' : 'Screenshot') + '</span><span class="bs">Screenshot</span>' + '</button>' + vedi + '</div>' + fotoHint;
      const mobLink = window.matchMedia('(max-width:720px)').matches;
      const linkBlockM = '<div class="linkbox"><button class="nsave lkb" data-a="link-pop" data-v="' + esc(x.nr) + '">Link</button><button class="nsave fotobtn fsb" data-a="foto-upload" data-v="' + esc(x.nr) + '">Screenshot</button>' + vedi + '</div>';
      const lp = this._linkPop === x.nr ? '<div class="lpop"><div class="lpbox"><div class="lptitle">Link recensione</div><input class="inp" data-k="rec-link" type="text" value="' + esc(hasLink ? '' : recUrl) + '" placeholder="' + (hasLink ? 'Link già salvato: incolla il nuovo per aggiornarlo' : 'Incolla il link della recensione') + '"><div class="lpbtns"><button class="nsave lkb" data-a="salva-link" data-v="' + esc(x.nr) + '">' + (hasLink ? 'Aggiorna Link' : 'Salva link') + '</button><button class="g" data-a="link-close">Annulla</button></div></div></div>' : '';
      const linkBlock = (x.stato === 'Attesa Rimborso' || x.stato === 'Recensione scritta') ? (mobLink ? linkBlockM : linkBlockFull) : (x.foto_file ? '<div class="linkbox">' + vedi + '</div>' : '');
      const sc = scadenza(x, this._s.cfg);
      const warn = '';
      const idx = SEQ.indexOf(x.stato);
      const next = idx >= 0 && idx < SEQ.length - 1 ? SEQ[idx + 1] : null;
      const advAsk = this._advOk === x.nr;
      const advCol = STC[next] || '#6ed3a0';
      const pulseAdv = x.stato === 'Recensione scritta' && hasLink;
      const advStyle = (advAsk || pulseAdv) ? '' : ' style="background:linear-gradient(' + advCol + ',' + advCol + ') left center / 0% 100% no-repeat,#6ed3a0;animation:' + ((this._sweepTok || 0) % 2 ? 'wipeA' : 'wipeB') + ' .6s ease-out forwards"';
      const advBtn = next ? '<button class="dnext' + (advAsk ? ' ask' : '') + (pulseAdv ? ' pulse' : '') + '"' + advStyle + ' data-a="advance" data-v="' + esc(x.nr) + '">' + (advAsk ? 'Conferma: passa a ' : 'Passa a ') + esc(next) + ' →</button>' : '';
      const modBtn = '<button class="dnext dnmod" data-a="stato-pop" data-v="' + esc(x.nr) + '">Modifica stato</button>';
      const askDel = this._confirmDel === x.nr;
      const flashDel = this._delFlash === x.nr;
      const delBtn = '<button class="d' + (flashDel ? ' warn' : '') + (askDel ? ' ask' : '') + '" data-a="delete" data-v="' + esc(x.nr) + '">' + (askDel ? 'Confermi eliminazione?' : 'Elimina ordine') + '</button>';
      const modOrd = '<button class="dnext dnedit" data-a="edit" data-v="' + esc(x.nr) + '">Modifica ordine</button>';
      return '<div class="ov full">' + lp + '<div class="dlg full-dlg" data-a="noop">' +
        '<div class="top"><span>Riepilogo #' + esc(x.nr) + '</span><button class="x rx" data-a="rec-close">✕</button></div>' +
        '<div class="dcard rhead" style="--c:' + col + '"><div class="rtitle"><div class="q" style="font-size:19px;margin:6px 0">' + esc(x.articolo || '') + '</div>' +
          '<div style="font-size:13px;color:#93a9c4">' + esc(x.venditore || '') + ' · <span class="st" style="--c:' + col + '">' + esc(x.stato || '–') + '</span> ' + this._cd(x) + '</div></div>' +
        '<div class="dtile"><div><small>PREZZO</small><b style="color:#f87171">' + fEur(pz) + '</b></div><div><small>DA RIMBORSARE</small><b style="color:#34d399">' + fEur(daRimb) + '</b></div><div><small>PAGATO</small><b style="color:#fb923c">' + fEur(cs) + '</b></div></div>' +
        '</div>' +
        warn +
        '<div class="rplats"><span class="rico">' + ICO_A + ICO_T + ICO_P + '</span><button class="rpbtn" data-a="prof-pop" data-v="' + esc(x.nr) + '|all" style="background:' + (PROF_COL[x.amazon] || '#93a9c4') + '">' + esc(x.amazon || '–') + '</button></div>' +
        '<div class="sum">' + rows + '</div>' +
        '<div class="rbot">' +
          '<div class="notebox">' + linkBlock + '<div class="nrow"><div class="nwrap"><textarea class="inp nta" data-k="note-edit" rows="1">' + esc(x.note || '') + '</textarea><span class="nbg">Note</span></div><button class="nsave sv" data-a="salva-note" data-v="' + esc(x.nr) + '">Salva note</button></div></div>' +
          '<div class="rcol"><div class="rrow3 r3">' + advBtn + modBtn + modOrd + '</div>' +
            '<div class="rrow3 r2">' + delBtn + '<button class="g" data-a="rec-close">Chiudi</button></div></div>' +
        '</div>' +
      '</div></div>';
    }

    _fotoDialog() {
      const x = this._s.items.find(i => i.nr === this._foto); if (!x) return '';
      const linkVal = this._fotoLink != null ? this._fotoLink : ((x.link_recensione || x.recensione) || '');
      const anteprima = this._fotoImg ? '<img src="' + this._fotoImg + '" style="display:block;max-width:100%;max-height:220px;margin:8px auto 0;border-radius:12px;border:1px solid rgba(148,190,230,.25)">' : '';
      const salvata = x.foto_file ? '<div class="hint">Foto già salvata: ' + esc(x.foto_file) + '</div>' : '';
      return '<div class="ov"><div class="dlg">' +
        '<div class="top"><span>Recensione · #' + esc(x.nr) + '</span><button class="x" data-a="foto-close">✕</button></div>' +
        '<div class="q" style="margin-top:8px">Recensione pubblicata</div>' +
        '<div class="lbl">Link recensione</div><input id="frec" class="inp" type="text" placeholder="https://www.amazon.it/review/..." value="' + esc(linkVal) + '">' +
        '<div class="lbl">Screenshot della recensione (facoltativo)</div>' +
        '<div class="pastez" tabindex="0">Clicca qui e premi Ctrl+V per incollare lo screenshot<br><small>oppure scegli un file JPEG/PNG qui sotto</small></div>' +
        anteprima +
        '<input id="ffile" class="inp" type="file" accept="image/*" style="font-size:13px;padding:10px;margin-top:8px">' + salvata +
        '<div class="btns"><button class="btn no" data-a="foto-close">Annulla</button><button class="btn ok' + (this._sc === 'foto' ? ' ask' : '') + '" data-a="foto-save">' + (this._sc === 'foto' ? 'Confermi salvataggio?' : 'Salva') + '</button></div>' +
      '</div></div>';
    }

    _settingsDialog() {
      const s = this._set; if (!s) return '';
      const v = s.v;
      return '<div class="ov"><div class="dlg">' +
        '<div class="top"><span>Impostazioni avvisi</span><button class="x" data-a="set-close">✕</button></div>' +
        '<div class="q" style="margin-top:8px">Giorni di avviso</div>' +
        '<div class="sett">' +
          '<div><label>Da recensire (giorni di calendario)</label><input class="inp set-inp" type="number" inputmode="numeric" min="1" max="90" data-k="giorni_recensione" value="' + esc(v.giorni_recensione) + '"><small>Dopo questi giorni dallo stato, il pulsante lampeggia.</small></div>' +
          '<div><label>Attesa Rimborso (giorni lavorativi)</label><input class="inp set-inp" type="number" inputmode="numeric" min="1" max="90" data-k="giorni_rimborso_lavorativi" value="' + esc(v.giorni_rimborso_lavorativi) + '"><small>Lunedì-venerdì, senza festività.</small></div>' +
        '</div>' +
        '<div class="lbl">Tema della card</div><div class="tog">' +
          ['scuro', 'chiaro'].map(t => '<button class="' + (this._tema === t ? 'on' : '') + '" data-a="tema" data-v="' + t + '">' + (t === 'scuro' ? 'Scuro' : 'Chiaro') + '</button>').join('') +
        '</div>' +
        '<div class="btns"><button class="btn sett-prof" data-a="set-prof">Profili Amazon e PayPal</button></div>' +
        (s.err ? '<div class="err">' + esc(s.err) + '</div>' : '') +
        '<div class="btns"><button class="btn no" data-a="set-close">Annulla</button><button class="btn ok' + (this._sc === 'set' ? ' ask' : '') + '" data-a="set-save">' + (this._sc === 'set' ? 'Confermi salvataggio?' : 'Salva') + '</button></div>' +
      '</div></div>';
    }

    _platIco(k) { return k === 'amazon' ? ICO_A : k === 'telegram' ? ICO_T : ICO_P; }

    _dpCal(cur) {
      const MF = ['Gennaio','Febbraio','Marzo','Aprile','Maggio','Giugno','Luglio','Agosto','Settembre','Ottobre','Novembre','Dicembre'];
      const pad = n => ('0' + n).slice(-2);
      const mm = this._dpM || { y: +cur.slice(0, 4), m: +cur.slice(5, 7) - 1 };
      const startIdx = (new Date(mm.y, mm.m, 1).getDay() + 6) % 7;
      const days = new Date(mm.y, mm.m + 1, 0).getDate();
      const oggi = oggiYmd();
      let cells = ''; for (let i = 0; i < startIdx; i++) cells += '<span></span>';
      for (let d = 1; d <= days; d++) { const y = mm.y + '-' + pad(mm.m + 1) + '-' + pad(d); cells += '<button class="dd' + (y === cur ? ' on' : '') + (y === oggi ? ' td' : '') + '" data-a="dp-pick" data-v="' + y + '">' + d + '</button>'; }
      return '<div class="dpcal"><div class="dph"><button class="dn" data-a="dp-nav" data-v="-1">‹</button><span>' + MF[mm.m] + ' ' + mm.y + '</span><button class="dn" data-a="dp-nav" data-v="1">›</button></div>' +
        '<div class="dpw">' + ['lu','ma','me','gi','ve','sa','do'].map(x => '<span>' + x + '</span>').join('') + '</div><div class="dpg">' + cells + '</div></div>';
    }

    _wizardStep(st, w) {
      const v = w.v;
      if (st.k === 'data') {
        if (!v.data) v.data = oggiYmd();
        const cur = v.data; const p = cur.split('-'); const MS = ['gen','feb','mar','apr','mag','giu','lug','ago','set','ott','nov','dic'];
        let h = '<button class="dpick" data-a="dp-open">' + (+p[2]) + ' ' + MS[+p[1] - 1] + ' ' + p[0] + '<span class="dpi"><ha-icon icon="mdi:calendar"></ha-icon></span></button>';
        if (this._dpOpen) h += this._dpCal(cur);
        return h;
      }
      if (st.k === 'venditore') {
        const chips = this._sugsVenditori().map(s => '<button class="chip' + (s === v.venditore ? ' on' : '') + '" data-a="pick" data-v="venditore|' + esc(s) + '">' + esc(s) + '</button>').join('');
        return '<input class="inp" data-k="venditore" type="text" placeholder="es. Amazon" value="' + esc(v.venditore || '') + '">' + (chips ? '<div class="chips" style="margin-top:10px">' + chips + '</div>' : '');
      }
      if (st.k === 'ordine') return '<input class="inp" data-k="ordine" type="text" inputmode="numeric" placeholder="405-0843882-1712347" value="' + esc(v.ordine || '') + '">';
      if (st.k === 'articolo') return '<input class="inp" data-k="articolo" type="text" placeholder="es. Aspirapolvere p18" value="' + esc(v.articolo || '') + '">';
      if (st.k === 'asin') return '<input class="inp" data-k="asin" type="text" placeholder="B0HMVNRHKT oppure https://www.amazon.it/dp/..." value="' + esc(v.asin || '') + '">';
      if (st.k === 'tipo') {
        const pc = TIPI_PCT.map(t => '<button class="pill' + (v.tipo === t ? ' on' : '') + '" style="background:' + TIPO_COL[t] + '" data-a="pick" data-v="tipo|' + esc(t) + '">' + esc(t) + '</button>').join('');
        const al = TIPI_ALTRI.map(t => '<button class="pill' + (v.tipo === t ? ' on' : '') + '" style="background:' + TIPO_COL[t] + '" data-a="pick" data-v="tipo|' + esc(t) + '">' + esc(t) + '</button>').join('');
        return '<div class="pills">' + pc + '</div><div class="lbl">Altre</div><div class="pills">' + al + '</div>';
      }
      if (st.k === 'prezzo') {
        const costo = '<div><label>Costo a carico mio (€)</label><input class="inp" data-k="costo" inputmode="decimal" type="text" value="' + esc(v.costo || '') + '"></div>';
        return '<div class="pair"><div><label>Prezzo intero (€)</label><input class="inp" data-k="prezzo" inputmode="decimal" type="text" value="' + esc(v.prezzo || '') + '"></div>' + costo + '</div>' +
               '<div class="lbl">Rimborso (€' + (tipoSenzaPct(v.tipo) ? '' : ', calcolato dalla %') + ')</div><input class="inp" data-k="rimborso" inputmode="decimal" type="text" value="' + esc(v.rimborso || '') + '">' +
               '<div class="lbl">Tasse PayPal coperte</div><div class="tog">' +
                 ['Sì', 'No'].map(o => '<button class="' + ((v.tasse || 'No') === o ? 'on' : '') + '" data-a="tog" data-v="tasse|' + o + '">' + o + '</button>').join('') +
               '</div>';
      }
      if (st.k === 'avvisoGg') return '<div class="lbl">Giorni (precompilato, modificabile)</div><input class="inp" data-k="avvisoGg" inputmode="numeric" type="text" value="' + esc(v.avvisoGg || String(this._s.cfg.giorni_recensione)) + '">';
      if (st.k === 'profilo') {
        const plat = '<div class="plat">' + ['amazon', 'telegram', 'paypal'].map(p => '<div>' + this._platIco(p) + '<span>' + (p === 'amazon' ? 'Amazon' : p === 'telegram' ? 'Telegram' : 'PayPal') + '</span></div>').join('') + '</div>';
        const pills = PROFILI.map(p => '<button class="pill' + (v.profilo === p ? ' on' : '') + '" style="background:' + PROF_COL[p] + '" data-a="pick" data-v="profilo|' + esc(p) + '">' + esc(p) + '</button>').join('');
        const cur = v.canale || '';
        const curCol = CANALE_COL[cur] || '#93a9c4';
        const cdd = '<div class="lbl" style="margin-top:12px">Canale Telegram</div>' +
          '<div class="cgrid">' + CANALI.map(c => '<button class="csel' + (cur === c ? ' on' : '') + '" data-a="pick" data-v="canale|' + esc(c) + '" style="--c:' + CANALE_COL[c] + '">' + esc(c) + '</button>').join('') + '</div>';
        return plat + '<div class="wrapsel">Scegli il profilo: vale per tutti e tre</div><div class="grid2">' + pills + '</div>' + cdd;
      }
      if (st.k === 'stato') {
        const ord = STATI_ORD.map(s => '<button class="pill' + (v.stato === s ? ' on' : '') + '" style="background:' + STC[s] + '" data-a="pick" data-v="stato|' + esc(s) + '">' + esc(s) + '</button>').join('');
        const ext = STATI_EXTRA.map(s => '<button class="pill' + (v.stato === s ? ' on' : '') + '" style="background:' + STC[s] + '" data-a="pick" data-v="stato|' + esc(s) + '">' + esc(s) + '</button>').join('');
        return '<div class="pills stgrid">' + ord + ext + '</div>';
      }
      if (st.k === 'note') return '<textarea class="inp" data-k="note" placeholder="Scrivi una nota…">' + esc(v.note || '') + '</textarea>';
      return '';
    }

    _dialog() {
      if (this._fotoViewUrl) return '<div class="ov"><div class="dlg fv"><div class="top"><span>Screenshot #' + this._fotoViewNr + '</span><button class="x" data-a="foto-view-close">✕</button></div><img class="fvimg" src="' + this._fotoViewUrl + '"></div></div>';
      if (this._cal) return this._calDialog();
      if (this._set) return this._settingsDialog();
      if (this._colPop) return this._colPopDialog();
      if (this._profOk) return this._profOkDialog();
      if (this._profPop != null) return this._profPickDialog();
      if (this._prof) return this._profDialog();
      if (this._statoPop != null) return this._statoDialog();
      if (this._foto != null) return this._fotoDialog();
      if (this._rec != null && !this._w && !this._ok) return this._riepilogoDialog();
      if (this._ok) {
        const d = this._ok;
        return '<div class="ov"><div class="dlg"><div class="okw"><div class="ck"><ha-icon icon="mdi:check-bold"></ha-icon></div>' +
          '<h2>' + (d._upd ? 'Ordine aggiornato!' : 'Ordine registrato!') + '</h2><p>N. <b>' + d.nr + '</b> · ' + esc(d.articolo) + '<br><span style="color:#93a9c4">' + esc(d.ordine) + '</span></p></div>' +
          '<div class="btns"><button class="btn g" data-a="close">Chiudi</button><button class="btn p" data-a="again">Nuovo ordine</button></div></div></div>';
      }
      const w = this._w; if (!w) return ''; if (w.dupWarn) return this._dupDialog();
      const n = STEPS.length, i = w.i;
      let inner;
      if (i >= n) {
        const d = this._build();
        const rows = [
          ['Data', fDate(d.data)], ['Venditore', d.venditore], ['N. ordine', d.ordine], ['Articolo', d.articolo], ['ASIN', d.asin],
          ['Tipologia', d.tipo], ['Prezzo', fEur(d.prezzo)], ['Rimborso', fEur(d.rimborso)], ['Costo a carico mio', fEur(d.costo)],
          ['Tasse PayPal coperte', d.tasse], ['Profilo', w.v.profilo || '–'], ['Canale', w.v.canale || '–'], ['Stato', d.stato], ['Note', d.note || '–'],
        ].map(([k, v]) => '<div><span>' + esc(k) + '</span><b>' + cellHtml(k, v) + '</b></div>').join('');
        inner = '<div class="top"><span>Riepilogo · ordine n. ' + d.nr + '</span><button class="x" data-a="close">✕</button></div><div class="bar"><i style="width:100%"></i></div>' +
          '<div class="q">Controlla e salva</div><div class="sum">' + rows + '</div>' +
          (w.err ? '<div class="err">' + esc(w.err) + '</div>' : '') +
          '<div class="btns"><button class="btn g" data-a="back">Indietro</button><button class="btn ok' + (this._sc === 'wiz' ? ' ask' : '') + '" data-a="save">' + (this._busy ? 'Salvo…' : (this._sc === 'wiz' ? 'Confermi salvataggio?' : (w.edit ? 'Salva modifiche' : 'Salva ordine'))) + '</button></div>';
      } else {
        const st = STEPS[i];
        inner = '<div class="top"><span>Passo ' + (i + 1) + ' di ' + n + '</span><button class="x" data-a="close">✕</button></div>' +
          '<div class="bar"><i style="width:' + Math.round(i / n * 100) + '%"></i></div><div class="q">' + esc(st.l).replace('da recensire', '<span style="color:#fb923c">da recensire</span>') + (st.o ? ' <small style="font-weight:600;color:#93a9c4">(facoltativo)</small>' : '') + '</div>' +
          this._wizardStep(st, w) +
          (st.hint ? '<div class="hint">' + esc(st.hint) + '</div>' : '') +
          (w.err ? '<div class="err">' + esc(w.err) + '</div>' : '') +
          '<div class="btns">' + (i > 0 ? '<button class="btn g" data-a="back">Indietro</button>' : '') + (w.edit ? '<button class="btn ok' + (this._sc === 'wiz' ? ' ask' : '') + '" data-a="save">' + (this._sc === 'wiz' ? 'Confermi salvataggio?' : 'Salva') + '</button>' : '') + '<button class="btn p" data-a="next">' + (i === n - 1 ? 'Riepilogo' : 'Avanti') + '</button></div>';
      }
      return '<div class="ov"><div class="dlg">' + inner + '</div></div>';
    }

    _filteredList() {
      const s = this._s;
      const q = (s.q || '').trim().toLowerCase();
      const byQ = x => !q || [x.articolo, x.venditore, x.ordine, x.asin, x.amazon, x.nr].some(v => String(v == null ? '' : v).toLowerCase().includes(q));
      const cf = s.colf || {};
      const colOk = x => (cf.data === undefined || cf.data.includes(String(x.data || '').slice(0, 7))) && (cf.profilo === undefined || cf.profilo.includes(String(x.amazon || '')));
      return s.items.filter(x => (q ? true : (s.filters.length === 0 || s.filters.includes(x.stato))) && byQ(x) && colOk(x));
    }

    _totHtml(list) {
      if (!list.length) return '';
      const sum = k => list.reduce((a, x) => a + (toNum(x[k]) || 0), 0);
      const daRimb = list.filter(x => x.stato !== 'Rimborsato').reduce((a, x) => a + (toNum(x.rimborso) || 0), 0);
      const pagato = r2(sum('prezzo') - daRimb);
      return '<div class="tot"><div><small>Prezzo</small><b style="color:#f87171">' + fEur(sum('prezzo')) + '</b></div><div><small>Da rimborsare</small><b style="color:#34d399">' + fEur(daRimb) + '</b></div><div><small>Pagato</small><b style="color:#fb923c">' + fEur(pagato) + '</b></div></div>';
    }

    _renderList() {
      const root = this._r.querySelector('.list'); if (!root) return;
      root.innerHTML = this._listHtml();
      const totBox = this._r.querySelector('.tot-wrap');
      if (totBox) totBox.innerHTML = this._totHtml(this._filteredList());
    }

    _listHtml() {
      const s = this._s; if (!s.ready) return '';
      const list = this._filteredList();
      const SF = { nr: 'nr', data: 'data', profilo: 'amazon', articolo: 'articolo', venditore: 'venditore', ordine: 'ordine', asin: 'asin', tipo: 'tipo', prezzo: 'prezzo', rimborso: 'rimborso', stato: 'stato', agg: 'ultima' };
      const NUM = { nr: 1, prezzo: 1, rimborso: 1 };
      if (s.sort && SF[s.sort.k]) {
        const f = SF[s.sort.k], nm = !!NUM[s.sort.k];
        const val = x => nm ? (toNum(x[f]) ?? -Infinity) : String(x[f] == null ? '' : x[f]).toLowerCase();
        list.sort((a, b) => { const x = val(a), y = val(b); const r = x < y ? -1 : x > y ? 1 : 0; return (r * s.sort.d) || ((a.nr || 0) - (b.nr || 0)); });
      }
      let out = '';
      if (!list.length) out += '<div class="empty">Nessun ordine. Tocca “Nuovo ordine” per iniziare.</div>';
      const dS = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(2, 4) : '–';
      if (list.length) {
        const HD = [['nr', 'NR'], ['data', 'Data'], ['profilo', 'Profilo'], ['articolo', 'Articolo'], ['venditore', 'Venditore'], ['ordine', 'N. ordine'], ['asin', 'ASIN'], ['tipo', 'Tipo'], ['prezzo', 'Prezzo', 'r'], ['rimborso', 'Rimborso', 'r'], ['', 'Pagato', 'r'], ['stato', 'Agg. / Stato'], ['', 'Avviso'], ['', 'Info']];
        out += '<div class="thead">' + HD.map(([k, l, c]) => {
          const hc = ' style="color:' + (HCOL[l] || '#93a9c4') + '"';
          if (!l) return '<span></span>';
          if (!k) return '<span class="' + (c || '') + '"' + hc + '>' + l + '</span>';
          const ar = s.sort && s.sort.k === k ? (s.sort.d > 0 ? ' ▲' : ' ▼') : '';
          return '<span class="' + (c || '') + ' sort"' + hc + ' data-a="sort" data-v="' + k + '">' + l + ar + ((k === 'data' || k === 'profilo') ? '<button class="colfb' + (((s.colf || {})[k] || []).length ? ' on' : '') + '" data-a="colf" data-v="' + k + '">▾</button>' : '') + '</span>';
        }).join('') + '</div>';
      }
      out += list.map((x, i) => {
        const col = STC[x.stato] || '#a78bfa';
        const blink = x.stato === 'Da recensire' && scaduto(x, s.cfg) ? ' blink' : '';
        const pc = PROF_COL[x.amazon] || '#93a9c4';
        const tipo = x.tipo ? '<span class="tpill" style="background:' + (TIPO_COL[x.tipo] || '#22d3ee') + '">' + esc(x.tipo) + '</span>' : '';
        const mob = window.matchMedia('(max-width:720px)').matches;
        const cdH = this._cd(x);
        const artS = String(x.articolo || ''); const artShort = esc(artS.length > 20 ? artS.slice(0, 20) + '…' : artS);
        const stcMobH = '<span class="c"><span class="st' + blink + '" style="--c:' + col + '">' + esc(x.stato || '–') + '</span></span><span class="c agg">' + esc(dS(x.ultima)) + '</span>';
        const stcH = '<span class="c stc"><span class="agg">' + esc(dS(x.ultima)) + '</span><span class="st' + blink + '" style="--c:' + col + '">' + esc(x.stato || '–') + '</span></span>';
        const mfootH = '<div class="mfoot"><div class="mleft"><span class="ibtn" title="Riepilogo"><ha-icon icon="mdi:information-outline"></ha-icon></span>' + tipo + '</div>' + '<div class="mbot"><div class="avvm">' + cdH + '</div><div class="mline"><span class="agg">' + esc(dS(x.ultima)) + '</span><span class="st' + blink + '" style="--c:' + col + '">' + esc(x.stato || '–') + '</span></div></div></div>';
        return '<div class="trow' + (i % 2 ? ' alt' : '') + (scaduto(x, s.cfg) ? ' due' : '') + '" data-a="riepilogo" data-v="' + esc(x.nr) + '" style="--c:' + col + '">' +
          '<span class="c nr"' + (x.stato === 'Rimborsato' ? ' style="color:#34d399;border:1px solid #34d399;background:rgba(52,211,153,.14)"' : '') + '>#' + esc(x.nr) + '</span>' +
          '<span class="c">' + esc(dS(x.data)) + '</span>' +
          '<span class="c">' + (x.amazon ? '<span class="pbadge" style="background:' + pc + '">' + esc(x.amazon) + '</span>' : '') + '</span>' +
          '<span class="c art">' + (mob ? artShort : esc(x.articolo || '')) + '</span>' +
          '<span class="c ven">' + esc(x.venditore || '') + '</span>' +
          '<span class="c ord">' + esc(x.ordine || '') + '</span>' +
          '<span class="c asin">' + (x.asin ? '<a class="asinl" href="https://www.amazon.it/dp/' + esc(x.asin) + '" target="_blank" rel="noopener" onclick="event.stopPropagation()">' + esc(x.asin) + ' ↗</a>' : '') + '</span>' +
          '<span class="c">' + tipo + '</span>' +
          '<span class="c r pz">' + fEur(toNum(x.prezzo)) + '</span>' +
          '<span class="c r rb">' + fEur(toNum(x.rimborso)) + '</span>' +
          '<span class="c r" style="color:#fb923c;font-weight:800">' + fEur(costoOf(x)) + '</span>' +
          (mob ? stcMobH : stcH) +
          '<span class="c avv">' + cdH + '</span>' +
          '<span class="c"><span class="ibtn" title="Riepilogo"><ha-icon icon="mdi:information-outline"></ha-icon></span></span>' +
          '</div>';
      }).join('');
      return '<div class="tbl">' + out + '</div>';
    }

    _fitTA(only) {
      const list = only ? [only] : [...this._r.querySelectorAll('textarea:not(.nta)')];
      list.forEach(ta => { ta.style.height = 'auto'; ta.style.height = Math.max(92, ta.scrollHeight + 4) + 'px'; ta.style.overflow = 'hidden'; });
    }

    _syncClr(val) {
      const box = this._r.querySelector('.sbox'); if (!box) return;
      const b = box.querySelector('.sclr');
      if (val && !b) box.insertAdjacentHTML('beforeend', '<button class="sclr" data-a="q-clear" title="Cancella">×</button>');
      else if (!val && b) b.remove();
    }

    _bindNote() {
      const ta = this._r.querySelector('.rbot .nrow textarea.nta');
      if (!ta || ta._ab) return;
      ta._ab = true;
      const salva = () => { clearTimeout(this._noteT); const b = this._r.querySelector('.rbot .nrow .sv'); if (b && ta.value !== (b._last || '')) { b._last = ta.value; b.click(); } };
      ta.addEventListener('input', () => { clearTimeout(this._noteT); this._noteT = setTimeout(salva, 2000); });
      ta.addEventListener('blur', salva);
    }

    _startMarquee() {
      if (this._mqRaf) cancelAnimationFrame(this._mqRaf);
      this._mqRaf = null;
      const el = this._r.querySelector('.fmarq .ftrk');
      if (!el) return;
      el.style.setProperty('animation', 'none', 'important');
      const box = el.parentElement;
      let t0 = null;
      const step = ts => {
        if (t0 == null) t0 = ts;
        const bw = box.clientWidth, w = el.offsetWidth;
        const off = ((ts - t0) / 1000 * 35) % (w + bw);
        el.style.setProperty('transform', 'translateY(-50%) translateX(' + (bw - off) + 'px)', 'important');
        this._mqRaf = requestAnimationFrame(step);
      };
      this._mqRaf = requestAnimationFrame(step);
    }

    _render() {
      const c = this._c; if (!c) return;
      const s = this._s;
      let body = '';
      if (s.err && !s.ready) body = '<div class="msg">' + esc(s.err) + '</div>';
      else if (!s.ready) body = '<div class="empty">Carico gli ordini…</div>';
      else {
        const stati = ['Tutti', ...STATI_ORD, ...STATI_EXTRA];
        const cnt = st => st === 'Tutti' ? s.items.length : s.items.filter(x => x.stato === st).length;
        const avvisi = s.items.filter(x => scaduto(x, s.cfg));
        const alertHtml = avvisi.length ? '<div class="alerts">' + avvisi.map(x => {
          const sc = scadenza(x, s.cfg);
          return sc.tipo === 'lav'
            ? '<span class="achip due" style="--c:#f87171"><b>#' + esc(x.nr) + '</b> ' + esc(x.articolo) + ' <em class="ablink">Sollecita</em></span>'
            : '<span class="achip due" style="--c:#fb923c"><b>#' + esc(x.nr) + '</b> ' + esc(x.articolo) + ' <em class="ablink">Da recensire</em></span>';
        }).join('') + '</div>' : '';
        const list = this._filteredList();
        const totHtml = '<div class="tot-wrap">' + this._totHtml(list) + '</div>';
        body = alertHtml + '<div class="toprow">' + totHtml +
          '<div class="srow">' +
            '<button class="pbtn" data-a="prof-open">Profili Amazon e PayPal</button>' + '<span class="sbox"><input class="search" type="search" placeholder="Cerca ordini…" value="' + esc(s.q || '') + '">' + (s.q ? '<button class="sclr" data-a="q-clear" title="Cancella">×</button>' : '') + '</span>' +
            '<div class="fdd"><button class="fbtn" data-a="fdd">' + (s.filters.length ? '<span class="fmarq"><span class="ftrk">Stato: ' + s.filters.map(f => '<span class="fpill" style="--c:' + STC[f] + '">' + esc(f) + '</span>').join('') + '</span></span>' : 'Tutti gli stati') + ' <span class="car">▾</span></button>' +
            (s.fddOpen ? '<div class="fmenu">' + stati.map(t => { const on = t === 'Tutti' ? s.filters.length === 0 : s.filters.includes(t); const c = t === 'Tutti' ? '#e8f1fb' : STC[t]; return '<button class="fopt' + (on ? ' on' : '') + '" style="--c:' + c + '" data-a="filter" data-v="' + esc(t) + '"><i></i>' + esc(t) + ' <small>' + cnt(t) + '</small></button>'; }).join('') + '</div>' : '') + '</div>' +
          '</div></div>' +
          '<div class="list"></div>';
      }
      const focus = this._r.activeElement && this._r.activeElement.classList && this._r.activeElement.classList.contains('search');
      this._r.innerHTML = '<style>' + CSS + '</style><ha-card' + (this._tema === 'chiaro' ? ' class="chiaro"' : '') + '><div class="w"><div class="head"><div class="logo"><ha-icon icon="mdi:package-variant-closed"></ha-icon></div><div class="tcol"><div class="title">' + esc(c.title) + '</div><div class="ver">v' + VERSIONE + '</div></div>' + this._clockHtml() + '<button class="ico" data-a="export" title="Esporta in Excel"><ha-icon icon="mdi:microsoft-excel"></ha-icon></button><button class="ico" data-a="settings" title="Impostazioni avvisi"><ha-icon icon="mdi:cog"></ha-icon></button><button class="add" data-a="new"><ha-icon icon="mdi:plus"></ha-icon><span>Nuovo ordine</span></button></div>' + body + '</div></ha-card>' + this._dialog();
      if (s.ready) this._renderList();
      this._startMarquee();
      this._bindNote();
      this._fitTA();
      if (!this._fitBound) { this._fitBound = true; this._r.addEventListener('input', e => { if (e.target && e.target.tagName === 'TEXTAREA') this._fitTA(e.target); }); this._r.addEventListener('focusout', e => { const t = e.target; if (t && t.getAttribute && t.getAttribute('data-k') === 'prof-new') t.value = t.value.replace(/^./, c => c.toUpperCase()); }); }
      if (focus) { const se = this._r.querySelector('.search'); if (se) { se.focus(); try { se.setSelectionRange(se.value.length, se.value.length); } catch (_) { /* ignore */ } } }
    }
  }

  if (!customElements.get('igor-ordini-card')) customElements.define('igor-ordini-card', IgorOrdiniCard);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: 'igor-ordini-card', name: 'Ordini Amazon', description: 'Registro ordini Amazon con inserimento guidato a passi' });
})();
