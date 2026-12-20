'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

const {
  DEFAULT_LOCALE,
  KEYS,
  createTranslator,
  getDirection,
  getLocaleList,
  getMessages,
  resolveLanguage,
  translate,
} = require('../src/i18n');
const localeModules = [
  require('../src/locales/europe-a'),
  require('../src/locales/europe-b'),
  require('../src/locales/world-a'),
  require('../src/locales/world-b'),
];

test('ogni locale contiene una traduzione non vuota per ogni chiave', () => {
  const allLocales = Object.assign({}, ...localeModules);
  assert.ok(getLocaleList().length >= 30);

  for (const [locale, values] of Object.entries(allLocales)) {
    assert.equal(
      values.length,
      KEYS.length,
      `Numero di stringhe errato per ${locale}: ${values.length}`,
    );
    values.forEach((value, index) => {
      assert.equal(typeof value, 'string', `${locale}/${KEYS[index]} non è una stringa`);
      assert.ok(value.trim().length > 0, `${locale}/${KEYS[index]} è vuota`);
    });
  }
});

test('i segnaposto delle traduzioni corrispondono a quelli inglesi', () => {
  const allLocales = Object.assign({}, ...localeModules);
  const placeholders = (text) => (text.match(/\{\w+\}/g) || []).sort().join(',');
  const english = allLocales.en;

  for (const [locale, values] of Object.entries(allLocales)) {
    values.forEach((value, index) => {
      assert.equal(
        placeholders(value),
        placeholders(english[index]),
        `Segnaposto diversi per ${locale}/${KEYS[index]}`,
      );
    });
  }
});

test('resolveLanguage usa la lingua di sistema con fallback inglese', () => {
  assert.equal(DEFAULT_LOCALE, 'en');
  assert.equal(resolveLanguage(''), 'en');
  assert.equal(resolveLanguage(undefined), 'en');
  assert.equal(resolveLanguage('en-US'), 'en');
  assert.equal(resolveLanguage('it_IT.UTF-8'), 'it');
  assert.equal(resolveLanguage('fr-CA'), 'fr');
  assert.equal(resolveLanguage('pt-BR'), 'pt-BR');
  assert.equal(resolveLanguage('pt-PT'), 'pt');
  assert.equal(resolveLanguage('zh-Hans-CN'), 'zh-CN');
  assert.equal(resolveLanguage('zh-TW'), 'zh-TW');
  assert.equal(resolveLanguage('zh-HK'), 'zh-TW');
  assert.equal(resolveLanguage('no-NO'), 'nb');
  assert.equal(resolveLanguage('iw-IL'), 'he');
  assert.equal(resolveLanguage('in-ID'), 'id');
  assert.equal(resolveLanguage('xx-YY'), 'en');
});

test('getDirection restituisce rtl per le lingue bidirezionali', () => {
  assert.equal(getDirection('en'), 'ltr');
  assert.equal(getDirection('it-IT'), 'ltr');
  assert.equal(getDirection('ar-SA'), 'rtl');
  assert.equal(getDirection('he-IL'), 'rtl');
  assert.equal(getDirection('fa-IR'), 'rtl');
  assert.equal(getDirection('unknown'), 'ltr');
});

test('translate interpola i parametri e il fallback inglese funziona', () => {
  const it = createTranslator('it');
  assert.equal(it.locale, 'it');
  assert.equal(it('toast.saveSuccess', { path: '/tmp/api.yaml' }), 'Specifica salvata in /tmp/api.yaml');
  assert.equal(
    translate('en', 'toast.saveSuccess', { path: '/tmp/api.json' }),
    'Specification saved to /tmp/api.json',
  );
  assert.equal(translate('it', 'chiave.inesistente'), 'chiave.inesistente');
  assert.equal(translate('en', 'app.subtitle', { unused: 'x' }), 'OpenAPI & Swagger, locally');
  assert.equal(getMessages('it')['toolbar.save'], 'Salva');
  assert.equal(getMessages('de')['toolbar.save'], 'Speichern');
});
