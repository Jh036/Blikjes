'use strict';

/* =========================================================
   Blikjes – registreren wat welke werknemer pakt
   Alle gegevens staan lokaal op het apparaat (localStorage).
   ========================================================= */

const OPSLAG_SLEUTEL = 'blikjes-data-v1';
const APP_VERSIE = '1.3.0';

/* ---------- Gegevens ---------- */

function legeData() {
  return {
    versie: 1,
    werknemers: [],   // {id, naam, actief}
    producten: [],    // {id, naam, prijs (centen), actief}
    registraties: [], // {id, werknemerId, productId, aantal, prijs (centen per stuk), datum 'JJJJ-MM-DD', aangemaakt}
    betalingen: [],   // {id, werknemerId, bedrag (centen), datum, opmerking}
    laatsteBackup: null,
  };
}

function laad() {
  try {
    const d = JSON.parse(localStorage.getItem(OPSLAG_SLEUTEL));
    if (isGeldigeData(d)) return Object.assign(legeData(), d);
  } catch (e) { /* geen of onleesbare lokale opslag */ }
  return legeData();
}

function isGeldigeData(d) {
  return d && typeof d === 'object' &&
    ['werknemers', 'producten', 'registraties', 'betalingen'].every(k => Array.isArray(d[k]));
}

let db = laad();

function bewaar() {
  try {
    localStorage.setItem(OPSLAG_SLEUTEL, JSON.stringify(db));
  } catch (e) {
    melding('Opslaan is mislukt. Mogelijk is de opslag van het apparaat vol.\n\n' + e.message);
  }
}

const nieuwId = () => (self.crypto && crypto.randomUUID)
  ? crypto.randomUUID()
  : Date.now().toString(36) + Math.random().toString(36).slice(2);

const werknemer = id => db.werknemers.find(w => w.id === id);
const product = id => db.producten.find(p => p.id === id);
const naamVan = id => (werknemer(id) || { naam: '(onbekend)' }).naam;
const productNaam = id => (product(id) || { naam: '(onbekend)' }).naam;
const regBedrag = r => r.aantal * r.prijs;
const stuks = n => `${n} ${n === 1 ? 'stuk' : 'stuks'}`;
const opNaam = (a, b) => a.naam.localeCompare(b.naam, 'nl', { sensitivity: 'base' });

function saldoOverzicht() {
  const m = new Map();
  const get = id => {
    if (!m.has(id)) m.set(id, { verbruik: 0, betaald: 0, laatste: null });
    return m.get(id);
  };
  for (const r of db.registraties) {
    const s = get(r.werknemerId);
    s.verbruik += regBedrag(r);
    if (!s.laatste || r.datum > s.laatste) s.laatste = r.datum;
  }
  for (const b of db.betalingen) get(b.werknemerId).betaald += b.bedrag;
  for (const s of m.values()) s.open = s.verbruik - s.betaald;
  return m;
}

/* ---------- Opmaak-hulpjes ---------- */

const euroFmt = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' });
const euro = centen => euroFmt.format((centen || 0) / 100);

function leesBedrag(tekst) {
  if (typeof tekst !== 'string') return NaN;
  let t = tekst.replace(/[€\s]/g, '');
  if (!t) return NaN;
  // "1.234,50" → "1234.50"; "1,50" → "1.50"; "1.50" blijft
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  if (!/^-?\d+(\.\d{0,2})?$/.test(t)) return NaN;
  return Math.round(parseFloat(t) * 100);
}
const bedragInvoer = centen => ((centen || 0) / 100).toFixed(2).replace('.', ',');

function vandaag() {
  const d = new Date();
  return isoDatum(d);
}
function isoDatum(d) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function naarDate(iso) {
  const [j, m, d] = iso.split('-').map(Number);
  return new Date(j, m - 1, d);
}
const datumFmt = new Intl.DateTimeFormat('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const datumKortFmt = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short' });
const maandFmt = new Intl.DateTimeFormat('nl-NL', { month: 'long', year: 'numeric' });
const datumTekst = iso => iso ? datumFmt.format(naarDate(iso)) : '';
const datumKort = iso => iso ? datumKortFmt.format(naarDate(iso)) : '';
function datumRelatief(iso) {
  const t = vandaag();
  if (iso === t) return 'Vandaag';
  const gisteren = new Date(); gisteren.setDate(gisteren.getDate() - 1);
  if (iso === isoDatum(gisteren)) return 'Gisteren';
  return datumTekst(iso);
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- Acties (event-delegatie) ---------- */

let acties = {};
let actieTeller = 0;
function act(fn) {
  const k = 'a' + (++actieTeller);
  acties[k] = fn;
  return k;
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = acties[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el, e); }
});
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button][data-act]')) {
    e.preventDefault();
    e.target.click();
  }
});
for (const type of ['change', 'input']) {
  document.addEventListener(type, e => {
    const el = e.target.closest(`[data-${type}]`);
    if (!el) return;
    const fn = acties[el.dataset[type]];
    if (fn) fn(el, e);
  });
}

/* ---------- Navigatie ---------- */

const nav = { tab: 'registreren', stapel: [] };
let historieDiepte = 0;

const $view = document.getElementById('view');
const $titel = document.getElementById('title');
const $terug = document.getElementById('back-btn');

function gaNaarTab(tab) {
  prodBeheer.selectie = null;
  nav.tab = tab;
  nav.stapel = [];
  render();
  window.scrollTo(0, 0);
}
function open(view, params = {}) {
  nav.stapel.push({ view, params });
  history.pushState({ blikjes: true }, '');
  historieDiepte++;
  render();
  window.scrollTo(0, 0);
}
function terug() {
  if (historieDiepte > 0) history.back();
  else if (nav.stapel.length) { nav.stapel.pop(); render(); }
}
window.addEventListener('popstate', () => {
  if (historieDiepte > 0) historieDiepte--;
  if (sluitModal()) return;
  prodBeheer.selectie = null;
  if (nav.stapel.length) { nav.stapel.pop(); render(); window.scrollTo(0, 0); }
});
$terug.addEventListener('click', terug);
document.querySelectorAll('.tabbar button').forEach(b =>
  b.addEventListener('click', () => gaNaarTab(b.dataset.tab)));

const VIEWS = {};

function render() {
  acties = {};
  const top = nav.stapel[nav.stapel.length - 1];
  const view = top ? top.view : nav.tab;
  const resultaat = VIEWS[view](top ? top.params : {});
  $titel.textContent = resultaat.titel;
  document.title = resultaat.titel === 'Blikjes' ? 'Blikjes' : `${resultaat.titel} – Blikjes`;
  $view.innerHTML = resultaat.html;
  $terug.hidden = nav.stapel.length === 0;
  document.querySelectorAll('.tabbar button').forEach(b =>
    b.classList.toggle('active', b.dataset.tab === nav.tab));
  if (resultaat.na) resultaat.na();
}

/* ---------- Toast & modal ---------- */

const $toast = document.getElementById('toast');
let toastTimer = null;
function toast(bericht, knopTekst, knopActie, ms = 5000) {
  clearTimeout(toastTimer);
  $toast.innerHTML = `<span>${esc(bericht)}</span>`;
  if (knopTekst) {
    const b = document.createElement('button');
    b.textContent = knopTekst;
    b.onclick = () => { $toast.hidden = true; knopActie(); };
    $toast.appendChild(b);
  }
  $toast.hidden = false;
  toastTimer = setTimeout(() => { $toast.hidden = true; }, ms);
}

const $modal = document.getElementById('modal');
function openModal(html, bijOpenen) {
  $modal.innerHTML = html;
  $modal.showModal();
  if (bijOpenen) bijOpenen($modal);
  const eerste = $modal.querySelector('[autofocus]');
  if (eerste) setTimeout(() => eerste.focus(), 50);
}
function sluitModal() {
  if ($vraag.open) { $vraag.close(); return true; }
  if ($modal.open) { $modal.close(); return true; }
  return false;
}
$modal.addEventListener('click', e => { if (e.target === $modal) $modal.close(); });

