import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stalaPora, siedemDni, dniRobocze, stanFirmy, paletaLubDomyslna } from '../logika.js';

test('stała pora snu: północ liczona razem z 23:xx, odstające poza ±30 min', () => {
  const s = stalaPora([{ date: 'a', bed: '23:40' }, { date: 'b', bed: '0:05' }, { date: 'c', bed: '23:55' }, { date: 'd', bed: '2:30' }, { date: 'e', bed: null }]);
  assert.deepEqual([...s].sort(), ['a', 'b', 'c']);
  assert.equal(stalaPora([{ date: 'a', bed: '23:00' }]).size, 0); // za mało wpisów
});

test('siedem dni: dziś niezrobione = null, wcześniej false; kalorie z posiłków albo kcal_ok', () => {
  const today = '2026-12-09';
  const w = siedemDni({
    today, kcalCel: 2000,
    days: [
      { date: '2026-12-09', rehab: true, morning: { leki: true } },
      { date: '2026-12-08', kcal_ok: true, training: 'brak' },
      { date: '2026-12-07', kcal_ok: false },
    ],
    meals: [{ date: '2026-12-07', kcal: 2500 }, { date: '2026-12-06', kcal: 1200 }, { date: '2026-12-06', kcal: 900 }],
    workouts: [{ date: '2026-12-05', status: 'zrobiony' }, { date: '2026-12-04', status: 'odwolany' }],
  });
  assert.equal(w.daty[0], '2026-12-03');
  assert.equal(w.daty[6], today);
  assert.deepEqual(w.rehab, [false, false, false, false, false, false, true]);
  assert.deepEqual(w.leki.slice(5), [false, true]);
  assert.deepEqual(w.kalorie, [false, false, false, true, false, true, null]); // 6.12 suma 2100, 7.12 „nie” wygrywa
  assert.deepEqual(w.trening, [false, false, true, false, false, false, null]);
  assert.deepEqual(w.sen, [false, false, false, false, false, false, null]);
});

test('dni robocze grudnia 2026', () => {
  assert.deepEqual(dniRobocze('2026-12-09'), { ktory: 7, wszystkie: 23 });
});

test('karta firmy: miesiąc, ostatni pomiar, do zrobienia nie schodzi poniżej zera', () => {
  const filmy = [{ konto: 'zt', opublikowano: '2026-12-02' }, { konto: 'zt', opublikowano: '2026-11-30' }, { konto: 'gm', opublikowano: '2026-12-03' }];
  const pom = [{ marka: 'zt', miara: 'zapas_filmy', wartosc: 4, data: '2026-12-08' }, { marka: 'zt', miara: 'zapas_filmy', wartosc: 9, data: '2026-12-01' }];
  const s = stanFirmy({ konto: 'zt', cel_miesiac: 22 }, filmy, pom, '2026-12-09');
  assert.deepEqual([s.opublikowane, s.zapas, s.doZrobienia, s.ostatniFilm, s.wProdukcji], [1, 4, 17, '2026-12-02', null]);
  assert.equal(stanFirmy({ konto: 'zt', cel_miesiac: 2 }, filmy, pom, '2026-12-09').doZrobienia, 0);
  assert.equal(stanFirmy({ konto: 'zt' }, filmy, pom, '2026-12-09').doZrobienia, null);
});

test('paleta: nieznana wraca do Pawia', () => {
  assert.equal(paletaLubDomyslna('figa'), 'figa');
  assert.equal(paletaLubDomyslna('xx'), 'paw');
});
