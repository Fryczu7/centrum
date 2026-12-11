// Apka Centrum (11.12.2026) – jedna apka zamiast Dnia, Wyników i Mojego panelu. Baza Supabase zycie-app, po zalogowaniu.
// Tabele zespołu, kasy i sprzedaży czyta dzięki regułom „tylko właściciel” (rutyny/migracje/20261211_centrum_dostep.sql).
import { ymd, addDays, trainingWeeks, exerciseProgress, progressFor, trendLabel, fmtSet, fmtKg, sortWorkouts, setCounts, mealTime, menuTimeline, menuChosen, chooseOption, eatItem, uneatItem } from './lib.js';
import { pantry, toBuy, stateLine, STAN } from './spizarnia.js';
import { parsujTrening } from './glos.js';
import { PALETY, paletaLubDomyslna, pomiaryMarki, prawdziweOdpowiedzi, stanAgentow, kasaMiesiac, lejek, LEJKI, ETAPY, szkiceDoOceny, zl } from './logika.js';
import { parsuj } from './kasa.js';

const sb = window.supabase.createClient('https://ywoqfvlnteejtzhqdpdd.supabase.co', 'sb_publishable_PqZkUBr4bwfeb90TWWylSw_gmH90JLU', { auth: { persistSession: true, autoRefreshToken: true } });