// Eigen vensters in plaats van alert()/confirm(): mooier en overal hetzelfde.
const $vraag = document.getElementById('vraag');
function vraag(tekst, { ok = 'OK', annuleer = 'Annuleren', gevaar = false, alleenOk = false } = {}) {
  return new Promise(resolve => {
    $vraag.innerHTML = `<div class="dlg">
      <p style="margin-top:0;white-space:pre-line">${esc(tekst)}</p>
      <div class="btn-row">
        ${alleenOk ? '' : `<button type="button" class="btn" data-k="0">${esc(annuleer)}</button>`}
        <button type="button" class="btn ${gevaar ? 'danger' : 'primary'}" data-k="1">${esc(ok)}</button>
      </div></div>`;
    let antwoord = false;
    $vraag.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => {
      antwoord = b.dataset.k === '1';
      $vraag.close();
    }));
    $vraag.addEventListener('close', () => {
      resolve(antwoord);
    }, { once: true });
    $vraag.showModal();
  });
}
const melding = tekst => vraag(tekst, { alleenOk: true });

function formulier(form, opslaan) {
  form.addEventListener('submit', e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    if (opslaan(data, form) !== false) { $modal.close(); render(); }
  });
  form.querySelectorAll('[data-sluit]').forEach(b => b.addEventListener('click', () => $modal.close()));
}

function foutMelding(form, veld, tekst) {
  const el = form.elements[veld];
  el.setCustomValidity(tekst);
  el.reportValidity();
  el.addEventListener('input', () => el.setCustomValidity(''), { once: true });
  return false;
}

/* ---------- Registreren ---------- */

const reg = { datum: vandaag(), aantallen: {}, zoek: '' };

// Zoeken zonder hoofdletters en accenten: "creme" vindt ook "Crème".
const normaal = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Filtert de producttegels in het scherm zelf, zodat het toetsenbord open blijft.
function filterProducten() {
  const woorden = normaal(reg.zoek).split(/\s+/).filter(Boolean);
  let zichtbaar = 0;
  document.querySelectorAll('#productgrid [data-naam]').forEach(t => {
    const ok = woorden.every(w => t.dataset.naam.includes(w));
    t.hidden = !ok;
    if (ok) zichtbaar++;
  });
  const geen = document.getElementById('zoek-geen');
  if (geen) {
    geen.hidden = zichtbaar > 0 || !woorden.length;
    const naam = document.getElementById('zoek-geen-naam');
    if (naam) naam.textContent = reg.zoek.trim();
  }
  const wis = document.getElementById('zoek-wis');
  if (wis) wis.hidden = !reg.zoek;
  return zichtbaar;
}

VIEWS.registreren = () => {
  const actief = db.werknemers.filter(w => w.actief).sort(opNaam);
  if (!actief.length) {
    return {
      titel: 'Blikjes',
      html: `<div class="empty">
        <p><strong>Welkom!</strong><br>Voeg eerst je werknemers toe. Daarna kun je producten toevoegen en registreren.</p>
        <button class="btn primary" data-act="${act(() => werknemerModal())}">＋ Werknemer toevoegen</button>
      </div>`,
    };
  }
  const saldi = saldoOverzicht();
  const tegels = actief.map(w => {
    const s = saldi.get(w.id);
    const sub = s && s.open > 0 ? `open ${euro(s.open)}` : '&nbsp;';
    return `<div class="tile" role="button" tabindex="0" data-act="${act(() => kiesWerknemer(w.id))}">
      <span class="name">${esc(w.naam)}</span><span class="sub">${sub}</span></div>`;
  }).join('');
  return {
    titel: 'Registreren',
    html: `${datumMelding()}
      <h2>Wie heeft iets gepakt?</h2>
      <div class="grid">${tegels}
        <div class="tile" role="button" tabindex="0" data-act="${act(() => werknemerModal())}">
          <span class="name">＋ Werknemer</span><span class="sub">toevoegen</span></div>
      </div>`,
  };
};

function datumMelding() {
  if (reg.datum === vandaag()) return '';
  return `<div class="notice">Je registreert op <strong>${esc(datumTekst(reg.datum))}</strong>.
    <a href="#" data-act="${act(() => { reg.datum = vandaag(); render(); })}">Terug naar vandaag</a></div>`;
}

function kiesWerknemer(id) {
  reg.aantallen = {};
  reg.zoek = '';
  open('regProducten', { werknemerId: id });
}

VIEWS.regProducten = ({ werknemerId }) => {
  const w = werknemer(werknemerId);
  const actief = db.producten.filter(p => p.actief).sort(opNaam);
  let totaalAantal = 0, totaalBedrag = 0;
  for (const [pid, n] of Object.entries(reg.aantallen)) {
    const p = product(pid);
    if (!p || n <= 0) continue;
    totaalAantal += n;
    totaalBedrag += n * p.prijs;
  }
  const gekozen = Object.entries(reg.aantallen)
    .filter(([pid, n]) => n > 0 && product(pid))
    .map(([pid, n]) => `${n}× ${esc(product(pid).naam)}`).join(', ');
  const tegels = actief.map(p => {
    const n = reg.aantallen[p.id] || 0;
    return `<div class="tile product-tile ${n ? 'selected' : ''}" role="button" tabindex="0" data-naam="${esc(normaal(p.naam))}"
        data-act="${act(() => { reg.aantallen[p.id] = n + 1; render(); })}">
      <span class="name">${esc(p.naam)}</span><span class="sub">${euro(p.prijs)}</span>
      ${n ? `<span class="count">${n}</span>
        <button class="minus" aria-label="Eén minder" data-act="${act(() => { reg.aantallen[p.id] = n - 1; render(); })}">−</button>` : ''}
    </div>`;
  }).join('');

  return {
    titel: w ? w.naam : 'Registreren',
    html: `
      <label class="field"><span>Datum</span>
        <input type="date" value="${reg.datum}" max="${vandaag()}" data-change="${act(el => {
          if (el.value) reg.datum = el.value;
        })}"></label>
      <h2>Wat is er gepakt?</h2>
      ${actief.length ? `<div class="zoekbalk">
          <input type="search" id="zoek-product" placeholder="Zoek product…" autocomplete="off" enterkeyhint="search"
            aria-label="Zoek product" value="${esc(reg.zoek)}" data-input="${act(el => { reg.zoek = el.value; filterProducten(); })}">
          <button type="button" id="zoek-wis" class="zoek-wis" aria-label="Zoekopdracht wissen" hidden data-act="${act(() => {
            reg.zoek = '';
            const veld = document.getElementById('zoek-product');
            veld.value = '';
            filterProducten();
            veld.focus();
          })}">×</button>
        </div>` : '<p class="muted">Er zijn nog geen producten. Voeg er hieronder een toe.</p>'}
      <div id="zoek-geen" class="empty" hidden style="padding:16px">
        Geen product gevonden voor "<span id="zoek-geen-naam"></span>".<br>
        <button class="btn" data-act="${act(() => productModal(null, nieuw => {
          reg.aantallen[nieuw.id] = 1;
          reg.zoek = '';
        }, reg.zoek.trim()))}">＋ Toevoegen als nieuw product</button>
      </div>
      <div class="grid" id="productgrid">${tegels}
        <div class="tile" role="button" tabindex="0" data-act="${act(() => productModal(null, nieuw => {
          reg.aantallen[nieuw.id] = 1;
          reg.zoek = '';
        }))}">
          <span class="name">＋ Product</span><span class="sub">nieuw toevoegen</span></div>
      </div>
      <div class="sticky-bottom">
        <div class="summary"><span>${stuks(totaalAantal)}</span><span>${euro(totaalBedrag)}</span></div>
        ${gekozen ? `<div class="muted small" style="margin:-4px 0 10px">${gekozen}</div>` : ''}
        <button class="btn primary block" ${totaalAantal ? '' : 'disabled'}
          data-act="${act(() => slaRegistratieOp(werknemerId))}">Opslaan voor ${esc(w ? w.naam : '')}</button>
      </div>`,
    na: () => {
      filterProducten();
      const veld = document.getElementById('zoek-product');
      if (veld) veld.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const eerste = document.querySelector('#productgrid [data-naam]:not([hidden])');
        if (eerste && reg.zoek.trim()) { eerste.click(); toast('Toegevoegd: ' + eerste.querySelector('.name').textContent, null, null, 1500); }
      });
    },
  };
};

function slaRegistratieOp(werknemerId) {
  const nieuw = [];
  const nu = new Date().toISOString();
  for (const [pid, n] of Object.entries(reg.aantallen)) {
    const p = product(pid);
    if (!p || n <= 0) continue;
    nieuw.push({ id: nieuwId(), werknemerId, productId: pid, aantal: n, prijs: p.prijs, datum: reg.datum, aangemaakt: nu });
  }
  if (!nieuw.length) return;
  db.registraties.push(...nieuw);
  bewaar();
  const totaal = nieuw.reduce((s, r) => s + regBedrag(r), 0);
  const ids = new Set(nieuw.map(r => r.id));
  reg.aantallen = {};
  reg.zoek = '';
  terug();
  toast(`Opgeslagen: ${naamVan(werknemerId)} · ${euro(totaal)}`, 'Ongedaan maken', () => {
    db.registraties = db.registraties.filter(r => !ids.has(r.id));
    bewaar();
    render();
    toast('Registratie ongedaan gemaakt');
  });
}

