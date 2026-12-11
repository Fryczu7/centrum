// Testy logiki Centrum: node --test "test/*.test.mjs"
import test from 'node:test';
import assert from 'node:assert/strict';
import { pomiaryMarki, prawdziweOdpowiedzi, stanAgentow, kasaMiesiac, lejek, szkiceDoOceny, zl } from '../logika.js';
import { parsuj, kwota, dataISO } from '../kasa.js';

test('pomiaryMarki: najnowszy pomiar, kopie „= …” pominięte, lista z opisu', () => {
  const p = [
    { data: '2026-12-08', marka: 'zlap-termin', miara: 'zapas_filmy', wartosc: '4', opis: 'a' },
    { data: '2026-12-11', marka: 'zlap-termin', miara: 'zapas_filmy', wartosc: '8', opis: 'G30; kaczki; teść' },
    { data: '2026-12-11', marka: 'getmed', miara: 'zapas_filmy', wartosc: '7', opis: '= wyslane_kamie' },
    { data: '2026-12-11', marka: 'getmed', miara: 'wyslane_kamie', wartosc: '7', opis: 'x; y' },
  ];
  const zt = pomiaryMarki(p, 'zlap-termin');
  assert.equal(zt.get('zapas_filmy').wartosc, 8);
  assert.deepEqual(zt.get('zapas_filmy').lista, ['G30', 'kaczki', 'teść']);
  const gm = pomiaryMarki(p, 'getmed');
  assert.equal(gm.has('zapas_filmy'), false);
  assert.equal(gm.get('wyslane_kamie').wartosc, 7);
});

test('prawdziweOdpowiedzi: bez odbić, wypisań, prób i spamu; ręczna klasa wygrywa', () => {
  const o = [
    { klasa: 'odbicie', od: 'mailer-daemon@googlemail.com' }, { klasa: 'wypisanie' }, { klasa: 'zainteresowany', proba: true },
    { klasa: 'zainteresowany', spam: true }, { klasa: 'pytanie' }, { klasa: 'odbicie', klasa_recznie: 'pytanie' },
  ];
  assert.equal(prawdziweOdpowiedzi(o).length, 2);
});

test('stanAgentow: pracuje tylko włączony; ostatni ruch z agenta albo zdarzenia', () => {
  const a = [{ imie: 'A', stan: 'pracuje', wlaczony: true, zaktualizowano: '2026-12-10T10:00:00Z' }, { imie: 'B', stan: 'pracuje', wlaczony: false }, { imie: 'C', stan: 'stoi', wlaczony: false }];
  const s = stanAgentow(a, [{ agent: 'A', utworzono: '2026-12-11T08:00:00Z' }]);
  assert.deepEqual([s.pracuje, s.wylaczonych, s.ostatni], [1, 2, '2026-12-11T08:00:00Z']);
});

test('kasaMiesiac: wydatki tylko z bieżącego miesiąca, przelewy bez źródła jako jedna pozycja', () => {
  const t = [
    { data: '2026-11-30', kwota_gr: -50000, kategoria: null },
    { data: '2026-12-02', kwota_gr: -1234, kategoria: 'Jedzenie' },
    { data: '2026-12-05', kwota_gr: -766, kategoria: null },
    { data: '2026-12-06', kwota_gr: -100000, kategoria: 'Przelew własny' },
    { data: '2026-11-10', kwota_gr: 700000, kategoria: null, zrodlo: null },
    { data: '2026-12-10', kwota_gr: 300000, kategoria: null, zrodlo: null },
    { data: '2026-12-10', kwota_gr: 500000, kategoria: null, zrodlo: 'getmed' },
  ];
  const k = kasaMiesiac(t, '2026-12-11');
  assert.equal(k.wydatki, 20);
  assert.equal(k.bezKategoriiMies, 1);
  assert.deepEqual(k.bezZrodla, { n: 2, zl: 10000 });
  assert.deepEqual(k.kategorie, [['Jedzenie', 12.34], ['Bez kategorii', 7.66]]);
});

test('lejek: bez etatu, etap = co najmniej tyle', () => {
  const k = [{ lejek: 'zagranica', stan: 'do_wyslania' }, { lejek: 'zagranica', stan: 'wyslane' }, { lejek: 'zagranica', stan: 'rozmowa' }, { lejek: 'etat', stan: 'rozmowa' }, { lejek: 'zagranica', stan: 'nie_pisac' }];
  assert.deepEqual(lejek(k).zagranica, [3, 2, 1, 1, 0]);
  assert.deepEqual(lejek(k).strony, [0, 0, 0, 0, 0]);
});

test('szkiceDoOceny: ostatnia wiadomość wysłana bez oceny, kontakt do wysłania', () => {
  const k = [{ id: 1, stan: 'do_wyslania', lejek: 'zagranica' }, { id: 2, stan: 'do_wyslania', lejek: 'zagranica' }, { id: 3, stan: 'wyslane', lejek: 'zagranica' }];
  const w = [
    { kontakt_id: 1, kierunek: 'wyslana', utworzono: '2026-12-01', ocena_michala: null },
    { kontakt_id: 2, kierunek: 'wyslana', utworzono: '2026-12-01', ocena_michala: 'dobra' },
    { kontakt_id: 3, kierunek: 'wyslana', utworzono: '2026-12-01', ocena_michala: null },
  ];
  assert.deepEqual(szkiceDoOceny(k, w).map(x => x.k.id), [1]);
});

test('zl: kwota po polsku', () => { assert.equal(zl(12345.6), '12 346 zł'); });

test('parser mBanku: nagłówek, kwoty z przecinkiem, stopka pominięta, hash stały', async () => {
  const csv = 'mBank\n#Data operacji;#Opis operacji;#Rachunek;#Kategoria;#Kwota;\n2026-12-02;"BIEDRONKA 123";"x";"";-12,34 PLN;\n2026-12-03;"PRZELEW";"x";"";1 500,00 PLN;\n#Saldo końcowe;;;;0;\n';
  const a = await parsuj(new TextEncoder().encode(csv)), b = await parsuj(new TextEncoder().encode(csv));
  assert.equal(a.wiersze.length, 2);
  assert.deepEqual(a.wiersze.map(r => r.kwota), [-12.34, 1500]);
  assert.equal(a.wiersze[0].hash, b.wiersze[0].hash);
  assert.deepEqual([a.od, a.do, a.wydatki, a.wplywy], ['2026-12-02', '2026-12-03', 12.34, 1500]);
  assert.equal(kwota('−1.234,50 zł'), -1234.5);
  assert.equal(dataISO('03.12.2026'), '2026-12-03');
});
