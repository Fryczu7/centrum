// Parser wyciągu CSV z mBanku – przeniesiony 1:1 z panelu zespołu (panel.html), żeby hashe wierszy były te same co w kasa_transakcje.
// Testy: test/kasa.test.mjs.
function dekoduj(bufor){
  const b = bufor instanceof Uint8Array ? bufor : new Uint8Array(bufor);
  if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return { tekst: new TextDecoder("utf-8").decode(b.subarray(3)), kodowanie: "UTF-8" };
  try { return { tekst: new TextDecoder("utf-8", { fatal: true }).decode(b), kodowanie: "UTF-8" }; }
  catch { return { tekst: new TextDecoder("windows-1250").decode(b), kodowanie: "Windows-1250" }; }
}
const NAGLOWEK = /^\s*"?\s*#?\s*data\s+(operacji|księgowania|ksiegowania)/i;
function separator(linia){
  let sr = 0, pr = 0, cudz = false;
  for (const c of linia){ if (c === '"') cudz = !cudz; else if (!cudz){ if (c === ";") sr++; else if (c === ",") pr++; } }
  return sr >= pr ? ";" : ",";
}
function rozbij(tekst, sep){          // CSV z cudzysłowami (także pola z nową linią w środku)
  const wiersze = []; let w = [], pole = "", cudz = false;
  for (let i = 0; i < tekst.length; i++){
    const c = tekst[i];
    if (cudz){ if (c === '"'){ if (tekst[i+1] === '"'){ pole += '"'; i++; } else cudz = false; } else pole += c; }
    else if (c === '"') cudz = true;
    else if (c === sep){ w.push(pole); pole = ""; }
    else if (c === "\n" || c === "\r"){ if (c === "\r" && tekst[i+1] === "\n") i++; w.push(pole); wiersze.push(w); w = []; pole = ""; }
    else pole += c;
  }
  if (pole !== "" || w.length){ w.push(pole); wiersze.push(w); }
  return wiersze;
}
const norm = (s) => String(s || "").replace(/^﻿/, "").trim().replace(/^#/, "").trim().toLowerCase();
function kolumny(nagl){
  const n = nagl.map(norm);
  const znajdz = (...testy) => { for (const t of testy){ const i = n.findIndex(x => typeof t === "string" ? x === t : t.test(x)); if (i >= 0) return i; } return -1; };
  return {
    data: znajdz("data operacji", /^data ksi[eę]gowania$/, /^data/),
    opis: znajdz("opis operacji", /^opis/),
    tytul: znajdz("tytuł", "tytul", /^tytu/),
    kontrahent: znajdz("nadawca/odbiorca", /odbiorc|nadawc|kontrahent/),
    konto: znajdz("numer konta", /^numer konta|^rachunek (nadawcy|odbiorcy)/),
    kwota: znajdz("kwota", /^kwota/),
    saldo: znajdz(/^saldo/),
  };
}
export function dataISO(s){
  s = String(s || "").trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{2})[.\-/](\d{2})[.\-/](\d{4})/); if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}
export function kwota(s){
  if (s == null) return NaN;
  let t = String(s).replace(/pln|zł/gi, "").replace(/[\s  ']/g, "").replace(/−/g, "-");
  if (t.includes(",") && t.includes(".")) t = t.replace(/\./g, "");
  if (!/^[-+]?\d+([.,]\d+)?$/.test(t)) return NaN;
  return Number(t.replace(",", "."));
}
const tnij = (s) => String(s || "").replace(/\s+/g, " ").trim();
async function sha256(dane){
  const b = typeof dane === "string" ? new TextEncoder().encode(dane) : dane;
  const h = await crypto.subtle.digest("SHA-256", b);
  return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, "0")).join("");
}
// Wyciąg z mBanku → wiersze dla kasa_import: {data, opis, kontrahent, konto, kwota (zł), hash}.
export async function parsuj(bufor){
  const bajty = bufor instanceof Uint8Array ? bufor : new Uint8Array(bufor);
  const { tekst, kodowanie } = dekoduj(bajty);
  const linie = tekst.split(/\r\n|\n|\r/);
  const iN = linie.findIndex(l => NAGLOWEK.test(l));
  if (iN < 0) throw new Error("Nie znalazłem wiersza nagłówka (#Data operacji albo #Data księgowania). To na pewno CSV z mBanku?");
  const sep = separator(linie[iN]);
  const wszystkie = rozbij(linie.slice(iN).join("\n"), sep);
  const k = kolumny(wszystkie[0]);
  if (k.data < 0 || k.kwota < 0) throw new Error("W nagłówku brakuje kolumny z datą albo z kwotą.");
  const out = []; let pominiete = 0; const licz = new Map();
  for (const w of wszystkie.slice(1)){
    if (!w.some(x => String(x).trim())) continue;
    if (/^\s*#/.test(w[0])) continue;              // stopka mBanku (#Saldo końcowe, #Liczba operacji)
    const data = dataISO(w[k.data]);
    const kw = kwota(w[k.kwota]);
    if (!data || !Number.isFinite(kw)){ pominiete++; continue; }
    const opis = tnij([k.opis >= 0 ? w[k.opis] : "", k.tytul >= 0 ? w[k.tytul] : ""].filter(x => tnij(x)).join(" "));
    const kontrahent = k.kontrahent >= 0 ? tnij(w[k.kontrahent]) : "";
    const konto = k.konto >= 0 ? tnij(w[k.konto]).replace(/^'+/, "") : "";
    const s = k.saldo >= 0 ? kwota(w[k.saldo]) : NaN;
    const saldo = Number.isFinite(s) ? s.toFixed(2) : "";
    const op = opis || kontrahent || "(bez opisu)";
    let klucz = `${data}|${kw.toFixed(2)}|${op}|${saldo}`;
    if (!saldo){ const n = (licz.get(klucz) || 0) + 1; licz.set(klucz, n); if (n > 1) klucz += `|${n}`; }  // bez salda: kolejny identyczny zakup tego dnia
    out.push({ data, opis: op, kontrahent, konto, kwota: Math.round(kw * 100) / 100, saldo, klucz });
  }
  for (const r of out){ r.hash = await sha256(r.klucz); delete r.klucz; }
  const daty = out.map(r => r.data).sort();
  const suma = (f) => Math.round(out.filter(f).reduce((a, r) => a + r.kwota * 100, 0)) / 100;
  return { kodowanie, separator: sep, wiersze: out, pominiete, od: daty[0] || null, do: daty[daty.length - 1] || null,
           wplywy: suma(r => r.kwota > 0), wydatki: -suma(r => r.kwota < 0), maSaldo: k.saldo >= 0, hashPliku: await sha256(bajty) };
}