/* ---------- Saldo's ---------- */

VIEWS.saldos = () => {
  const saldi = saldoOverzicht();
  const lijst = db.werknemers
    .filter(w => w.actief || (saldi.get(w.id) && saldi.get(w.id).open !== 0))
    .sort(opNaam);
  if (!lijst.length) {
    return { titel: "Saldo's", html: '<div class="empty">Nog geen werknemers.</div>' };
  }
  let totaalOpen = 0;
  for (const s of saldi.values()) totaalOpen += s.open;
  const rijen = lijst.map(w => {
    const s = saldi.get(w.id) || { open: 0, laatste: null };
    const cls = s.open > 0 ? 'open' : (s.open < 0 ? 'paid' : '');
    return `<button class="row" data-act="${act(() => open('werknemerDetail', { werknemerId: w.id }))}">
      <div class="main"><div class="title">${esc(w.naam)}${w.actief ? '' : ' <span class="muted small">(inactief)</span>'}</div>
        <div class="sub">${s.laatste ? 'Laatst: ' + esc(datumKort(s.laatste)) : 'Nog niets geregistreerd'}</div></div>
      <span class="amount ${cls}">${euro(s.open)}</span><span class="chev">›</span></button>`;
  }).join('');
  return {
    titel: "Saldo's",
    html: `<div class="card stat"><span class="muted">Totaal openstaand</span><span class="big">${euro(totaalOpen)}</span></div>
      <h2>Per werknemer</h2><div class="list">${rijen}</div>
      <p class="muted small">Een negatief bedrag betekent dat iemand tegoed heeft.</p>`,
  };
};

VIEWS.werknemerDetail = ({ werknemerId }) => {
  const w = werknemer(werknemerId);
  if (!w) return { titel: 'Onbekend', html: '<div class="empty">Werknemer niet gevonden.</div>' };
  const s = saldoOverzicht().get(werknemerId) || { open: 0, verbruik: 0, betaald: 0 };

  const regels = [
    ...db.registraties.filter(r => r.werknemerId === werknemerId).map(r => ({ soort: 'reg', datum: r.datum, t: r.aangemaakt || '', r })),
    ...db.betalingen.filter(b => b.werknemerId === werknemerId).map(b => ({ soort: 'bet', datum: b.datum, t: b.aangemaakt || '', b })),
  ].sort((a, b) => (b.datum + b.t).localeCompare(a.datum + a.t));

  let html = `<div class="card">
      <div class="stat"><span class="muted">Openstaand</span><span class="big amount ${s.open > 0 ? 'open' : ''}">${euro(s.open)}</span></div>
      <div class="muted small">Totaal verbruikt ${euro(s.verbruik)} · totaal betaald ${euro(s.betaald)}</div>
      <div class="btn-row">
        <button class="btn primary" data-act="${act(() => betalingModal(werknemerId))}">Betaling vastleggen</button>
        <button class="btn" data-act="${act(() => { nav.tab = 'registreren'; nav.stapel = []; kiesWerknemer(werknemerId); })}">Registreren</button>
      </div></div>`;

  if (!regels.length) {
    html += '<div class="empty">Nog niets geregistreerd.</div>';
  } else {
    let huidigeMaand = null;
    html += '<h2>Geschiedenis</h2><div class="list">';
    for (const item of regels) {
      const maand = item.datum.slice(0, 7);
      if (maand !== huidigeMaand) {
        huidigeMaand = maand;
        const maandTotaal = regels.filter(x => x.soort === 'reg' && x.datum.startsWith(maand))
          .reduce((t, x) => t + regBedrag(x.r), 0);
        html += `<div class="list-head" style="display:flex;justify-content:space-between">
          <span>${esc(maandFmt.format(naarDate(maand + '-01')))}</span><span>${euro(maandTotaal)}</span></div>`;
      }
      html += item.soort === 'reg' ? regRij(item.r, false) : betalingRij(item.b);
    }
    html += '</div>';
  }
  html += `<div class="btn-row"><button class="btn" data-act="${act(() => werknemerModal(w))}">Werknemer bewerken</button></div>`;
  return { titel: w.naam, html };
};

function regRij(r, metNaam) {
  const titel = `${r.aantal}× ${esc(productNaam(r.productId))}`;
  const sub = metNaam ? esc(naamVan(r.werknemerId)) : esc(datumTekst(r.datum));
  return `<button class="row" data-act="${act(() => registratieModal(r))}">
    <div class="main"><div class="title">${titel}</div><div class="sub">${sub}${r.aantal > 1 ? ` · ${euro(r.prijs)} p.st.` : ''}</div></div>
    <span class="amount">${euro(regBedrag(r))}</span></button>`;
}

function betalingRij(b) {
  return `<button class="row" data-act="${act(() => betalingModal(b.werknemerId, b))}">
    <div class="main"><div class="title">Betaling</div>
      <div class="sub">${esc(datumTekst(b.datum))}${b.opmerking ? ' · ' + esc(b.opmerking) : ''}</div></div>
    <span class="amount paid">− ${euro(b.bedrag)}</span></button>`;
}

function betalingModal(werknemerId, bestaand) {
  const s = saldoOverzicht().get(werknemerId) || { open: 0 };
  const standaard = bestaand ? bestaand.bedrag : Math.max(s.open, 0);
  openModal(`<form>
    <h3>${bestaand ? 'Betaling bewerken' : 'Betaling vastleggen'}</h3>
    <p class="muted small" style="margin-top:-6px">${esc(naamVan(werknemerId))} · openstaand ${euro(s.open)}</p>
    <label class="field"><span>Bedrag (€)</span>
      <input name="bedrag" inputmode="decimal" required autofocus value="${bedragInvoer(standaard)}"></label>
    <label class="field"><span>Datum</span><input type="date" name="datum" required value="${bestaand ? bestaand.datum : vandaag()}"></label>
    <label class="field"><span>Opmerking (optioneel)</span>
      <input name="opmerking" maxlength="100" placeholder="bijv. contant, Tikkie" value="${esc(bestaand ? bestaand.opmerking : '')}"></label>
    <div class="btn-row">
      ${bestaand ? '<button type="button" class="btn danger" data-verwijder>Verwijderen</button>' : '<button type="button" class="btn" data-sluit>Annuleren</button>'}
      <button class="btn primary">Opslaan</button>
    </div></form>`, m => {
    const form = m.querySelector('form');
    formulier(form, d => {
      const bedrag = leesBedrag(d.bedrag);
      if (!(bedrag > 0)) return foutMelding(form, 'bedrag', 'Vul een geldig bedrag in, bijv. 12,50');
      if (bestaand) Object.assign(bestaand, { bedrag, datum: d.datum, opmerking: d.opmerking.trim() });
      else db.betalingen.push({ id: nieuwId(), werknemerId, bedrag, datum: d.datum, opmerking: d.opmerking.trim(), aangemaakt: new Date().toISOString() });
      bewaar();
      toast(`Betaling van ${euro(bedrag)} opgeslagen`);
    });
    const del = form.querySelector('[data-verwijder]');
    if (del) del.addEventListener('click', async () => {
      if (!await vraag('Deze betaling verwijderen?', { ok: 'Verwijderen', gevaar: true })) return;
      db.betalingen = db.betalingen.filter(b => b.id !== bestaand.id);
      bewaar(); $modal.close(); render();
      toast('Betaling verwijderd');
    });
  });
}

/* ---------- Geschiedenis ---------- */

const filter = { werknemerId: '', productId: '', van: '', tot: '', limiet: 150 };

