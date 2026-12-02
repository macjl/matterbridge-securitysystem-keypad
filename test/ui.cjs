const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');
const root = join(__dirname, '../apps/frontend/build');
const dom = new JSDOM(readFileSync(join(root, 'index.html'), 'utf8'), { runScripts: 'outside-only', url: 'http://localhost/plugins/matterbridge-macjl-securitysystem-keypad/' });
const w = dom.window, d = w.document, requests = [], errors = [];
let fields = { prefix: '', entered: 0, busy: false, lockedUntil: 0, failures: 0, lastResult: null };
const state = { settings: { usbEnabled: false, beepEnabled: false, devicePath: '/dev/input/alarm-keypad', exclusive: true, inputSeconds: 15, maxAttempts: 5, lockSeconds: 30 },
  credentials: [], routes: [], history: [], input: fields, usb: { enabled: false, connected: false }, controller: { label: 'Matterbridge Keypad' },
  keyBeep: { supported: false, error: null },
  peers: [{ id: 'bridge', label: 'Pont', originalLabel: 'Pont', serialNumber: 'BRIDGE-1', connected: true, endpoints: [
    { number: 21, label: 'Away', originalLabel: 'Away', bridged: true, connected: true,
      commands: [{ id: 'on', label: 'Allumer' }, { id: 'brightness', label: 'Luminosité', min: 0, max: 100 }] },
    { number: 15, label: 'Audio', originalLabel: 'Audio', serialNumber: 'AUDIO-1', bridged: true, connected: true,
      commands: [{ id: 'profile', label: 'Profil', choices: [{ value: 'prealarm', label: 'Préalarme' }] }] },
    { number: 33, label: 'Capteur', originalLabel: 'Capteur', bridged: true, connected: false, commands: [] },
  ] }] };