const $ = s => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); }
  for (const k of kids) if (k != null && k !== false) e.append(k);
  return e;
};
const toast = t => { const x = $('#toast'); x.textContent = t; x.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => x.classList.remove('on'), 2400); };
const fail = e => { console.error(e); toast(navigator.onLine ? 'Nie zapisano: ' + (e.message || e) : 'Nie zapisano – brak sieci'); };
const failLoad = e => { console.error(e); toast(navigator.onLine ? 'Nie udało się wczytać: ' + (e.message || e) : 'Brak sieci – pokazuję ostatni stan'); };
const MIES = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
const MIES_M = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];
const DNI_T = ['Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'];
const dzien = s => new Date(s.slice(0, 10) + 'T12:00:00');
const dShort = s => { const d = dzien(s); return d.getDate() + '.' + String(d.getMonth() + 1).padStart(2, '0'); };
const kiedy = t => { if (!t) return 'nigdy'; const d = ymd(new Date(t)); const g = new Date(t).toTimeString().slice(0, 5); return d === today ? 'dziś ' + g : d === addDays(today, -1) ? 'wczoraj ' + g : dShort(d); };
const fajka = '<svg width="15" height="15" viewBox="0 0 13 13" aria-hidden="true"><path d="M2.5 6.8l2.6 2.6 5.4-6" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const chev = () => el('span', { class: 'chev', html: '<svg width="9" height="14" viewBox="0 0 8 13" aria-hidden="true"><path d="M1.5 1.5l5 5-5 5" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>' });
const pusto = t => el('div', { class: 'pusto' }, t);
const odm = (n, a, b, c) => n === 1 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c;
// Adresy linków są w bazie (settings.ui.centrum_linki), nie w kodzie: repo jest publiczne, a arkusz ZT jest edytowalny dla każdego z linkiem.
const linki = () => (Array.isArray(cfg.ui?.centrum_linki) ? cfg.ui.centrum_linki : []).filter(x => Array.isArray(x) && /^https:\/\//i.test(String(x[1])));
const link = nazwa => linki().find(([n]) => n.toLowerCase().includes(nazwa))?.[1] || null;
const ODBIORCA_POWIEDZ = 'Argus Strażnik';

// ---------- stan ----------
let today = ymd(new Date()), view = 'start', itemKind = 'zakupy';
let cfg = { kcal_target: 2500, protein_target: 120 };
let days = [], meals = [], menu = null, modlitwy = [], goals = [], workouts = [], plans = [];
let items = [], products = [], purchases = [], firmy = [], pomiary = [];
let agenci = [], zdarzenia = [], akcept = [], moje = [], kontakty = [], kwiad = [], wysylki = [], odpowiedzi = [], automaty = [];
let transakcje = [], wplywy = [], importy = [], kamienie = [];
let gTPoz = [], gTKlucz = null, menuOpen = new Set(), busy = new Set();
const dzis = () => days.find(d => d.date === today) || { date: today };

async function load() {
  today = ymd(new Date());
  const od14 = addDays(today, -14), od60 = addDays(today, -62), od7 = new Date(Date.now() - 7 * 864e5).toISOString(), mies = today.slice(0, 8) + '01';
  const zapytania = {
    s: sb.from('settings').select('kcal_target,protein_target,training_min,ui').maybeSingle(),
    d: sb.from('days').select('date,training,kcal_target').gte('date', od14).lte('date', today),
    m: sb.from('meals').select('id,date,name,kcal,protein').eq('date', today),
    mn: sb.from('menu').select('*').eq('date', today).maybeSingle(),
    mo: sb.from('modlitwy').select('*').order('sort').order('created_at'),
    g: sb.from('goals').select('*').order('id'),
    wk: sb.from('workouts').select('*, workout_sets(*)').order('date', { ascending: false, nullsFirst: false }).limit(200),
    wp: sb.from('workout_plans').select('*').order('name'),
    it: sb.from('items').select('*').order('done').order('urgent', { ascending: false }).order('sort'),
    pr: sb.from('products').select('*').order('sort').order('name'),
    pu: sb.from('purchases').select('product_id,date').order('date', { ascending: false }).limit(3000),
    fi: sb.from('firmy').select('*').eq('aktywna', true).order('sort'),
    wpm: sb.from('wyniki_pomiary').select('data,marka,miara,wartosc,opis').gte('data', od60),
    ag: sb.from('zespol_agenci').select('*').order('id'),
    zd: sb.from('zespol_zdarzenia').select('agent,typ,utworzono,tokeny_we,tokeny_wy').gte('utworzono', od7).limit(5000),
    ak: sb.from('zespol_akceptacje').select('*').eq('stan', 'czeka').order('utworzono', { ascending: false }),
    mj: sb.from('zespol_wiadomosci').select('id,do,tresc,utworzono').eq('od', 'michal').order('utworzono', { ascending: false }).limit(5),
    ko: sb.from('zespol_kontakty').select('id,lejek,firma,osoba,stan').neq('lejek', 'etat'),
    // shortcut: max 1000 wiadomości (dziś ok. 360); przy większej liczbie – widok w bazie z ostatnią wiadomością kontaktu
    kw: sb.from('zespol_kontakty_wiadomosci').select('id,kontakt_id,kierunek,temat,tresc,agent,ocena_michala,utworzono').limit(5000),
    wy: sb.from('zespol_zagr_wysylki').select('wyslano').eq('stan', 'wyslany').eq('proba', false),
    od: sb.from('zespol_zagr_odpowiedzi').select('id,klasa,klasa_recznie,spam,proba,od,temat,utworzono'),
    au: sb.from('automaty').select('id,nazwa,opis,wlaczony').eq('wlaczony', true).order('id'),
    // shortcut: serwer oddaje max 1000 wierszy – bierzemy tylko ten miesiąc i przelewy bez źródła; gdy miesiąc przekroczy 1000 operacji – liczyć w bazie (kasa_miesiac)
    tr: sb.from('kasa_transakcje').select('id,data,kwota_gr,kategoria,zrodlo').gte('data', mies),
    tb: sb.from('kasa_transakcje').select('id,data,kwota_gr,kategoria,zrodlo').gt('kwota_gr', 0).is('kategoria', null).is('zrodlo', null),
    wl: sb.from('kasa_wplywy').select('zrodlo,netto,brutto,forma').eq('miesiac', mies),
    im: sb.from('kasa_importy').select('plik,od,do,nowe,utworzono').order('utworzono', { ascending: false }).limit(1),
    ka: sb.from('sprzedaz_kamienie').select('*').order('kolejnosc'),
  };
  const klucze = Object.keys(zapytania), q = await Promise.all(Object.values(zapytania));
  const zly = q.find(x => x.error); if (zly) failLoad(zly.error);
  const r = Object.fromEntries(klucze.map((k, i) => [k, q[i].error ? undefined : q[i].data]));
  if (r.s) cfg = r.s;
  days = r.d ?? days; meals = r.m ?? meals; if (r.mn !== undefined) menu = r.mn; modlitwy = r.mo ?? modlitwy; goals = r.g ?? goals;
  workouts = r.wk ?? workouts; plans = r.wp ?? plans; items = r.it ?? items; products = r.pr ?? products; purchases = r.pu ?? purchases;
  firmy = r.fi ?? firmy; pomiary = r.wpm ?? pomiary;
  agenci = r.ag ?? agenci; zdarzenia = r.zd ?? zdarzenia; akcept = r.ak ?? akcept; moje = r.mj ?? moje;
  kontakty = r.ko ?? kontakty; kwiad = r.kw ?? kwiad; wysylki = r.wy ?? wysylki; odpowiedzi = r.od ?? odpowiedzi; automaty = r.au ?? automaty;
  if (r.tr && r.tb) transakcje = [...new Map([...r.tr, ...r.tb].map(t => [t.id, t])).values()]; wplywy = r.wl ?? wplywy; importy = r.im ?? importy; kamienie = r.ka ?? kamienie;
  render();
}

// ---------- Start ----------
function renderStart() {
  const t = dzien(today);
  $('#startData').textContent = DNI_T[t.getDay()] + ', ' + t.getDate() + ' ' + MIES[t.getMonth()];
  const kcal = meals.reduce((a, x) => a + (x.kcal || 0), 0), bialko = meals.reduce((a, x) => a + (x.protein || 0), 0);
  const kt = dzis().kcal_target || cfg.kcal_target || 0, bt = cfg.protein_target || 0;
  const liczba = (etyk, v, cel, jedn, kolor) => el('div', {}, el('div', { class: 'etyk' }, etyk), el('div', { class: 'duza num' }, String(Math.round(v))), el('div', { class: 'etyk num' }, 'z ' + cel + ' ' + jedn),
    el('div', { class: 'pas' }, el('i', { style: `width:${cel ? Math.min(100, v / cel * 100) : 0}%;background:${kolor}` })));
  $('#jedzenie').replaceChildren(liczba('Kalorie', kcal, kt, 'kcal', 'var(--a2)'), liczba('Białko', bialko, bt, 'g', 'var(--akc)'));
  renderMenu(); renderKafle(); renderPowiedz();
  $('#modlitwy').replaceChildren(...(modlitwy.length ? modlitwy.map(m => el('details', {}, el('summary', { class: 'wiersz' }, el('span', { class: 'nazwa' }, m.title), chev()), el('div', { class: 'tekst' }, m.body)))
    : [pusto('Brak modlitw. Powiedz Claude: „dodaj modlitwę …”.')]));
  $('#linki').replaceChildren(...(linki().length ? [] : [pusto('Brak linków.')]), ...linki().map(([n, u]) => el('a', { class: 'wiersz', href: u, target: '_blank', rel: 'noopener' }, el('span', { class: 'nazwa' }, n), chev())));
}

// Menu na dziś – krótko: godzina, posiłek, wybrana opcja, „Zjadłem” / „Cofnij”, wybór opcji (decyzja Michała 11.12).
const kg = x => (x.kcal ?? '?') + ' kcal · ' + (x.protein ?? '?') + ' g białka';
function renderMenu() {
  const box = $('#menu');
  if (!menu) { $('#menuPod').textContent = ''; return box.replaceChildren(pusto('Na dziś nie ma menu.')); }
  const lista = menuTimeline(menu), zjedzone = lista.filter(({ x }) => x.eaten).length;
  $('#menuPod').textContent = zjedzone + ' z ' + lista.length;
  box.replaceChildren(...lista.map(({ i, x }) => {
    const ch = menuChosen(x), co = x.inne || ch, zajety = busy.has('slot' + i);
    const g = el('div', { class: 'g' }, el('span', { class: 'godz num' }, x.time || ''), el('b', {}, x.label || x.slot));
    if (x.eaten) return el('div', { class: 'menu-slot' }, el('div', { class: 'g zjedzone' }, g.firstChild, g.lastChild, el('span', { class: 'check on', html: fajka })),
      el('div', { class: 'co zjedzone' }, co?.name || 'zjedzone', co ? el('small', {}, kg(co)) : null),
      el('div', { class: 'akcje' }, el('button', { class: 'btn jasny', disabled: zajety || null, onclick: () => cofnijMenu(i) }, 'Cofnij')));
    const otwarte = !ch || menuOpen.has(i), opcje = x.options || [];
    return el('div', { class: 'menu-slot' }, g,
      otwarte ? el('div', { class: 'opcje', role: 'radiogroup', 'aria-label': x.label || x.slot }, ...opcje.map((o, oi) => el('button', { class: 'opcja', role: 'radio', 'aria-checked': String(x.chosen === oi), style: x.chosen === oi ? 'border-color:var(--akc)' : null, onclick: () => wybierz(i, oi) }, o.name, el('small', {}, kg(o)))))
        : el('div', { class: 'co' }, ch.name, el('small', {}, kg(ch))),
      ch ? el('div', { class: 'akcje' }, el('button', { class: 'btn', disabled: zajety || null, onclick: () => zjedz(i) }, 'Zjadłem'),
        opcje.length > 1 && !otwarte ? el('button', { class: 'btn jasny', onclick: () => { menuOpen.add(i); renderMenu(); } }, 'Zmień') : null) : null);
  }));
}
async function zapiszMenu(patch) {
  const przed = menu; menu = { ...menu, ...patch }; renderMenu();
  const { data, error } = await sb.from('menu').update({ ...patch, updated_at: new Date().toISOString() }).eq('date', przed.date).select('date');
  if (error || !data?.length) { fail(error || 'brak wiersza menu'); menu = przed; renderMenu(); return false; }
  return true;
}
async function wybierz(si, oi) {
  const slots = chooseOption(menu.slots, si, oi); if (!slots) return;
  menuOpen.delete(si); await zapiszMenu({ slots });
}
// „Zjadłem”: wpis do meals, potem eaten w menu; gdy menu się nie zapisze – wpis się cofa.
async function zjedz(i) {
  const k = 'slot' + i, r = eatItem(menu, 'slot', i); if (!r || busy.has(k)) return;
  busy.add(k); renderMenu();
  try {
    const { data, error } = await sb.from('meals').insert({ date: menu.date, time: mealTime(menu.date, new Date()), ...r.meal }).select().single();
    if (error) return fail(error);
    const patch = { slots: r.patch.slots.map((y, j) => j === i ? { ...y, meal_id: data.id } : y) };
    if (!await zapiszMenu(patch)) { await sb.from('meals').delete().eq('id', data.id); return; }
    meals.push(data); toast('Zjedzone: ' + data.name);
  } finally { busy.delete(k); renderStart(); }
}
async function cofnijMenu(i) {
  const k = 'slot' + i, id = menu.slots[i]?.meal_id; if (busy.has(k)) return;
  busy.add(k); renderMenu();
  const przed = menu.slots;
  try {
    if (!await zapiszMenu(uneatItem(menu, 'slot', i))) return;
    if (id) { const { error } = await sb.from('meals').delete().eq('id', id); if (error) { fail(error); await zapiszMenu({ slots: przed }); return; } meals = meals.filter(x => x.id !== id); }
    toast('Cofnięte');
  } finally { busy.delete(k); renderStart(); }
}

function kafel(etyk, duza, mala, cel, szeroki = false) {
  const tresc = [el('div', { class: 'etyk' }, el('span', {}, etyk), chev()), el('div', { class: 'duza num' }, duza), mala ? el('div', { class: 'etyk' }, mala) : null];
  return typeof cel === 'string' && cel.startsWith('http')
    ? el('a', { class: 'kar kafel' + (szeroki ? ' szeroki' : ''), href: cel, target: '_blank', rel: 'noopener' }, ...tresc)
    : el('button', { class: 'kar kafel' + (szeroki ? ' szeroki' : ''), onclick: () => show(cel) }, ...tresc);
}
function renderKafle() {
  const k = kasaMiesiac(transakcje, today), a = stanAgentow(agenci, zdarzenia);
  const gm = pomiaryMarki(pomiary, 'getmed'), zt = pomiaryMarki(pomiary, 'zlap-termin');
  const w = (m, miara) => m.get(miara)?.wartosc;
  const ztFilmy = zt.get('zapas_filmy');
  $('#kafle').replaceChildren(
    kafel('Decyzje', String(akcept.length), akcept.length ? 'czeka na Ciebie' : 'nic nie czeka', 'zespol'),
    kafel('Wydatki', zl(k.wydatki), MIES_M[dzien(today).getMonth()].toLowerCase(), 'kasa'),
    kafel('Agenci', String(a.pracuje), 'pracuje · wyłączonych ' + a.wylaczonych, 'zespol'),
    kafel('getmed', (w(gm, 'w_trakcie') ?? '–') + ' / ' + (w(gm, 'wyslane_kamie') ?? '–'), 'w trakcie / wysłane Kamie', link('getmed') || 'start'),
    kafel('Złap Termin', String(ztFilmy?.wartosc ?? '–') + (zt.get('zapas_dni') ? ' · ' + zt.get('zapas_dni').wartosc + ' dni' : ''),
      ztFilmy ? odm(ztFilmy.wartosc, 'gotowy film', 'gotowe filmy', 'gotowych filmów') + ': ' + ztFilmy.lista.join(', ') : 'brak pomiaru', link('złap') || 'start', true));
}

// Pole „powiedz”: każde wysłanie = od razu wpis w zespol_wiadomosci (przyczyna starej straty: czat panelu nie zapisywał nic).
function renderPowiedz() {
  $('#powLista').replaceChildren(...moje.map(m => el('div', { class: 'wiersz' }, el('span', { class: 'check on', html: fajka }),
    el('span', { class: 'nazwa' }, m.tresc, el('small', {}, 'zapisane ' + kiedy(m.utworzono) + ' · do: ' + m.do)))));
}
async function powiedz() {
  const tresc = $('#powTxt').value.trim(); if (!tresc) return toast('Napisz albo podyktuj, co chcesz przekazać');
  $('#powGo').disabled = true;
  const { data, error } = await sb.from('zespol_wiadomosci').insert({ od: 'michal', do: ODBIORCA_POWIEDZ, temat: 'Powiedz (Centrum)', tresc }).select('id,do,tresc,utworzono').single();
  $('#powGo').disabled = false;
  if (error) return fail(error); // tekst zostaje w polu – nic nie przepada
  $('#powTxt').value = ''; moje = [data, ...moje].slice(0, 5); renderPowiedz(); toast('Zapisane ✓');
}

// ---------- Trening (z apki Dzień, bez karty trenera; postęp i historia zwinięte) ----------
const KIND = { silownia: 'siłownia', wspinaczka: 'wspinaczka', kalistenika: 'kalistenika', bieg: 'bieg', inne: 'inne' };
const isDone = s => (s ?? 'zrobiony') === 'zrobiony';
function exRow(name, plan, pr) {
  const rng = plan && (plan.sets || plan.reps) ? (plan.sets ? plan.sets + ' × ' : '') + String(plan.reps || '').replace('-', '–') : '';
  const t = pr && trendLabel(pr.last, pr.prev);
  return el('div', { class: 'ex' }, el('div', { class: 'nm' }, name, rng ? el('span', { class: 'sm' }, ' · ' + rng) : null),
    pr ? el('div', {}, fmtSet(pr.last), t ? el('span', { class: pr.trend }, ' · ' + t) : null, el('span', { class: 'sm' }, ' · ' + dShort(pr.last.date))) : el('div', { class: 'sm' }, 'Jeszcze bez wyniku'),
    pr?.next ? el('div', { class: 'sm' }, 'Następnym razem: ' + pr.next) : null);
}
function renderTrening() {
  const min = cfg.training_min ?? 3, weeks = trainingWeeks(workouts, days, today, 5), w0 = weeks[0];
  $('#trenPod').textContent = 'Minimum ' + min + ' w tygodniu';
  const kinds = Object.entries(w0.byKind).map(([k, n]) => (KIND[k] || k) + ' ' + n).join(' · ');
  $('#wWeek').replaceChildren(el('div', { class: 'wewn' },
    el('div', { class: 'duza num' }, String(w0.done), ' ', el('small', {}, 'z ' + min)),
    el('div', { class: 'pas' }, el('i', { style: `width:${Math.min(100, w0.done / min * 100)}%;background:linear-gradient(90deg,var(--akc),var(--a2))` })),
    el('div', { class: 'etyk', style: 'margin-top:10px' }, [w0.done >= min ? 'minimum zrobione' : 'brakuje ' + (min - w0.done), kinds, w0.cancelled ? 'odwołane: ' + w0.cancelled : ''].filter(Boolean).join(' · '))));
  const progress = exerciseProgress(workouts.filter(w => isDone(w.status)), plans), moved = [...progress.values()].filter(p => p.trend);
  $('#wProg').replaceChildren(...(moved.length ? moved.slice(0, 10).map(p => el('div', { class: 'wiersz' }, el('span', { class: 'nazwa' }, p.name, el('small', {}, fmtSet(p.last))), el('span', { class: p.trend }, trendLabel(p.last, p.prev))))
    : [pusto('Pojawi się po drugim treningu tego samego ćwiczenia.')]));
  const norm = s => String(s || '').toLowerCase().trim(), sorted = sortWorkouts(workouts);
  $('#wPlans').replaceChildren(...plans.map(p => {
    const last = sorted.find(w => norm(w.name) === norm(p.name));
    return el('details', { class: 'kar', style: 'margin-bottom:12px' }, el('summary', { class: 'wiersz' }, el('span', { class: 'nazwa' }, p.name, el('small', {}, last?.date ? 'ostatnio ' + dShort(last.date) : 'jeszcze nie')), chev()),
      ...(p.exercises || []).map(e => exRow(e.name, e, progressFor(progress, e.name))));
  }));
  if (!plans.length) $('#wPlans').append(el('div', { class: 'kar' }, pusto('Brak planów. Powiedz Claude, jaki masz plan.')));
  $('#wHistN').textContent = sorted.length ? sorted.length + ' ' + odm(sorted.length, 'trening', 'treningi', 'treningów') : '';
  $('#wList').replaceChildren(...(sorted.length ? sorted.slice(0, 20).map(w => {
    const n = setCounts(w), st = w.status ?? 'zrobiony';
    const opis = st === 'odwolany' ? 'odwołane' : st === 'opuszczony' ? 'opuszczone' : n.work ? n.work + ' serii' : KIND[w.kind] || 'bez serii';
    return el('div', { class: 'wiersz' }, el('span', { class: 'nazwa' }, w.name, el('small', {}, opis)), el('span', { class: 'sekt' }, w.date ? dShort(w.date) : ''));
  }) : [pusto('Jeszcze nic.')]));
  renderGT();
}
function renderGT() {
  const box = $('#gTPrev');
  if (!gTPoz.length) return box.replaceChildren();
  const zle = gTPoz.some(c => c.problem);
  box.replaceChildren(...gTPoz.map((c, i) => el('div', { class: 'wiersz' },
    el('span', { class: 'nazwa' }, c.exercise, el('small', {}, c.problem || c.sets.map(s => (s.kg == null ? '' : fmtKg(s.kg) + '×') + s.reps).join(' · '))),
    el('button', { class: 'x', 'aria-label': 'Usuń ' + c.exercise, onclick: () => { gTPoz.splice(i, 1); renderGT(); } }, '×'))),
  el('div', { class: 'pole' }, el('button', { class: 'btn', id: 'gTSave', style: 'flex:1', disabled: zle ? '' : null, onclick: zapiszTrening }, zle ? 'Popraw zaznaczone' : 'Zapisz trening z dziś')));
}
async function zapiszTrening() {
  const btn = $('#gTSave'); btn.disabled = true; $('#gTGo').disabled = true;
  const wyslane = gTPoz;
  const { error } = await sb.rpc('trening_glosem', { p_date: today, p_klucz: gTKlucz, p_cwiczenia: wyslane.map(c => ({ exercise: c.exercise, sets: c.sets })) });
  btn.disabled = false; $('#gTGo').disabled = false;
  if (error) return fail(error); // klucz zostaje – ponowienie nie zdubluje serii
  const n = wyslane.reduce((a, c) => a + c.sets.length, 0);
  if (gTPoz === wyslane) { gTPoz = []; gTKlucz = null; $('#gTTxt').value = ''; renderGT(); }
  toast('Zapisane: ' + n + ' serii'); load();
}

// ---------- Praca: agencja (cold maile za granicę) i Nasze HighLevel ----------
function renderPraca() {
  const prawdziwe = prawdziweOdpowiedzi(odpowiedzi), tydzien = Date.now() - 7 * 864e5;
  const w7 = wysylki.filter(w => w.wyslano && new Date(w.wyslano).getTime() > tydzien).length;
  $('#maile').replaceChildren(
    el('div', {}, el('div', { class: 'etyk' }, 'Cold maile'), el('div', { class: 'duza num' }, String(wysylki.length)), el('div', { class: 'etyk' }, w7 + ' w 7 dni')),
    el('div', {}, el('div', { class: 'etyk' }, 'Odpowiedzi'), el('div', { class: 'duza num' }, String(prawdziwe.length)), el('div', { class: 'etyk' }, 'prawdziwe, bez odbić')));
  const wyp = odpowiedzi.filter(o => !o.proba && (o.klasa_recznie || o.klasa) === 'wypisanie').length, odb = odpowiedzi.filter(o => !o.proba && (o.klasa_recznie || o.klasa) === 'odbicie').length;
  $('#mailePod').textContent = [wyp ? wyp + ' ' + odm(wyp, 'wypisanie', 'wypisania', 'wypisań') : '', odb ? odb + ' ' + odm(odb, 'mail odbity', 'maile odbite', 'maili odbitych') + ' (nie liczę)' : ''].filter(Boolean).join(' · ');
  const l = lejek(kontakty);
  $('#lejki').replaceChildren(...Object.entries(LEJKI).map(([k, nazwa]) => {
    const liczby = l[k], max = Math.max(1, liczby[0]);
    return el('details', { class: 'kar', style: 'margin-bottom:12px', open: k === 'zagranica' ? '' : null },
      el('summary', { class: 'wiersz' }, el('span', { class: 'nazwa' }, nazwa, el('small', {}, liczby[0] + ' ' + odm(liczby[0], 'firma', 'firmy', 'firm') + ' · ' + liczby[4] + ' ' + odm(liczby[4], 'klient', 'klientów', 'klientów'))), chev()),
      el('div', { class: 'lejek' }, ...ETAPY.map(([, etyk], i) => el('div', { class: 'krok' }, el('span', {}, etyk), el('b', { class: 'num' }, String(liczby[i])),
        el('div', { class: 'pas' }, el('i', { style: `width:${liczby[i] / max * 100}%;background:var(--akc)` }))))));
  }));
  const sz = szkiceDoOceny(kontakty, kwiad);
  $('#szkiceN').textContent = sz.length ? String(sz.length) : '';
  $('#szkice').replaceChildren(...(sz.length ? sz.slice(0, 10).map(({ k, w }) => kartaSzkicu(k, w)) : [pusto('Nic do oceny.')]));
  $('#celeFirm').replaceChildren(...(kamienie.length ? kamienie.map(c => el('div', { class: 'wiersz' }, el('span', { class: 'check' + (c.osiagniety ? ' on' : ''), html: c.osiagniety ? fajka : '' }),
    el('span', { class: 'nazwa' }, c.nazwa, el('small', {}, c.osiagniety ? 'osiągnięty ' + dShort(c.osiagniety) : 'cel: ' + zl(c.kwota_mies) + ' miesięcznie'))))
    : [pusto('Brak celów.')]));
}
function kartaSzkicu(k, w) {
  const pole = el('textarea', { class: 'hidden', 'aria-label': 'Co poprawić', placeholder: 'Jednym zdaniem: co zmienić' });
  const karta = el('div', { class: 'mail' }, el('h3', {}, (k.firma || k.osoba || 'Firma') + (w.agent ? ' · ' + w.agent : '')),
    el('div', { class: 'etyk' }, w.temat || ''), el('div', { class: 'tresc', onclick: e => e.currentTarget.parentElement.classList.toggle('otwarty') }, w.tresc || ''));
  const popraw = el('button', { class: 'btn jasny', onclick: () => {
    if (pole.classList.contains('hidden')) { pole.classList.remove('hidden'); pole.focus(); popraw.textContent = 'Wyślij poprawkę'; return; }
    const t = pole.value.trim(); if (!t) return toast('Napisz jednym zdaniem, co zmienić');
    ocen(w, 'zla', 'POPRAW: ' + t, karta);
  } }, 'Popraw');
  karta.append(el('div', { class: 'pole', style: 'padding:10px 0 0' }, pole), el('div', { class: 'akcje', style: 'margin:12px 0 0' },
    el('button', { class: 'btn', onclick: () => ocen(w, 'dobra', null, karta) }, 'Wyślij'), popraw,
    el('button', { class: 'btn nie', onclick: () => ocen(w, 'zla', 'NIE WYSYŁAĆ', karta) }, 'Nie')));
  return karta;
}
async function ocen(w, ocena, uwaga, karta) {
  karta.querySelectorAll('button').forEach(b => { b.disabled = true; });
  const { data, error } = await sb.from('zespol_kontakty_wiadomosci').update({ ocena_michala: ocena, uwaga_michala: uwaga }).eq('id', w.id).is('ocena_michala', null).select('id');
  if (error) { karta.querySelectorAll('button').forEach(b => { b.disabled = false; }); return fail(error); }
  toast(!data.length ? 'Ten szkic był już oceniony' : ocena === 'dobra' ? 'Zatwierdzone – agent wyśle' : uwaga === 'NIE WYSYŁAĆ' ? 'Zapisane: nie wysyłać' : 'Poprawka zapisana');
  w.ocena_michala = ocena; renderPraca();
}

// ---------- Kasa ----------
function renderKasa() {
  const k = kasaMiesiac(transakcje, today), m = MIES_M[dzien(today).getMonth()], doKiedy = importy[0]?.do || k.ostatniaData;
  $('#kasaPod').textContent = m;
  $('#wydatki').replaceChildren(el('div', { class: 'etyk' }, 'Wydatki – ' + m.toLowerCase()), el('div', { class: 'duza num' }, zl(k.wydatki)),
    el('div', { class: 'etyk', style: 'margin-top:6px' }, doKiedy ? 'z wyciągu do ' + dShort(doKiedy) + (doKiedy < today.slice(0, 8) + '01' ? ' – wgraj wyciąg za ten miesiąc' : '') : 'wgraj wyciąg z mBanku'),
    ...k.kategorie.slice(0, 6).map(([n, v]) => el('div', { class: 'wiersz', style: 'padding:10px 0;min-height:0' }, el('span', { class: 'nazwa' }, n), el('span', { class: 'sekt num' }, zl(v)))));
  const zr = new Map(); for (const w of wplywy) zr.set(w.zrodlo || 'inne', (zr.get(w.zrodlo || 'inne') || 0) + Number(w.netto || 0));
  $('#wplywy').replaceChildren(...[...zr].map(([n, v]) => el('div', { class: 'wiersz' }, el('span', { class: 'nazwa' }, n), el('span', { class: 'sekt num' }, zl(v)))),
    ...(zr.size ? [] : [pusto('Jeszcze nic w tym miesiącu.')]),
    // przelewy bez przypisanego źródła = JEDNA pozycja zbiorcza (zamiast 87 osobnych decyzji)
    k.bezZrodla.n ? el('div', { class: 'wiersz' }, el('span', { class: 'nazwa' }, 'Przelewy bez źródła', el('small', {}, k.bezZrodla.n + ' ' + odm(k.bezZrodla.n, 'przelew', 'przelewy', 'przelewów') + ' z całego wyciągu')), el('span', { class: 'sekt num' }, zl(k.bezZrodla.zl))) : null);
  const im = importy[0];
  $('#wyciagStan').replaceChildren(im ? 'Ostatni wyciąg: ' + dShort(im.od) + ' – ' + dShort(im.do) : 'Jeszcze żadnego wyciągu', el('small', {}, im ? 'wgrany ' + kiedy(im.utworzono) : ''));
}
async function wgrajWyciag(plik) {
  if (!plik) return;
  try {
    const w = await parsuj(await plik.arrayBuffer());
    if (!w.wiersze.length) return toast('W pliku nie ma operacji');
    if (!confirm(`Wgrać ${w.wiersze.length} operacji (${dShort(w.od)} – ${dShort(w.do)})?`)) return;
    const { data, error } = await sb.rpc('centrum_kasa_import', { p_plik: plik.name, p_hash: w.hashPliku, p_wiersze: w.wiersze.map(({ saldo, ...r }) => r) });
    if (error) return fail(error);
    toast(data?.stan === 'duplikat' ? 'Ten plik był już wgrany' : 'Wgrane: ' + data.nowe + ' nowych z ' + data.wiersze);
    load();
  } catch (e) { fail(e); } finally { $('#csv').value = ''; }
}

// ---------- Zespół ----------
const STAN_AG = { pracuje: 'pracuje', czeka_na_michala: 'czeka na Ciebie', skonczyl: 'skończył', stoi: 'stoi' };
function renderZespol() {
  const a = stanAgentow(agenci, zdarzenia);
  $('#zespolPod').textContent = 'Pracuje ' + a.pracuje + ' · wyłączonych ' + a.wylaczonych + ' · ostatni ruch ' + kiedy(a.ostatni);
  $('#decN').textContent = akcept.length ? String(akcept.length) : '';
  $('#decyzje').replaceChildren(...(akcept.length ? akcept.map(kartaDecyzji) : [pusto('Nic nie czeka na Ciebie.')]));
  const tok = new Map(); for (const z of zdarzenia) tok.set(z.agent, (tok.get(z.agent) || 0) + (Number(z.tokeny_we) || 0) + (Number(z.tokeny_wy) || 0));
  const kolej = x => (x.wlaczony === false ? 2 : x.stan === 'pracuje' ? 0 : 1);
  $('#agenci').replaceChildren(...[...agenci].sort((x, y) => kolej(x) - kolej(y)).map(x => {
    const ruch = [x.zaktualizowano, ...zdarzenia.filter(z => z.agent === x.imie).map(z => z.utworzono)].filter(Boolean).sort().pop();
    const t = tok.get(x.imie) || 0;
    return el('details', {}, el('summary', { class: 'wiersz' },
      el('span', { class: 'nazwa' }, x.imie + (x.rola ? ' (' + x.rola + ')' : ''), el('small', {}, (x.wlaczony === false ? 'wyłączony' : STAN_AG[x.stan] || x.stan || '') + ' · ' + kiedy(ruch) + (t ? ' · ' + Math.round(t / 1000) + ' tys. tokenów w 7 dni' : ''))), chev()),
      el('div', { class: 'tekst' }, [x.zadanie_teraz && 'Teraz: ' + x.zadanie_teraz, x.ostatni_krok && 'Ostatnio: ' + x.ostatni_krok, x.nastepny_krok && 'Dalej: ' + x.nastepny_krok].filter(Boolean).join('\n') || 'Brak opisu.'));
  }));
}
const opcjeAkc = o => (Array.isArray(o) ? o : []).map(String).filter(x => !/^(tak|nie)$/i.test(x));
function kartaDecyzji(a) {
  const pole = el('textarea', { 'aria-label': 'Twoja odpowiedź', placeholder: 'Albo napisz / podyktuj odpowiedź' });
  const karta = el('div', { class: 'decyzja' }, el('h3', {}, a.co), a.dlaczego ? el('p', {}, a.dlaczego) : null, el('p', {}, a.agent + ' · ' + kiedy(a.utworzono)));
  const opcje = opcjeAkc(a.opcje);
  karta.append(el('div', { class: 'akcje' },
    ...(opcje.length ? opcje.map(o => el('button', { class: 'btn', onclick: () => odpowiedz(a, 'odpowiedz', o, karta) }, o))
      : [el('button', { class: 'btn', onclick: () => odpowiedz(a, 'tak', pole.value.trim() || null, karta) }, 'Tak'), el('button', { class: 'btn nie', onclick: () => odpowiedz(a, 'nie', pole.value.trim() || null, karta) }, 'Nie')])),
    el('div', { class: 'pole', style: 'padding:12px 0 0' }, pole), el('div', { class: 'akcje' }, el('button', { class: 'btn jasny', onclick: () => { const t = pole.value.trim(); if (!t) return toast('Najpierw napisz odpowiedź'); odpowiedz(a, 'odpowiedz', t, karta); } }, 'Wyślij odpowiedź')));
  return karta;
}
async function odpowiedz(a, stan, tekst, karta) {
  karta.querySelectorAll('button').forEach(b => { b.disabled = true; });
  const { data, error } = await sb.from('zespol_akceptacje').update({ stan, odpowiedz: tekst }).eq('id', a.id).eq('stan', 'czeka').select('id');
  if (error) { karta.querySelectorAll('button').forEach(b => { b.disabled = false; }); return fail(error); }
  toast(data.length ? 'Zapisane – ' + a.agent + ' dostanie odpowiedź' : 'Ktoś już odpowiedział');
  akcept = akcept.filter(x => x.id !== a.id); renderZespol(); renderKafle();
}

// ---------- Więcej: cele, zakupy, automaty, kolory ----------
function renderWiecej() {
  $('#cele').replaceChildren(...(goals.length ? goals.map(g => el('details', {}, el('summary', { class: 'wiersz' }, el('span', { class: 'nazwa' }, g.title, el('small', {}, g.progress ? g.progress + '%' : g.status || '')), chev()),
    el('div', { class: 'tekst' }, 'Gdzie jestem: ' + (g.where_now || '—') + '\nNastępny krok: ' + (g.next_step || '—') + (g.deadline ? '\nTermin: ' + dShort(g.deadline) : ''))))
    : [pusto('Brak celów.')]));
  // „Zgoda → wysyłka” i „…: po wysyłce” to dwie połowy jednej ścieżki – pokazane jako jeden automat.
  const grupy = new Map(); for (const a of automaty) { const n = a.nazwa.split(':')[0].trim(); if (!grupy.has(n)) grupy.set(n, a.opis || ''); }
  $('#autN').textContent = grupy.size ? String(grupy.size) : '';
  $('#automaty').replaceChildren(...(grupy.size ? [...grupy].map(([n, o]) => el('div', { class: 'wiersz' }, el('span', { class: 'nazwa' }, n, o ? el('small', {}, o) : null))) : [pusto('Żaden automat nie jest włączony.')]));
  renderZakupy(); renderPalety();
}
function renderZakupy() {
  $('#tZ').setAttribute('aria-pressed', String(itemKind === 'zakupy')); $('#tS').setAttribute('aria-pressed', String(itemKind === 'spizarnia'));
  const list = items.filter(i => i.kind === itemKind), zostalo = list.filter(i => !i.done).length;
  $('#zakupyPod').textContent = zostalo ? 'do kupienia: ' + zostalo : '';
  $('#items').replaceChildren(...list.map(i => el('div', { class: 'wiersz' },
    el('button', { class: 'check' + (i.done ? ' on' : ''), style: 'cursor:pointer;background:' + (i.done ? '' : 'none'), role: 'checkbox', 'aria-checked': String(!!i.done), 'aria-label': i.name, html: i.done ? fajka : '', onclick: async () => {
      const done = !i.done; const { error } = await sb.from('items').update({ done }).eq('id', i.id); if (error) return fail(error); i.done = done; renderZakupy();
    } }),
    el('span', { class: 'nazwa', style: i.done ? 'text-decoration:line-through;opacity:.6' : null }, (i.urgent ? 'Pilne: ' : '') + i.name, i.qty ? el('small', {}, i.qty) : null),
    el('button', { class: 'x', 'aria-label': 'Usuń ' + i.name, onclick: async () => {
      if (!confirm('Usunąć „' + i.name + '”?')) return; const { error } = await sb.from('items').delete().eq('id', i.id); if (error) return fail(error); items = items.filter(x => x.id !== i.id); renderZakupy();
    } }, '×'))));
  if (!list.length) $('#items').append(pusto('Pusto.'));
  const doneIds = list.filter(i => i.done).map(i => i.id);
  $('#iHint').replaceChildren(...(doneIds.length ? [el('button', { class: 'btn cichy', style: 'color:#fff;text-shadow:0 1px 8px rgb(0 0 0/.3)', onclick: async () => {
    const { error } = await sb.from('items').delete().in('id', doneIds); if (error) return fail(error); items = items.filter(i => !doneIds.includes(i.id)); renderZakupy(); toast('Kupione usunięte z listy');
  } }, 'Kupione (' + doneIds.length + ') – usuń z listy')] : []));
  const sp = itemKind === 'spizarnia' && products.length > 0;
  $('#spBuy').classList.toggle('hidden', !sp);
  if (!sp) return;
  const row = s => el('div', { class: 'wiersz' }, el('span', { class: 'nazwa' }, s.product.name + (s.product.usual_qty ? ' · ' + s.product.usual_qty : ''), el('small', {}, stateLine(s))), el('span', { class: 'stan ' + s.state }, STAN[s.state]));
  const buy = toBuy(products, purchases, today);
  $('#spBuyList').replaceChildren(...(buy.length ? buy.map(row) : [pusto('Nic się nie kończy.')]));
  void pantry; // pełna spiżarnia zostaje w apce Dzień
}
function ustawPalete(p) {
  p = paletaLubDomyslna(p); document.body.className = p;
  try { localStorage.setItem('centrum.paleta', p); } catch {}
  const baza = PALETY.find(x => x[0] === p)[3][0];
  document.querySelector('meta[name=theme-color]').content = baza;
  document.documentElement.style.background = matchMedia('(prefers-color-scheme: dark)').matches ? '#0c0c0c' : baza;
}
function renderPalety() {
  const akt = paletaLubDomyslna(document.body.className);
  $('#palety').replaceChildren(...PALETY.map(([id, nazwa, opis, k]) => el('button', { 'aria-pressed': String(id === akt), onclick: () => { ustawPalete(id); renderPalety(); } },
    el('i', { style: `background:linear-gradient(90deg,${k[0]} 0 33%,${k[1]} 33% 66%,${k[2]} 66%)` }), el('b', {}, nazwa), el('span', {}, opis))));
}

// ---------- nawigacja ----------
function show(v) {
  view = v; document.body.dataset.v = v;
  for (const s of document.querySelectorAll('main > section')) s.classList.toggle('hidden', s.id !== 'v-' + v);
  for (const b of document.querySelectorAll('nav.tab button')) { if (b.dataset.v === v) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  try { history.replaceState(null, '', '#' + v); } catch {}
  scrollTo(0, 0);
}
function render() { renderStart(); renderTrening(); renderPraca(); renderKasa(); renderZespol(); renderWiecej(); }

document.querySelectorAll('nav.tab button').forEach(b => { b.onclick = () => show(b.dataset.v); });
$('#powGo').onclick = powiedz;
$('#csv').onchange = e => wgrajWyciag(e.target.files[0]);
$('#tZ').onclick = () => { itemKind = 'zakupy'; renderZakupy(); };
$('#tS').onclick = () => { itemKind = 'spizarnia'; renderZakupy(); };
$('#iAdd').onclick = async () => {
  const name = $('#iNew').value.trim(); if (!name) return;
  const { data, error } = await sb.from('items').insert({ kind: itemKind, name, qty: $('#iQty').value.trim() || null }).select().single(); if (error) return fail(error);
  items.push(data); $('#iNew').value = $('#iQty').value = ''; renderZakupy();
};
$('#iNew').onkeydown = e => { if (e.key === 'Enter') $('#iAdd').click(); };
$('#gTGo').onclick = () => {
  const znane = [...new Set(workouts.flatMap(w => (w.workout_sets || []).map(s => s.exercise)).concat(plans.flatMap(p => (p.exercises || []).map(e => e.name))))];
  gTPoz = parsujTrening($('#gTTxt').value, znane); gTKlucz = crypto.randomUUID();
  if (!gTPoz.length) toast('Napisz albo podyktuj trening'); renderGT();
};
$('#logout').onclick = async () => { await sb.auth.signOut(); location.reload(); };
$('#bLogin').onclick = async () => {
  $('#lmsg').textContent = '…';
  const { error } = await sb.auth.signInWithPassword({ email: $('#lemail').value.trim(), password: $('#lpass').value });
  $('#lmsg').textContent = error ? 'Błąd: ' + error.message : '';
  if (!error) start();
};
$('#lpass').onkeydown = e => { if (e.key === 'Enter') $('#bLogin').click(); };

let startowane = false;
async function start() {
  const { data: { session } } = await sb.auth.getSession();
  $('#login').classList.toggle('hidden', !!session); $('#app').classList.toggle('hidden', !session);
  if (!session || startowane) return;
  startowane = true; show(['start', 'trening', 'praca', 'kasa', 'zespol', 'wiecej'].includes(location.hash.slice(1)) ? location.hash.slice(1) : view); await load();
}
ustawPalete(localStorage.getItem('centrum.paleta'));
start();
// Po powrocie do apki i co 5 minut świeże liczby (nowy dzień po północy też).
document.addEventListener('visibilitychange', () => { if (!document.hidden && startowane) load(); });
setInterval(() => { if (!document.hidden && startowane) load(); }, 5 * 60e3);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