VIEWS.geschiedenis = () => {
  let lijst = db.registraties.filter(r =>
    (!filter.werknemerId || r.werknemerId === filter.werknemerId) &&
    (!filter.productId || r.productId === filter.productId) &&
    (!filter.van || r.datum >= filter.van) &&
    (!filter.tot || r.datum <= filter.tot));
  lijst.sort((a, b) => (b.datum + (b.aangemaakt || '')).localeCompare(a.datum + (a.aangemaakt || '')));

  const actiefFilter = filter.werknemerId || filter.productId || filter.van || filter.tot;
  const totaal = lijst.reduce((s, r) => s + regBedrag(r), 0);
  const zichtbaar = lijst.slice(0, filter.limiet);

  const opties = (items, gekozen) => items.slice().sort(opNaam)
    .map(i => `<option value="${i.id}" ${i.id === gekozen ? 'selected' : ''}>${esc(i.naam)}${i.actief ? '' : ' (inactief)'}</option>`).join('');
  const zet = sleutel => act(el => { filter[sleutel] = el.value; filter.limiet = 150; render(); });

  let html = `<details class="filters" ${actiefFilter ? 'open' : ''}><summary>Filteren${actiefFilter ? ' (actief)' : ''}</summary>
    <div class="card">
      <label class="field"><span>Werknemer</span><select data-change="${zet('werknemerId')}"><option value="">Iedereen</option>${opties(db.werknemers, filter.werknemerId)}</select></label>
      <label class="field"><span>Product</span><select data-change="${zet('productId')}"><option value="">Alle producten</option>${opties(db.producten, filter.productId)}</select></label>
      <div class="inline">
        <label class="field"><span>Van</span><input type="date" value="${filter.van}" data-change="${zet('van')}"></label>
        <label class="field"><span>Tot en met</span><input type="date" value="${filter.tot}" data-change="${zet('tot')}"></label>
      </div>
      ${actiefFilter ? `<button class="btn block" data-act="${act(() => { Object.assign(filter, { werknemerId: '', productId: '', van: '', tot: '' }); render(); })}">Filters wissen</button>` : ''}
    </div></details>`;

  if (!lijst.length) {
    html += `<div class="empty">${actiefFilter ? 'Geen registraties gevonden met deze filters.' : 'Nog niets geregistreerd.'}</div>`;
    return { titel: 'Geschiedenis', html };
  }

  html += `<p class="muted small">${lijst.length} ${lijst.length === 1 ? 'registratie' : 'registraties'} · totaal ${euro(totaal)}</p><div class="list">`;
  let dag = null;
  for (const r of zichtbaar) {
    if (r.datum !== dag) {
      dag = r.datum;
      const dagTotaal = lijst.filter(x => x.datum === dag).reduce((s, x) => s + regBedrag(x), 0);
      html += `<div class="list-head" style="display:flex;justify-content:space-between">
        <span>${esc(datumRelatief(dag))}</span><span>${euro(dagTotaal)}</span></div>`;
    }
    html += regRijGeschiedenis(r);
  }
  html += '</div>';
  if (lijst.length > zichtbaar.length) {
    html += `<div class="btn-row"><button class="btn" data-act="${act(() => { filter.limiet += 150; render(); })}">Meer tonen (${lijst.length - zichtbaar.length} over)</button></div>`;
  }
  return { titel: 'Geschiedenis', html };
};

function regRijGeschiedenis(r) {
  return `<button class="row" data-act="${act(() => registratieModal(r))}">
    <div class="main"><div class="title">${esc(naamVan(r.werknemerId))}</div>
      <div class="sub">${r.aantal}× ${esc(productNaam(r.productId))}${r.aantal > 1 ? ` · ${euro(r.prijs)} p.st.` : ''}</div></div>
    <span class="amount">${euro(regBedrag(r))}</span></button>`;
}

function registratieModal(r) {
  const opties = (items, gekozen) => items.filter(i => i.actief || i.id === gekozen).sort(opNaam)
    .map(i => `<option value="${i.id}" ${i.id === gekozen ? 'selected' : ''}>${esc(i.naam)}</option>`).join('');
  openModal(`<form>
    <h3>Registratie bewerken</h3>
    <label class="field"><span>Werknemer</span><select name="werknemerId">${opties(db.werknemers, r.werknemerId)}</select></label>
    <label class="field"><span>Product</span><select name="productId">${opties(db.producten, r.productId)}</select></label>
    <div class="inline">
      <label class="field"><span>Aantal</span><input type="number" name="aantal" min="1" max="999" step="1" required value="${r.aantal}"></label>
      <label class="field"><span>Prijs p.st. (€)</span><input name="prijs" inputmode="decimal" required value="${bedragInvoer(r.prijs)}"></label>
    </div>
    <label class="field"><span>Datum</span><input type="date" name="datum" required value="${r.datum}"></label>
    <div class="btn-row">
      <button type="button" class="btn danger" data-verwijder>Verwijderen</button>
      <button class="btn primary">Opslaan</button>
    </div></form>`, m => {
    const form = m.querySelector('form');
    form.elements.productId.addEventListener('change', e => {
      const p = product(e.target.value);
      if (p) form.elements.prijs.value = bedragInvoer(p.prijs);
    });
    formulier(form, d => {
      const prijs = leesBedrag(d.prijs);
      const aantal = parseInt(d.aantal, 10);
      if (!(prijs >= 0)) return foutMelding(form, 'prijs', 'Vul een geldige prijs in, bijv. 1,50');
      if (!(aantal >= 1)) return foutMelding(form, 'aantal', 'Aantal moet minimaal 1 zijn');
      Object.assign(r, { werknemerId: d.werknemerId, productId: d.productId, aantal, prijs, datum: d.datum });
      bewaar();
      toast('Registratie bijgewerkt');
    });
    form.querySelector('[data-verwijder]').addEventListener('click', async () => {
      if (!await vraag('Deze registratie verwijderen?', { ok: 'Verwijderen', gevaar: true })) return;
      const kopie = { ...r };
      db.registraties = db.registraties.filter(x => x.id !== r.id);
      bewaar(); $modal.close(); render();
      toast('Registratie verwijderd', 'Ongedaan maken', () => {
        db.registraties.push(kopie); bewaar(); render();
      });
    });
  });
}

/* ---------- Meer ---------- */

VIEWS.meer = () => {
  const heeftData = db.registraties.length > 0;
  const dagenGeleden = db.laatsteBackup ? Math.floor((Date.now() - new Date(db.laatsteBackup)) / 864e5) : null;
  const backupWaarschuwing = heeftData && (dagenGeleden === null || dagenGeleden >= 7)
    ? `<div class="notice warn">${dagenGeleden === null ? 'Je hebt nog geen back-up gemaakt.' : `Je laatste back-up is ${dagenGeleden} dagen oud.`}
       Alle gegevens staan alleen op deze telefoon. <a href="#" data-act="${act(() => open('backup'))}">Maak een back-up</a></div>`
    : '';
  const item = (titel, sub, fn) => `<button class="row" data-act="${act(fn)}">
    <div class="main"><div class="title">${titel}</div><div class="sub">${sub}</div></div><span class="chev">›</span></button>`;
  return {
    titel: 'Meer',
    html: `${backupWaarschuwing}
      <div class="list">
        ${item('Overzicht &amp; export', 'Totalen per periode, export naar Excel', () => open('overzicht'))}
      </div>
      <h2>Beheer</h2>
      <div class="list">
        ${item('Werknemers', `${db.werknemers.filter(w => w.actief).length} actief`, () => open('werknemers'))}
        ${item('Producten', `${db.producten.filter(p => p.actief).length} actief`, () => open('producten'))}
      </div>
      <h2>Gegevens</h2>
      <div class="list">
        ${item('Back-up', db.laatsteBackup ? 'Laatste: ' + esc(datumTekst(isoDatum(new Date(db.laatsteBackup)))) : 'Nog geen back-up gemaakt', () => open('backup'))}
        ${item('Installeren op telefoon', 'Als app op je beginscherm zetten', () => open('installeren'))}
      </div>
      <p class="muted small" style="text-align:center;margin-top:24px">Blikjes ${APP_VERSIE}</p>`,
  };
};

/* ---------- Overzicht & export ---------- */

const periode = { keuze: 'dezeMaand', van: '', tot: '' };
const openRijen = new Set();

function periodeGrenzen() {
  const nu = new Date();
  const j = nu.getFullYear(), m = nu.getMonth();
  switch (periode.keuze) {
    case 'dezeMaand': return [isoDatum(new Date(j, m, 1)), isoDatum(new Date(j, m + 1, 0))];
    case 'vorigeMaand': return [isoDatum(new Date(j, m - 1, 1)), isoDatum(new Date(j, m, 0))];
    case 'ditJaar': return [`${j}-01-01`, `${j}-12-31`];
    case 'aangepast': return [periode.van || '0000-01-01', periode.tot || '9999-12-31'];
    default: return ['0000-01-01', '9999-12-31'];
  }
}