const detectedPath = '/dev/input/by-id/example-event-kbd';
let detectedKeypads = [{ path: detectedPath, name: 'Example USB keypad' }];
Object.defineProperty(w.navigator, 'languages', { value: ['fr-FR'] });
w.setInterval = (callback) => { w.poll = callback; }; w.confirm = () => true;
w.fetch = async (url, options) => {
  const body = JSON.parse(options.body); requests.push({ url, body }); await new Promise((resolve) => setTimeout(resolve, 1));
  if (url.endsWith('/credential')) {
    const c = { id: body.id || 'new-credential', name: body.name, enabled: body.enabled };
    state.credentials = body.id ? state.credentials.map((old) => old.id === body.id ? c : old) : [...state.credentials, c];
  }
  if (url.endsWith('/route')) { const { session, ...route } = body; state.routes.push({ ...route, id: 'new-route' }); }
  if (url.endsWith('/rename-device')) {
    const peer = state.peers.find((entry) => entry.id === body.peer);
    const device = body.endpoint ? peer.endpoints.find((part) => part.number === body.endpoint) : peer;
    device.customName = body.name;
    device.label = body.name || device.originalLabel;
  }
  if (url.endsWith('/clear')) { fields.prefix = ''; fields.entered = 0; }
  if (url.endsWith('/key')) {
    if (/^[+*/.\-]$/.test(body.symbol)) fields.prefix += body.symbol;
    else if (/^[0-9]$/.test(body.symbol)) fields.entered++;
    else if (body.symbol === 'Enter') { fields.entered = 0; fields.lastResult = { message: 'Commande exécutée.' }; }
    fields.route = state.routes.find((r) => r.prefix === fields.prefix)?.name;
  }
  if (url.endsWith('/settings')) state.settings = body.settings;
  const data = body.scanUsb ? { ...state, usbDiscovery: { devices: detectedKeypads, error: null } } : state;
  return { ok: true, json: async () => w.JSON.parse(JSON.stringify(data)) };
};
w.addEventListener('error', (e) => errors.push(e.error));
w.eval(readFileSync(join(root, 'locale.js'), 'utf8'));
w.eval(readFileSync(join(root, 'ui.js'), 'utf8'));
w.eval(readFileSync(join(root, 'app.js'), 'utf8'));
const tick = (ms = 15) => new Promise((resolve) => setTimeout(resolve, ms));
module.exports = (async () => {
  for (let attempt = 0; attempt < 100 && d.getElementById('controls').hidden; attempt++) await tick(10);
  assert.equal(d.getElementById('key'), null); assert.equal(d.getElementById('access'), null);
  assert.ok(requests.every((r) => !Object.hasOwn(r.body, 'key')));
  assert.equal(d.getElementById('controls').hidden, false);
  assert.equal(d.documentElement.lang, 'fr');
  assert.equal(d.getElementById('tab-routes').textContent, 'Séquences');
  for (const id of ['credentials', 'routes', 'peers', 'history']) {
    const table = d.getElementById(id).closest('table');
    assert.ok(table, id);
    const width = Array.from(table.tBodies[0].rows[0].cells).reduce((sum, cell) => sum + cell.colSpan, 0);
    assert.equal(width, table.tHead.rows[0].cells.length, id);
  }
  const cf = d.getElementById('credential-form');
  cf.elements.name.value = 'Famille'; cf.elements.pin.value = '001234'; cf.requestSubmit(); await tick();
  assert.equal(requests.at(-1).body.pin, '001234'); assert.equal(cf.elements.pin.value, '');
  d.querySelector('#credentials button').click();
  assert.equal(cf.elements.pin.required, false); assert.equal(cf.elements.pin.value, '');
  cf.elements.name.value = 'Famille renommée'; cf.requestSubmit(); await tick();
  assert.equal(requests.at(-1).body.id, 'new-credential'); assert.equal(requests.at(-1).body.pin, '');
  const rf = d.getElementById('route-form'); rf.elements.name.value = 'Armer Away'; rf.elements.prefix.value = '+';
  const target = d.querySelector('.operation select'); target.value = 'bridge:21'; target.dispatchEvent(new w.Event('change'));
  rf.requestSubmit(); await tick();
  assert.equal(requests.at(-1).body.credentialIds, null);
  assert.equal(requests.at(-1).body.operations[0].command, 'on');
  d.querySelector('#shortcuts button').click();
  for (const symbol of '001234') d.querySelector(`[data-key="${symbol}"]`).click();
  d.getElementById('enter').click(); await tick(100);
  const keys = requests.filter((r) => r.url.endsWith('/key')).map((r) => r.body.symbol);
  assert.deepEqual(keys, ['+', '0', '0', '1', '2', '3', '4', 'Enter']);
  assert.match(d.getElementById('input-state').textContent, /exécutée/);
  const selected = d.querySelector('.operation select'); selected.value = 'bridge:15'; selected.dispatchEvent(new w.Event('change'));
  rf.elements.name.value = 'Préalarme'; rf.elements.prefix.value = '*';
  d.getElementById('all-codes').checked = false; d.getElementById('all-codes').dispatchEvent(new w.Event('change'));
  d.querySelector('#route-codes input').checked = true;
  rf.requestSubmit(); await tick();
  assert.equal(requests.at(-1).body.operations[0].value, 'prealarm');
  assert.deepEqual(requests.at(-1).body.credentialIds, ['new-credential']);
  assert.equal(d.querySelector('#routes tr').cells[1].textContent, '+');
  assert.equal(d.querySelector('#routes tr').cells[2].textContent, 'Tous les codes actifs');
  assert.equal(d.querySelector('#routes tr:last-child').cells[2].textContent, 'Famille renommée');
  assert.match(d.querySelector('#peers tr').textContent, /BRIDGE-1/);
  assert.match(d.querySelector('#peers tr.bridged-accessory:nth-child(3)').textContent, /AUDIO-1/);
  assert.match(d.querySelector('#peers tr:last-child').textContent, /Hors ligne/);
  assert.equal(d.querySelector('#peers tr.bridged-accessory [aria-label^="Retirer"]'), null);
  d.getElementById('tab-devices').click();
  d.querySelector('#peers [aria-label="Renommer Away"]').click();
  const rename = d.getElementById('rename-device');
  assert.equal(rename.hidden, false);
  assert.equal(rename.elements.name.placeholder, 'Away');
  rename.elements.name.value = 'Mode extérieur';
  rename.requestSubmit(); await tick();
  assert.deepEqual(requests.at(-1), { url: './api/rename-device', body: {
    session: requests[0].body.session, peer: 'bridge', endpoint: 21, name: 'Mode extérieur',
  } });
  assert.equal(rename.hidden, true);
  assert.match(d.querySelector('#routes ol li').textContent, /Mode extérieur/);
  assert.match(d.querySelector('option[value="bridge:21"]').textContent, /Mode extérieur/);
  assert.equal(d.querySelector('option[value="bridge:33"]'), null);
  d.querySelector('#peers [aria-label="Renommer Pont"]').click();
  rename.elements.name.value = 'Pont de test';
  rename.requestSubmit(); await tick();
  assert.equal(Object.hasOwn(requests.at(-1).body, 'endpoint'), false);
  assert.match(d.querySelector('#peers tr').cells[0].textContent, /Pont de test/);
  assert.match(d.querySelector('#routes ol li').textContent, /Mode extérieur · Pont de test/);
  rf.elements.name.value = 'Brouillon'; await w.poll(); assert.equal(rf.elements.name.value, 'Brouillon');
  const beforeNavigation = requests.length;
  d.getElementById('tab-settings').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  d.getElementById('tab-settings').click();
  d.dispatchEvent(new w.KeyboardEvent('keydown', { key: '1', bubbles: true }));
  await tick(); assert.equal(requests.length, beforeNavigation);
  const physical = d.getElementById('usb-keypad');
  const manual = d.getElementById('manual-device-path');
  const settings = d.getElementById('settings-form');
  assert.equal(settings.elements.beepEnabled.disabled, true);
  assert.match(d.getElementById('key-beep-status').textContent, /ALSA/);
  state.keyBeep.supported = true;
  await w.poll();
  assert.equal(settings.elements.beepEnabled.disabled, false);
  assert.equal(settings.elements.beepEnabled.checked, false);
  settings.elements.beepEnabled.checked = true;
  assert.equal(requests[0].body.scanUsb, true);
  assert.equal(manual.hidden, false);
  assert.equal(settings.elements.devicePath.value, '/dev/input/alarm-keypad');
  assert.match(physical.options[0].textContent, /Example USB keypad/);
  physical.value = detectedPath;
  physical.dispatchEvent(new w.Event('change'));
  assert.equal(manual.hidden, true);
  assert.equal(settings.elements.devicePath.disabled, true);
  settings.requestSubmit(); await tick();
  assert.equal(requests.at(-1).body.settings.devicePath, detectedPath);
  assert.equal(requests.at(-1).body.settings.beepEnabled, true);
  detectedKeypads = [];
  d.getElementById('scan-keypads').click(); await tick();
  assert.equal(requests.at(-1).body.scanUsb, true);
  assert.equal(manual.hidden, false);
  assert.equal(settings.elements.devicePath.value, detectedPath);
  settings.elements.devicePath.value = '/dev/input/mon-clavier';
  settings.requestSubmit(); await tick();
  assert.equal(requests.at(-1).body.settings.devicePath, '/dev/input/mon-clavier');
  assert.deepEqual(errors, []); assert.equal(w.localStorage.length, 0);
  assert.equal(new Set(requests.map((r) => r.body.session)).size, 1);
  console.log('Interface : codes, édition sans PIN, séquences, profils audio, saisie rapide ordonnée et brouillons validés.');
  w.close();
})().catch((error) => { w.close(); throw error; });
