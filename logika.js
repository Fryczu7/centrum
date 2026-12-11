// Czyste funkcje apki Wyniki (bez DOM i sieci) – testy: node --test "test/*.test.mjs".
import { addDays, isTrainingText, withWorkoutDays } from './lib.js';

const minuty = t => { const m = String(t || '').match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
// Pora snu po północy liczona jako 24:xx, żeby 23:50 i 0:10 były blisko siebie.
const poraSnu = t => { const m = minuty(t); return m == null ? null : m < 12 * 60 ? m + 1440 : m; };
const mediana = a => { const s = [...a].sort((x, y) => x - y), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };

export const SEN_TOLERANCJA_MIN = 30;
// Daty, w które Michał poszedł spać o stałej porze: ±30 min od mediany pór z podanych dni (min. 3 wpisy).
export function stalaPora(days) {
  const pory = days.map(d => [d.date, poraSnu(d.bed)]).filter(([, p]) => p != null);
  if (pory.length < 3) return new Set();
  const m = mediana(pory.map(([, p]) => p));
  return new Set(pory.filter(([, p]) => Math.abs(p - m) <= SEN_TOLERANCJA_MIN).map(([d]) => d));
}

// 7 dni (od today−6 do today): dla każdego nawyku tablica true/false/null (null = dziś jeszcze nie zrobione).
// days: wiersze days z 14 dni, meals: {date,kcal}, workouts: treningi z datą i statusem, kcalCel: cel z ustawień.
export function siedemDni({ days, meals, workouts, today, kcalCel }) {
  const daty = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const dzien = new Map(withWorkoutDays(days, workouts).map(d => [d.date, d]));
  const kcal = new Map();
  for (const m of meals) if (m.kcal != null) kcal.set(m.date, (kcal.get(m.date) || 0) + m.kcal);
  const sen = stalaPora(days);
  const test = {
    rehab: d => !!dzien.get(d)?.rehab,
    kalorie: d => { const x = dzien.get(d), cel = x?.kcal_target || kcalCel; return x?.kcal_ok === true || (x?.kcal_ok !== false && cel > 0 && (kcal.get(d) || 0) >= cel); },
    leki: d => !!dzien.get(d)?.morning?.leki,
    trening: d => isTrainingText(dzien.get(d)?.training),
    sen: d => sen.has(d),
  };
  const out = { daty };
  for (const [k, f] of Object.entries(test)) out[k] = daty.map(d => (f(d) ? true : d === today ? null : false));
  return out;
}

// Dzień roboczy pn–pt, który dziś jest w miesiącu: „dzień 7 z 22”.
export function dniRobocze(today) {
  const [r, m] = today.split('-').map(Number), ost = new Date(Date.UTC(r, m, 0)).getUTCDate();
  let ktory = 0, wszystkie = 0;
  for (let d = 1; d <= ost; d++) {
    const dow = new Date(Date.UTC(r, m - 1, d)).getUTCDay();
    if (dow === 0 || dow === 6) continue;
    wszystkie++;
    if (d <= +today.slice(8)) ktory++;
  }
  return { ktory, wszystkie };
}

// Karta firmy: opublikowane w bieżącym miesiącu (filmy_wyniki), ostatnie pomiary (wyniki_pomiary), cel.
export function stanFirmy(firma, filmy, pomiary, today) {
  const od = today.slice(0, 8) + '01';
  const moje = filmy.filter(f => f.konto === firma.konto);
  const opublikowane = moje.filter(f => f.opublikowano >= od && f.opublikowano <= today).length;
  const ostatni = miara => pomiary.filter(p => p.marka === firma.konto && p.miara === miara).sort((a, b) => (a.data < b.data ? 1 : -1))[0] || null;
  const zapas = ostatni('zapas_filmy'), prod = ostatni('w_produkcji');
  const cel = firma.cel_miesiac ?? null;
  const ost = moje.map(f => f.opublikowano).filter(Boolean).sort().pop() || null;
  return {
    opublikowane, cel,
    zapas: zapas ? Number(zapas.wartosc) : null, zapasData: zapas?.data || null,
    wProdukcji: prod ? Number(prod.wartosc) : null,
    doZrobienia: cel == null ? null : Math.max(0, cel - opublikowane - (zapas ? Number(zapas.wartosc) : 0)),
    procent: cel ? Math.min(1, opublikowane / cel) : 0,
    ostatniFilm: ost,
  };
}

export const PALETY = [
  ['paw', 'Paw', 'szmaragd, kobalt, złoto', ['#0d3b2e', '#1d3c9e', '#c9a24a']],
  ['pist', 'Pistacja', 'zieleń, bordo, krem', ['#5d1230', '#9cbf3b', '#c23a6b']],
  ['zim', 'Zimorodek', 'turkus, rdzawy, piasek', ['#0b4f5c', '#1f8fa3', '#e0692a']],
  ['figa', 'Figa', 'śliwka, koral, krem', ['#3d1530', '#c9475f', '#7a3d6b']],
  ['law', 'Lawenda', 'liliowy, szałwia, krem', ['#4b3f78', '#9a86c9', '#7f9a76']],
  ['kok', 'Kokos', 'czekolada, krem', ['#3b251a', '#7a5236', '#d8c2a5']],
];
export const paletaLubDomyslna = p => (PALETY.some(x => x[0] === p) ? p : 'paw');

// ---------- Centrum (11.12.2026) ----------
// Najnowszy pomiar każdej miary marki (wyniki_pomiary). Wiersz z opisem „= inna_miara” to kopia innej liczby – pomijany.
// lista = nazwy filmów z opisu („a; b; c”).
export function pomiaryMarki(pomiary, marka) {
  const out = new Map();
  for (const p of pomiary) {
    if (p.marka !== marka || /^\s*=/.test(p.opis || '')) continue;
    const s = out.get(p.miara);
    if (!s || p.data > s.data) out.set(p.miara, { ...p, wartosc: Number(p.wartosc), lista: String(p.opis || '').split(/;\s*/).map(x => x.trim()).filter(Boolean) });
  }
  return out;
}

// Prawdziwe odpowiedzi firm na cold maile: bez prób, spamu, odbić (mailer-daemon) i wypisań.
export const odpowiedzKlasa = o => o.klasa_recznie || o.klasa;
export const prawdziweOdpowiedzi = odp => odp.filter(o => !o.proba && !o.spam && !['odbicie', 'wypisanie'].includes(odpowiedzKlasa(o)));

// Agenci: ilu pracuje (włączony + stan „pracuje”), ilu wyłączonych, kiedy ostatni ruch (agent albo zdarzenie).
export function stanAgentow(agenci, zdarzenia) {
  const czasy = [...agenci.map(a => a.zaktualizowano), ...zdarzenia.map(z => z.utworzono)].filter(Boolean).sort();
  return {
    pracuje: agenci.filter(a => a.wlaczony !== false && a.stan === 'pracuje').length,
    wlaczonych: agenci.filter(a => a.wlaczony !== false).length,
    wylaczonych: agenci.filter(a => a.wlaczony === false).length,
    ostatni: czasy.pop() || null,
  };
}

// Kasa: wydatki bieżącego miesiąca (zł, bez przelewów własnych) i przelewy przychodzące bez źródła jako JEDNA pozycja.
export function kasaMiesiac(transakcje, today) {
  const od = today.slice(0, 8) + '01';
  const tenMies = transakcje.filter(t => t.data >= od && t.data <= today);
  const wyd = tenMies.filter(t => Number(t.kwota_gr) < 0 && t.kategoria !== 'Przelew własny');
  const bez = transakcje.filter(t => Number(t.kwota_gr) > 0 && !t.kategoria && !t.zrodlo);
  const kat = new Map();
  for (const t of wyd) kat.set(t.kategoria || 'Bez kategorii', (kat.get(t.kategoria || 'Bez kategorii') || 0) - Number(t.kwota_gr));
  return {
    wydatki: -wyd.reduce((a, t) => a + Number(t.kwota_gr), 0) / 100,
    kategorie: [...kat].map(([k, gr]) => [k, gr / 100]).sort((a, b) => b[1] - a[1]),
    bezKategoriiMies: wyd.filter(t => !t.kategoria).length,
    bezZrodla: { n: bez.length, zl: bez.reduce((a, t) => a + Number(t.kwota_gr), 0) / 100 },
    ostatniaData: transakcje.map(t => t.data).sort().pop() || null,
  };
}

// Lejek agencji i Naszego HighLevel (bez lejka „etat” – Michał nie szuka etatu).
export const LEJKI = { zagranica: 'Agencja – zagranica', strony: 'Nasze HighLevel – strony', zlecenia: 'Zlecenia' };
export const ETAPY = [['szukane', 'Znalezione'], ['mail', 'Mail wysłany'], ['odpowiedz', 'Odpowiedź'], ['rozmowa', 'Rozmowa'], ['klient', 'Klient']];
const ETAP_STANU = { do_wyslania: 'szukane', wyslane: 'mail', brak_odpowiedzi: 'mail', odmowa: 'mail', nie_pisac: null, odpowiedz: 'odpowiedz', rozmowa: 'rozmowa', oferta: 'rozmowa', umowa: 'klient', klient: 'klient' };
// Liczba w etapie = ile firm doszło CO NAJMNIEJ do tego etapu.
export function lejek(kontakty) {
  const out = {};
  for (const l of Object.keys(LEJKI)) {
    const moje = kontakty.filter(k => k.lejek === l).map(k => ETAPY.findIndex(([e]) => e === ETAP_STANU[k.stan])).filter(i => i >= 0);
    out[l] = ETAPY.map((_, i) => moje.filter(x => x >= i).length);
  }
  return out;
}

// Szkice maili do oceny (jak w panelu): kontakt „do_wyslania”, ostatnia wiadomość wysłana przez agenta bez oceny Michała.
export function szkiceDoOceny(kontakty, wiadomosci) {
  const po = new Map();
  for (const w of wiadomosci) { if (!po.has(w.kontakt_id)) po.set(w.kontakt_id, []); po.get(w.kontakt_id).push(w); }
  return kontakty.filter(k => k.stan === 'do_wyslania' && k.lejek !== 'etat').map(k => {
    const ws = (po.get(k.id) || []).sort((a, b) => (a.utworzono < b.utworzono ? -1 : 1)), w = ws[ws.length - 1];
    return w && w.kierunek === 'wyslana' && !w.ocena_michala ? { k, w } : null;
  }).filter(Boolean);
}

export const zl = n => Math.round(n).toLocaleString('pl-PL').replace(/\u00a0/g, ' ') + ' zł';