function periodeNaam() {
  const [van, tot] = periodeGrenzen();
  switch (periode.keuze) {
    case 'dezeMaand': case 'vorigeMaand': return maandFmt.format(naarDate(van));
    case 'ditJaar': return van.slice(0, 4);
    case 'aangepast': return `${periode.van ? datumKort(periode.van) + ' ' + periode.van.slice(0, 4) : 'begin'} t/m ${periode.tot ? datumKort(periode.tot) + ' ' + periode.tot.slice(0, 4) : 'nu'}`;
    default: return 'Alles';
  }
}

function regsInPeriode() {
  const [van, tot] = periodeGrenzen();
  return db.registraties.filter(r => r.datum >= van && r.datum <= tot);
}

VIEWS.overzicht = () => {
  const regs = regsInPeriode();
  const [van, tot] = periodeGrenzen();
  const betaald = db.betalingen.filter(b => b.datum >= van && b.datum <= tot).reduce((s, b) => s + b.bedrag, 0);
  const perW = new Map();
  const perP = new Map();
  for (const r of regs) {
    if (!perW.has(r.werknemerId)) perW.set(r.werknemerId, { aantal: 0, bedrag: 0, producten: new Map() });
    const w = perW.get(r.werknemerId);
    w.aantal += r.aantal; w.bedrag += regBedrag(r);
    const wp = w.producten.get(r.productId) || { aantal: 0, bedrag: 0 };
    wp.aantal += r.aantal; wp.bedrag += regBedrag(r);
    w.producten.set(r.productId, wp);
    const p = perP.get(r.productId) || { aantal: 0, bedrag: 0 };
    p.aantal += r.aantal; p.bedrag += regBedrag(r);
    perP.set(r.productId, p);
  }
  const totaal = regs.reduce((s, r) => s + regBedrag(r), 0);
  const chip = (k, t) => `<button class="chip ${periode.keuze === k ? 'active' : ''}" data-act="${act(() => { periode.keuze = k; render(); })}">${t}</button>`;

  let html = `<div class="chips">
      ${chip('dezeMaand', 'Deze maand')}${chip('vorigeMaand', 'Vorige maand')}${chip('ditJaar', 'Dit jaar')}${chip('alles', 'Alles')}${chip('aangepast', 'Aangepast')}
    </div>`;
  if (periode.keuze === 'aangepast') {
    html += `<div class="inline">
      <label class="field"><span>Van</span><input type="date" value="${periode.van}" data-change="${act(el => { periode.van = el.value; render(); })}"></label>
      <label class="field"><span>Tot en met</span><input type="date" value="${periode.tot}" data-change="${act(el => { periode.tot = el.value; render(); })}"></label>
    </div>`;
  }
  html += `<div class="card">
      <div class="muted small" style="text-transform:capitalize">${esc(periodeNaam())}</div>
      <div class="stat"><span class="muted">Totaal verbruik</span><span class="big">${euro(totaal)}</span></div>
      <div class="muted small">${stuks(regs.reduce((s, r) => s + r.aantal, 0))} · betalingen in deze periode ${euro(betaald)}</div>
    </div>`;

  if (!regs.length) {
    html += '<div class="empty">Geen registraties in deze periode.</div>';
  } else {
    const rijen = [...perW.entries()]
      .map(([id, v]) => ({ id, naam: naamVan(id), ...v }))
      .sort(opNaam)
      .map(w => {
        const isOpen = openRijen.has(w.id);
        const detail = isOpen ? `<div class="breakdown">${[...w.producten.entries()]
          .map(([pid, v]) => ({ naam: productNaam(pid), ...v })).sort(opNaam)
          .map(p => `<div><span>${p.aantal}× ${esc(p.naam)}</span><span>${euro(p.bedrag)}</span></div>`).join('')}</div>` : '';
        return `<button class="row" data-act="${act(() => { isOpen ? openRijen.delete(w.id) : openRijen.add(w.id); render(); })}">
          <div class="main"><div class="title">${esc(w.naam)}</div><div class="sub">${stuks(w.aantal)}</div></div>
          <span class="amount">${euro(w.bedrag)}</span><span class="chev">${isOpen ? '⌄' : '›'}</span></button>${detail}`;
      }).join('');
    const prodRijen = [...perP.entries()]
      .map(([id, v]) => ({ naam: productNaam(id), ...v }))
      .sort((a, b) => b.aantal - a.aantal)
      .map(p => `<div class="row"><div class="main"><div class="title">${esc(p.naam)}</div><div class="sub">${stuks(p.aantal)}</div></div>
        <span class="amount">${euro(p.bedrag)}</span></div>`).join('');
    html += `<h2>Per werknemer</h2><div class="list">${rijen}</div>
      <h2>Per product</h2><div class="list">${prodRijen}</div>`;
  }

  html += `<h2>Exporteren</h2>
    <div class="card">
      <p class="muted small" style="margin-top:0">CSV-bestanden openen direct in Excel of Numbers. De export volgt de gekozen periode.</p>
      <button class="btn block" data-act="${act(exporteerOverzicht)}" ${regs.length ? '' : 'disabled'}>Totalen per werknemer</button>
      <div style="height:10px"></div>
      <button class="btn block" data-act="${act(exporteerRegels)}" ${regs.length ? '' : 'disabled'}>Alle regels (gedetailleerd)</button>
      <div style="height:10px"></div>
      <button class="btn block" data-act="${act(exporteerSaldi)}">Openstaande saldo's (actueel)</button>
    </div>`;
  return { titel: 'Overzicht', html };
};

function csvWaarde(v) {
  const s = String(v ?? '');
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const csvBedrag = centen => ((centen || 0) / 100).toFixed(2).replace('.', ',');

function downloadCsv(bestandsnaam, rijen) {
  // Puntkomma + komma als decimaalteken: zo opent Nederlandse Excel het goed.
  const tekst = '\uFEFF' + rijen.map(r => r.map(csvWaarde).join(';')).join('\r\n');
  downloadBestand(bestandsnaam, new Blob([tekst], { type: 'text/csv;charset=utf-8' }));
}

async function downloadBestand(bestandsnaam, blob) {
  const bestand = new File([blob], bestandsnaam, { type: blob.type });
  // Op telefoons werkt "delen" vaak beter dan downloaden (bijv. naar mail of bestanden).
  if (navigator.canShare && navigator.canShare({ files: [bestand] }) && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
    try { await navigator.share({ files: [bestand], title: bestandsnaam }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = bestandsnaam;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

function bestandsDeel() {
  const [van, tot] = periodeGrenzen();
  if (periode.keuze === 'alles') return 'alles';
  return `${van.startsWith('0000') ? 'begin' : van}_tm_${tot.startsWith('9999') ? vandaag() : tot}`;
}

function exporteerOverzicht() {
  const regs = regsInPeriode();
  const perW = new Map();
  for (const r of regs) {
    const v = perW.get(r.werknemerId) || { aantal: 0, bedrag: 0 };
    v.aantal += r.aantal; v.bedrag += regBedrag(r);
    perW.set(r.werknemerId, v);
  }
  const rijen = [['Werknemer', 'Aantal stuks', 'Bedrag (EUR)']];
  let ta = 0, tb = 0;
  [...perW.entries()].map(([id, v]) => ({ naam: naamVan(id), ...v })).sort(opNaam).forEach(w => {
    rijen.push([w.naam, w.aantal, csvBedrag(w.bedrag)]);
    ta += w.aantal; tb += w.bedrag;
  });
  rijen.push(['Totaal', ta, csvBedrag(tb)]);
  downloadCsv(`blikjes-totalen-${bestandsDeel()}.csv`, rijen);
}

function exporteerRegels() {
  const regs = regsInPeriode().slice().sort((a, b) => a.datum.localeCompare(b.datum) || naamVan(a.werknemerId).localeCompare(naamVan(b.werknemerId), 'nl'));
  const rijen = [['Datum', 'Werknemer', 'Product', 'Aantal', 'Prijs per stuk (EUR)', 'Bedrag (EUR)']];
  for (const r of regs) rijen.push([r.datum, naamVan(r.werknemerId), productNaam(r.productId), r.aantal, csvBedrag(r.prijs), csvBedrag(regBedrag(r))]);
  downloadCsv(`blikjes-regels-${bestandsDeel()}.csv`, rijen);
}

function exporteerSaldi() {
  const saldi = saldoOverzicht();
  const rijen = [['Werknemer', 'Totaal verbruik (EUR)', 'Totaal betaald (EUR)', 'Openstaand (EUR)']];
  db.werknemers.slice().sort(opNaam).forEach(w => {
    const s = saldi.get(w.id);
    if (!s && !w.actief) return;
    rijen.push([w.naam, csvBedrag(s ? s.verbruik : 0), csvBedrag(s ? s.betaald : 0), csvBedrag(s ? s.open : 0)]);
  });
  downloadCsv(`blikjes-saldi-${vandaag()}.csv`, rijen);
}

/* ---------- Werknemers & producten beheren ---------- */

VIEWS.werknemers = () => {
  const lijst = db.werknemers.slice().sort((a, b) => (b.actief - a.actief) || opNaam(a, b));
  const rijen = lijst.map(w => `<button class="row ${w.actief ? '' : 'inactive'}" data-act="${act(() => werknemerModal(w))}">
    <div class="main"><div class="title">${esc(w.naam)}</div>${w.actief ? '' : '<div class="sub">Inactief</div>'}</div><span class="chev">›</span></button>`).join('');
  return {
    titel: 'Werknemers',
    html: `<button class="btn primary block" data-act="${act(() => werknemerModal())}">＋ Werknemer toevoegen</button>
      <div style="height:14px"></div>
      ${lijst.length ? `<div class="list">${rijen}</div>` : '<div class="empty">Nog geen werknemers.</div>'}`,
  };
};

function werknemerModal(w) {
  const gebruikt = w && (db.registraties.some(r => r.werknemerId === w.id) || db.betalingen.some(b => b.werknemerId === w.id));
  openModal(`<form>
    <h3>${w ? 'Werknemer bewerken' : 'Nieuwe werknemer'}</h3>
    <label class="field"><span>Naam</span><input name="naam" required maxlength="60" autofocus autocomplete="off" value="${esc(w ? w.naam : '')}"></label>
    ${w ? `<label class="check"><input type="checkbox" name="actief" ${w.actief ? 'checked' : ''}> Actief (zichtbaar bij registreren)</label>` : ''}
    <div class="btn-row">
      ${w ? '<button type="button" class="btn danger" data-verwijder>Verwijderen</button>' : '<button type="button" class="btn" data-sluit>Annuleren</button>'}
      <button class="btn primary">Opslaan</button>
    </div></form>`, m => {
    const form = m.querySelector('form');
    formulier(form, d => {
      const naam = d.naam.trim();
      if (!naam) return foutMelding(form, 'naam', 'Vul een naam in');
      const dubbel = db.werknemers.find(x => x !== w && x.naam.toLowerCase() === naam.toLowerCase());
      if (dubbel) return foutMelding(form, 'naam', 'Er is al een werknemer met deze naam');
      if (w) Object.assign(w, { naam, actief: !!d.actief });
      else db.werknemers.push({ id: nieuwId(), naam, actief: true });
      bewaar();
      toast(w ? 'Werknemer bijgewerkt' : `${naam} toegevoegd`);
    });
    const del = form.querySelector('[data-verwijder]');
    if (del) del.addEventListener('click', async () => {
      if (gebruikt) {
        melding('Deze werknemer heeft al registraties of betalingen en kan daarom niet verwijderd worden.\n\nZet de werknemer op inactief: dan verdwijnt hij/zij uit het registratiescherm, maar blijft de geschiedenis bewaard.');
        return;
      }
      if (!await vraag(`${w.naam} verwijderen?`, { ok: 'Verwijderen', gevaar: true })) return;
      db.werknemers = db.werknemers.filter(x => x.id !== w.id);
      bewaar(); $modal.close();
      if (nav.stapel.length && nav.stapel[nav.stapel.length - 1].params.werknemerId === w.id) terug();
      else render();
      toast('Werknemer verwijderd');
    });
  });
}

const prodBeheer = { zoek: '', selectie: null }; // selectie: null = gewone modus, anders Set met ids

function filterProductLijst() {
  const woorden = normaal(prodBeheer.zoek).split(/\s+/).filter(Boolean);
  let zichtbaar = 0;
  document.querySelectorAll('#productlijst [data-naam]').forEach(r => {
    const ok = woorden.every(w => r.dataset.naam.includes(w));
    r.hidden = !ok;
    if (ok) zichtbaar++;
  });
  const geen = document.getElementById('prod-geen');
  if (geen) geen.hidden = zichtbaar > 0;
  const wis = document.getElementById('prod-zoek-wis');
  if (wis) wis.hidden = !prodBeheer.zoek;
  const alles = document.getElementById('prod-alles');
  if (alles) alles.textContent = woorden.length ? `Alle ${zichtbaar} gevonden selecteren` : 'Alles selecteren';
}

function zichtbareProductIds() {
  return [...document.querySelectorAll('#productlijst [data-naam]:not([hidden])')].map(r => r.dataset.id);
}

VIEWS.producten = () => {
  const lijst = db.producten.slice().sort((a, b) => (b.actief - a.actief) || opNaam(a, b));
  const sel = prodBeheer.selectie;
  const rijen = lijst.map(p => {
    const gekozen = sel && sel.has(p.id);
    const klik = sel
      ? act(() => { gekozen ? sel.delete(p.id) : sel.add(p.id); render(); })
      : act(() => productModal(p));
    return `<button class="row ${p.actief ? '' : 'inactive'} ${gekozen ? 'row-gekozen' : ''}" data-id="${esc(p.id)}" data-naam="${esc(normaal(p.naam))}" data-act="${klik}">
      ${sel ? `<span class="vinkje ${gekozen ? 'aan' : ''}" aria-hidden="true">${gekozen ? '✓' : ''}</span>` : ''}
      <div class="main"><div class="title">${esc(p.naam)}</div>${p.actief ? '' : '<div class="sub">Inactief</div>'}</div>
      <span class="amount">${euro(p.prijs)}</span>${sel ? '' : '<span class="chev">›</span>'}</button>`;
  }).join('');

  const zoekbalk = lijst.length ? `<div class="zoekbalk">
      <input type="search" id="prod-zoek" placeholder="Zoek in producten…" autocomplete="off" aria-label="Zoek in producten"
        value="${esc(prodBeheer.zoek)}" data-input="${act(el => { prodBeheer.zoek = el.value; filterProductLijst(); })}">
      <button type="button" id="prod-zoek-wis" class="zoek-wis" aria-label="Zoekopdracht wissen" hidden data-act="${act(() => {
        prodBeheer.zoek = '';
        const veld = document.getElementById('prod-zoek');
        veld.value = '';
        filterProductLijst();
      })}">×</button>
    </div>` : '';

  const knoppen = sel
    ? `<div class="chips">
        <button class="chip" id="prod-alles" data-act="${act(() => { zichtbareProductIds().forEach(id => sel.add(id)); render(); })}">Alles selecteren</button>
        <button class="chip" data-act="${act(() => { sel.clear(); render(); })}">Niets selecteren</button>
        <button class="chip" data-act="${act(() => { prodBeheer.selectie = null; render(); })}">Klaar</button>
      </div>`
    : `<div class="btn-row" style="margin-top:0">
        <button class="btn primary" data-act="${act(() => productModal())}">＋ Product</button>
        <button class="btn" data-act="${act(() => { imp.items = null; open('importeren'); })}">Lijst plakken</button>
      </div>
      ${lijst.length ? `<div class="btn-row" style="margin-top:10px">
        <button class="btn" data-act="${act(() => { prodBeheer.selectie = new Set(); render(); })}">Meerdere verwijderen…</button>
      </div>` : ''}
      <div style="height:14px"></div>`;

  return {
    titel: sel ? 'Selecteren' : 'Producten',
    html: `${knoppen}${zoekbalk}
      ${lijst.length
        ? `<div class="list" id="productlijst">${rijen}</div>
           <div id="prod-geen" class="empty" hidden>Geen producten gevonden.</div>`
        : '<div class="empty">Nog geen producten.<br>Tip: kopieer een menu van een website en kies <strong>Lijst plakken</strong>.</div>'}
      ${sel ? `<div class="sticky-bottom">
          <button class="btn danger block" ${sel.size ? '' : 'disabled'} data-act="${act(verwijderGeselecteerd)}">
            ${sel.size ? `${sel.size} ${sel.size === 1 ? 'product' : 'producten'} verwijderen` : 'Tik op producten om ze te selecteren'}</button>
        </div>` : ''}`,
    na: filterProductLijst,
  };
};

async function verwijderGeselecteerd() {
  const ids = [...prodBeheer.selectie].filter(id => product(id));
  if (!ids.length) return;
  const gebruikt = new Set(db.registraties.map(r => r.productId));
  const weg = ids.filter(id => !gebruikt.has(id));
  const inactief = ids.filter(id => gebruikt.has(id));
  let tekst = `${ids.length} ${ids.length === 1 ? 'product' : 'producten'} verwijderen?`;
  if (inactief.length) {
    tekst += `\n\n${inactief.length} daarvan ${inactief.length === 1 ? 'is' : 'zijn'} al eens geregistreerd. ` +
      `${inactief.length === 1 ? 'Dat product wordt' : 'Die worden'} op inactief gezet, zodat de geschiedenis en saldo's blijven kloppen.`;
  }
  if (!await vraag(tekst, { ok: 'Verwijderen', gevaar: true })) return;
  const kopie = db.producten.map(p => ({ ...p }));
  db.producten = db.producten.filter(p => !weg.includes(p.id));
  for (const p of db.producten) if (inactief.includes(p.id)) p.actief = false;
  bewaar();
  prodBeheer.selectie = null;
  render();
  const delen = [weg.length && `${weg.length} verwijderd`, inactief.length && `${inactief.length} op inactief`].filter(Boolean);
  toast(delen.join(', '), 'Ongedaan maken', () => {
    db.producten = kopie;
    bewaar();
    render();
    toast('Verwijderen ongedaan gemaakt');
  }, 8000);
}

/* ---------- Producten importeren uit geplakte tekst ---------- */

// Haalt namen en prijzen uit tekst die van een website, uit een PDF of uit Excel
// is gekopieerd. Herkent bijv. "Cola 1,50", "Cola - € 1.50", "Cola;1,50" en
// een naam met de prijs op de regel eronder.
function leesMenu(tekst) {
  // Getallen gevolgd door een inhoud of gewicht (0,33 l, 0,50 kg) zijn geen prijs.
  const prijsRe = /(?:€\s*)?(\d{1,4}[.,]\d{2})(?!\d)(?!\s*(?:l|ltr|liter|cl|ml|kg|gr?|gram|stuks?|st)\b)\s*(?:€|eur(?:o)?\b)?/gi;
  const regels = String(tekst || '').split(/\r?\n/).map(r => r.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const gevonden = [];
  const gezien = new Set();
  let losseNaam = null;
  for (const regel of regels) {
    const treffers = [...regel.matchAll(prijsRe)];
    if (!treffers.length) {
      losseNaam = /[a-zA-ZÀ-ÿ]/.test(regel) && regel.length <= 80 ? regel : null;
      continue;
    }
    // Staat er een €-teken bij een van de bedragen, neem dan het laatste daarvan.
    const metEuro = treffers.filter(t => /€|eur/i.test(t[0]));
    const laatste = (metEuro.length ? metEuro : treffers)[(metEuro.length ? metEuro : treffers).length - 1];
    let naam = regel.slice(0, laatste.index)
      .replace(/[\s.\-–—:;,|·•…_\t]+$/, '')
      .replace(/^[-–—•·*]+\s*/, '')
      .trim();
    if (!/[a-zA-ZÀ-ÿ]/.test(naam)) naam = losseNaam || '';
    losseNaam = null;
    if (!naam || naam.length > 80) continue;
    const prijs = leesBedrag(laatste[1]);
    if (!(prijs >= 0)) continue;
    const sleutel = naam.toLowerCase();
    if (gezien.has(sleutel)) continue;
    gezien.add(sleutel);
    gevonden.push({ naam, prijs });
  }
  return gevonden;
}

const imp = { tekst: '', items: null };

VIEWS.importeren = () => {
  if (!imp.items) {
    return {
      titel: 'Lijst plakken',
      html: `<div class="notice">
          <strong>Zo werkt het</strong>
          <ol class="small" style="margin:6px 0 0;padding-left:20px">
            <li>Open het bestelmenu op de website.</li>
            <li>Selecteer de lijst met producten en prijzen en kies <em>Kopieer</em>.</li>
            <li>Plak het hieronder en tik op <em>Producten zoeken</em>.</li>
          </ol>
          <p class="small" style="margin:8px 0 0">Je kunt daarna nog alles controleren. Niets wordt verstuurd: het blijft op deze telefoon.</p>
        </div>
        <label class="field"><span>Geplakte tekst</span>
          <textarea id="imp-tekst" rows="10" placeholder="Bijvoorbeeld:&#10;Cola 0,33 l   € 1,00&#10;Red Bull      € 1,75&#10;Chips paprika € 0,80" data-input="${act(el => { imp.tekst = el.value; })}">${esc(imp.tekst)}</textarea></label>
        <button class="btn primary block" data-act="${act(() => {
          const items = leesMenu(imp.tekst);
          if (!items.length) {
            melding('Er zijn geen producten met een prijs gevonden.\n\nZorg dat elke regel een naam en een prijs bevat, bijvoorbeeld "Cola 1,50".');
            return;
          }
          const bestaand = new Map(db.producten.map(p => [p.naam.toLowerCase(), p]));
          imp.items = items.map(i => {
            const b = bestaand.get(i.naam.toLowerCase());
            return { ...i, bestaatAl: !!b, oudePrijs: b ? b.prijs : null, kiezen: !b };
          });
          render();
          window.scrollTo(0, 0);
        })}">Producten zoeken</button>
        <div style="height:10px"></div>
        <label class="btn block">Of kies een bestand (.csv of .txt)
          <input type="file" accept=".csv,.txt,text/plain,text/csv" hidden data-change="${act(el => {
            const f = el.files && el.files[0];
            el.value = '';
            if (!f) return;
            const r = new FileReader();
            r.onload = () => { imp.tekst = String(r.result || ''); render(); };
            r.readAsText(f);
          })}"></label>`,
    };
  }

  const aantal = imp.items.filter(i => i.kiezen).length;
  const rijen = imp.items.map((i, n) => `<div class="row" style="align-items:flex-start">
      <input type="checkbox" style="width:22px;height:22px;margin-top:12px;accent-color:var(--accent)" ${i.kiezen ? 'checked' : ''}
        aria-label="Toevoegen" data-change="${act(el => { i.kiezen = el.checked; werkImportKnopBij(); })}">
      <div class="main">
        <div class="inline">
          <input value="${esc(i.naam)}" aria-label="Naam" maxlength="60" style="flex:2" data-input="${act(el => { i.naam = el.value; })}">
          <input value="${bedragInvoer(i.prijs)}" aria-label="Prijs" inputmode="decimal" style="flex:1" data-input="${act(el => { i.prijsTekst = el.value; })}">
        </div>
        ${i.bestaatAl ? `<div class="sub" style="margin-top:4px">Bestaat al (nu ${euro(i.oudePrijs)}). Aanvinken = prijs bijwerken.</div>` : ''}
      </div></div>`).join('');

  return {
    titel: 'Controleren',
    html: `<p class="muted small" style="margin-top:0">${imp.items.length} ${imp.items.length === 1 ? 'product' : 'producten'} gevonden.
        Pas namen of prijzen aan waar nodig en vink uit wat je niet wilt.</p>
      <div class="chips">
        <button class="chip" data-act="${act(() => { imp.items.forEach(i => { i.kiezen = true; }); render(); })}">Alles aanvinken</button>
        <button class="chip" data-act="${act(() => { imp.items.forEach(i => { i.kiezen = false; }); render(); })}">Alles uitvinken</button>
        <button class="chip" data-act="${act(() => { imp.items = null; render(); })}">Opnieuw plakken</button>
      </div>
      <div class="list">${rijen}</div>
      <div class="sticky-bottom">
        <button class="btn primary block" id="imp-knop" ${aantal ? '' : 'disabled'} data-act="${act(voerImportUit)}">${importKnopTekst(aantal)}</button>
      </div>`,
  };
};

const importKnopTekst = n => `${n} ${n === 1 ? 'product' : 'producten'} toevoegen`;
function werkImportKnopBij() {
  const knop = document.getElementById('imp-knop');
  if (!knop) return;
  const n = imp.items.filter(i => i.kiezen).length;
  knop.textContent = importKnopTekst(n);
  knop.disabled = !n;
}

function voerImportUit() {
  const gekozen = imp.items.filter(i => i.kiezen);
  const fouten = [];
  for (const i of gekozen) {
    i.naam = i.naam.trim();
    if (i.prijsTekst !== undefined) i.prijs = leesBedrag(i.prijsTekst);
    if (!i.naam) fouten.push('een product zonder naam');
    else if (!(i.prijs >= 0)) fouten.push(`${i.naam}: ongeldige prijs`);
  }
  if (fouten.length) { melding('Controleer eerst:\n\n' + fouten.slice(0, 8).join('\n')); return; }
  let nieuw = 0, bijgewerkt = 0;
  for (const i of gekozen) {
    const b = db.producten.find(p => p.naam.toLowerCase() === i.naam.toLowerCase());
    if (b) { b.prijs = i.prijs; b.actief = true; bijgewerkt++; }
    else { db.producten.push({ id: nieuwId(), naam: i.naam, prijs: i.prijs, actief: true }); nieuw++; }
  }
  bewaar();
  imp.items = null;
  imp.tekst = '';
  terug();
  toast([nieuw && `${nieuw} toegevoegd`, bijgewerkt && `${bijgewerkt} bijgewerkt`].filter(Boolean).join(', '));
}

function productModal(p, naToevoegen, standaardNaam = '') {
  const gebruikt = p && db.registraties.some(r => r.productId === p.id);
  openModal(`<form>
    <h3>${p ? 'Product bewerken' : 'Nieuw product'}</h3>
    <label class="field"><span>Naam</span><input name="naam" required maxlength="60" autofocus autocomplete="off" placeholder="bijv. Cola" value="${esc(p ? p.naam : standaardNaam)}"></label>
    <label class="field"><span>Prijs (€)</span><input name="prijs" inputmode="decimal" required placeholder="bijv. 1,00" value="${p ? bedragInvoer(p.prijs) : ''}"></label>
    ${p ? `<label class="check"><input type="checkbox" name="actief" ${p.actief ? 'checked' : ''}> Actief (zichtbaar bij registreren)</label>
      <p class="muted small">Een nieuwe prijs geldt alleen voor nieuwe registraties. Bestaande registraties houden hun oude prijs.</p>` : ''}
    <div class="btn-row">
      ${p ? '<button type="button" class="btn danger" data-verwijder>Verwijderen</button>' : '<button type="button" class="btn" data-sluit>Annuleren</button>'}
      <button class="btn primary">Opslaan</button>
    </div></form>`, m => {
    const form = m.querySelector('form');
    formulier(form, d => {
      const naam = d.naam.trim();
      const prijs = leesBedrag(d.prijs);
      if (!naam) return foutMelding(form, 'naam', 'Vul een naam in');
      if (!(prijs >= 0)) return foutMelding(form, 'prijs', 'Vul een geldige prijs in, bijv. 1,50');
      const dubbel = db.producten.find(x => x !== p && x.naam.toLowerCase() === naam.toLowerCase());
      if (dubbel) return foutMelding(form, 'naam', 'Er is al een product met deze naam');
      if (p) Object.assign(p, { naam, prijs, actief: !!d.actief });
      else {
        const nieuw = { id: nieuwId(), naam, prijs, actief: true };
        db.producten.push(nieuw);
        if (naToevoegen) naToevoegen(nieuw);
      }
      bewaar();
      toast(p ? 'Product bijgewerkt' : `${naam} toegevoegd`);
    });
    const del = form.querySelector('[data-verwijder]');
    if (del) del.addEventListener('click', async () => {
      if (gebruikt) {
        melding('Dit product is al geregistreerd en kan daarom niet verwijderd worden.\n\nZet het product op inactief: dan verdwijnt het uit het registratiescherm, maar blijft de geschiedenis bewaard.');
        return;
      }
      if (!await vraag(`${p.naam} verwijderen?`, { ok: 'Verwijderen', gevaar: true })) return;
      db.producten = db.producten.filter(x => x.id !== p.id);
      bewaar(); $modal.close(); render();
      toast('Product verwijderd');
    });
  });
}

/* ---------- Back-up ---------- */

VIEWS.backup = () => ({
  titel: 'Back-up',
  html: `<div class="notice">Alle gegevens staan <strong>alleen op deze telefoon</strong>. Maak regelmatig een back-up
      en bewaar die ergens anders (bijv. mail hem naar jezelf of zet hem in iCloud/Google Drive).</div>
    <div class="card">
      <p style="margin-top:0"><strong>Back-up maken</strong><br>
      <span class="muted small">${db.laatsteBackup ? 'Laatste back-up: ' + esc(new Date(db.laatsteBackup).toLocaleString('nl-NL')) : 'Je hebt nog geen back-up gemaakt.'}</span></p>
      <p class="muted small">${db.werknemers.length} werknemers · ${db.producten.length} producten · ${db.registraties.length} registraties · ${db.betalingen.length} betalingen</p>
      <button class="btn primary block" data-act="${act(maakBackup)}">Back-up opslaan</button>
    </div>
    <div class="card">
      <p style="margin-top:0"><strong>Back-up terugzetten</strong><br>
      <span class="muted small">Let op: dit vervangt alle huidige gegevens op deze telefoon.</span></p>
      <label class="btn block">Back-upbestand kiezen…
        <input type="file" accept=".json,application/json" hidden data-change="${act(zetBackupTerug)}"></label>
    </div>
    <div class="card">
      <p style="margin-top:0"><strong>Alles wissen</strong><br><span class="muted small">Verwijdert alle werknemers, producten, registraties en betalingen.</span></p>
      <button class="btn danger block" data-act="${act(wisAlles)}">Alle gegevens wissen</button>
    </div>`,
});

async function maakBackup() {
  const tijd = new Date().toISOString();
  const inhoud = JSON.stringify({ ...db, laatsteBackup: tijd, app: 'blikjes', exportDatum: tijd }, null, 2);
  const gelukt = await downloadBestand(`blikjes-backup-${vandaag()}.json`, new Blob([inhoud], { type: 'application/json' }));
  if (gelukt) {
    db.laatsteBackup = tijd;
    bewaar();
    render();
    toast('Back-up gemaakt');
  }
}

function zetBackupTerug(el) {
  const bestand = el.files && el.files[0];
  el.value = '';
  if (!bestand) return;
  const lezer = new FileReader();
  lezer.onload = async () => {
    let d;
    try { d = JSON.parse(lezer.result); } catch (e) { melding('Dit bestand is geen geldige back-up.'); return; }
    if (!isGeldigeData(d)) { melding('Dit bestand is geen geldige Blikjes-back-up.'); return; }
    const samenvatting = `${d.werknemers.length} werknemers, ${d.producten.length} producten, ${d.registraties.length} registraties en ${d.betalingen.length} betalingen`;
    if (!await vraag(`Back-up terugzetten?\n\nDe back-up bevat ${samenvatting}.\n\nAlle huidige gegevens worden vervangen.`, { ok: 'Terugzetten', gevaar: true })) return;
    const { app, exportDatum, ...rest } = d;
    db = Object.assign(legeData(), rest);
    bewaar();
    render();
    toast('Back-up teruggezet');
  };
  lezer.readAsText(bestand);
}

async function wisAlles() {
  if (!await vraag('Weet je zeker dat je ALLE gegevens wilt wissen?', { ok: 'Ja, wissen', gevaar: true })) return;
  if (!await vraag('Dit kan niet ongedaan worden gemaakt. Echt alles wissen?', { ok: 'Alles wissen', gevaar: true })) return;
  db = legeData();
  bewaar();
  gaNaarTab('registreren');
  toast('Alle gegevens gewist');
}

/* ---------- Installeren ---------- */

let installPrompt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; });

VIEWS.installeren = () => {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return {
    titel: 'Installeren',
    html: `${standalone ? '<div class="notice">De app is al geïnstalleerd op je beginscherm. 👍</div>' : ''}
      ${installPrompt ? `<button class="btn primary block" data-act="${act(async () => {
        installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; render();
      })}">Nu installeren</button><div style="height:14px"></div>` : ''}
      <div class="card"><strong>iPhone (Safari)</strong>
        <ol class="small"><li>Tik onderin op de deel-knop (vierkant met pijltje omhoog).</li>
        <li>Kies <em>Zet op beginscherm</em>.</li><li>Tik op <em>Voeg toe</em>.</li></ol></div>
      <div class="card"><strong>Android (Chrome)</strong>
        <ol class="small"><li>Tik rechtsboven op de drie puntjes.</li>
        <li>Kies <em>App installeren</em> of <em>Toevoegen aan startscherm</em>.</li></ol></div>
      <p class="muted small">Na installeren werkt de app ook zonder internet. Gebruik altijd dezelfde app (hetzelfde icoon):
      de gegevens zijn gekoppeld aan de browser waarin je ze hebt ingevoerd.</p>`,
  };
};

/* ---------- Opstarten ---------- */

if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persist().catch(() => {});
}
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
// Andere tab/venster wijzigde de gegevens: opnieuw inlezen.
window.addEventListener('storage', e => {
  if (e.key === OPSLAG_SLEUTEL) { db = laad(); render(); }
});

render();
