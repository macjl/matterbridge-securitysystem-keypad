const { t, serverText, profileName, language } = window.PluginUI;
const $ = (id) => document.getElementById(id);
const credentialForm = $('credential-form'), routeForm = $('route-form'), settingsForm = $('settings-form');
const renameForm = $('rename-device');
const usbKeypad = $('usb-keypad'), manualPath = settingsForm.elements.devicePath;
const bytes = new Uint8Array(16); crypto.getRandomValues(bytes);
const session = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
let current, opened = false, pending = 0, chain = Promise.resolve(), credentialId, routeId;
let tableSnapshot;
let usbDiscovery = { devices: [], error: null };

async function api(action, fields = {}) {
  const response = await fetch(`./api/${action}`, {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
    body: JSON.stringify({ session, ...fields }),
  });
  $('auth-message').hidden = response.status !== 401;
  if (response.status === 401) throw new Error(t("Sign-in to Matterbridge is required."));
  const data = await response.json();
  if (!response.ok || data.error) throw new Error(serverText(data.error) || t("The plugin is unavailable."));
  return data;
}
function enqueue(work) {
  pending++;
  const next = chain.then(async () => {
    try { await work(); }
    catch (error) { $('message').textContent = error.message; }
    finally { pending--; }
  });
  chain = next.catch(() => {});
  return next;
}
function request(action, fields = {}, after) {
  return enqueue(async () => {
    const data = await api(action, fields); render(data, action === 'settings' || !opened);
    opened = true;
    $('message').textContent = action === 'rename-device' ? t("Name saved.") : '';
    after?.(data);
  });
}
function button(label, callback, disabled = false) {
  const node = document.createElement('button'); node.type = 'button'; node.textContent = label; node.disabled = disabled;
  node.addEventListener('click', callback); return node;
}
function tableRow(label, ...values) {
  const row = document.createElement('tr');
  const heading = document.createElement('th');
  heading.scope = 'row';
  heading.textContent = label;
  row.append(heading);
  for (const value of values) row.insertCell().append(value);
  return row;
}

function commandCell(name, ...buttons) {
  const cell = document.createElement('td');
  const controls = document.createElement('div');
  controls.className = 'table-commands';
  for (const control of buttons) control.setAttribute('aria-label', `${control.textContent} ${name}`);
  controls.append(...buttons);
  cell.append(controls);
  return cell;
}

function renderTable(id, rows, empty) {
  const body = $(id);
  body.replaceChildren(...rows);
  if (rows.length) return;
  const cell = body.insertRow().insertCell();
  cell.colSpan = body.closest('table').tHead.rows[0].cells.length;
  cell.className = 'table-empty';
  cell.textContent = empty;
}

function identifiers(serial, id) {
  const list = document.createElement('dl');
  for (const [label, value] of [[t("Serial number"), serial || '—'], [t("Matter ID"), id]]) {
    const term = document.createElement('dt');
    term.textContent = label;
    const description = document.createElement('dd');
    description.textContent = value;
    list.append(term, description);
  }
  return list;
}

function deviceRow(peer, endpoint) {
  const device = endpoint ?? peer;
  const label = endpoint ? (endpoint.customName || endpoint.originalLabel || endpoint.label) : peer.label;
  const id = endpoint ? `${peer.id}/${endpoint.number}` : peer.id;
  const count = endpoint ? endpoint.commands.length : peer.endpoints.reduce((sum, part) => sum + part.commands.length, 0);
  const row = tableRow(label, identifiers(device.serialNumber, id), device.connected ? t("Connected") : t("Offline"), String(count));
  if (endpoint) row.classList.add('bridged-accessory');
  if (device.customName && device.originalLabel && device.originalLabel !== device.customName) {
    const original = document.createElement('small');
    original.className = 'device-original-name';
    original.textContent = device.originalLabel;
    row.firstElementChild.append(original);
  }
  const commands = [button(t("Rename"), () => {
    renameForm.dataset.peer = peer.id;
    renameForm.dataset.endpoint = endpoint ? String(endpoint.number) : '';
    renameForm.elements.name.value = device.customName || '';
    renameForm.elements.name.placeholder = device.originalLabel || label;
    renameForm.hidden = false;
    renameForm.elements.name.focus();
  })];
  if (!endpoint) commands.push(button(t("Remove"), () => {
    if (confirm(t("Remove “{0}” from this controller?", peer.label))) request('remove-device', { peer: peer.id }, () => {
      if (renameForm.dataset.peer === peer.id) renameForm.hidden = true;
    });
  }));
  row.append(commandCell(label, ...commands));
  return row;
}

function operationSummary(operation, target) {
  const capability = target?.commands.find(({ id }) => id === operation.command);
  const command = capability ? serverText(capability.label) : operation.command;
  const choice = capability?.choices?.find(({ value }) => value === operation.value);
  const value = operation.command === 'profile'
    ? profileName(operation.value, choice?.label ?? operation.valueLabel ?? operation.value)
    : operation.value;
  return [target?.label || operation.label || operation.peer, command, value].filter((part) => part !== undefined).join(' · ');
}

function renderLists({ credentials, routes, peers }) {
  const snapshot = JSON.stringify([credentials, routes, peers]);
  if (snapshot === tableSnapshot) return;
  tableSnapshot = snapshot;
  renderTable('credentials', credentials.map((credential) => {
    const row = tableRow(credential.name, credential.enabled ? t("enabled") : t("disabled"));
    row.append(commandCell(credential.name, button(t("Edit"), () => editCredential(credential)), button(t("Delete"), () => {
      if (confirm(t("Delete PIN “{0}”?", credential.name))) request('remove-credential', { id: credential.id }, () => {
        if (credentialId === credential.id) editCredential();
        renderCodeChoices();
      });
    })));
    return row;
  }), t("No authorized PINs. Create a PIN before using a sequence."));

  const targets = new Map(endpoints().map((part) => [`${part.peer}:${part.number}`, part]));
  const pins = new Map(credentials.map(({ id, name }) => [id, name]));
  renderTable('routes', routes.map((route) => {
    const authorized = route.credentialIds === null ? t("All enabled PINs") : (route.credentialIds ?? []).map((id) => pins.get(id)).filter(Boolean).join(', ') || '—';
    const commands = document.createElement('ol');
    for (const operation of route.operations) {
      const entry = document.createElement('li');
      entry.textContent = operationSummary(operation, targets.get(`${operation.peer}:${operation.endpoint}`));
      commands.append(entry);
    }
    const row = tableRow(route.name, route.prefix, authorized, commands, route.enabled ? t("enabled") : t("disabled"));
    row.append(commandCell(route.name, button(t("Edit"), () => editRoute(route)), button(t("Delete"), () => {
      if (confirm(t("Delete sequence “{0}”?", route.name))) request('remove-route', { id: route.id }, () => {
        if (routeId === route.id) editRoute();
      });
    })));
    return row;
  }), t("No sequences yet. Link a prefix to Matter commands."));

  renderTable('peers', peers.flatMap((peer) => [
    deviceRow(peer), ...peer.endpoints.filter((endpoint) => endpoint.bridged).map((endpoint) => deviceRow(peer, endpoint)),
  ]), t("No devices paired with this keypad."));
  for (const option of document.querySelectorAll('.operation-target option')) {
    const title = targets.get(option.value)?.title;
    if (title && option.text !== title) option.text = title;
  }
}
function render(data, configuration = false) {
  current = data; $('controls').hidden = false; $('connection').textContent = t("Connected");
  $('selection').textContent = data.input.route || (data.input.prefix ? t("No enabled sequence for prefix {0}", data.input.prefix) : t("Select a sequence."));
  $('digits').textContent = data.input.entered ? '•'.repeat(data.input.entered) : '—';
  const lock = Math.max(0, Math.ceil((data.input.lockedUntil - Date.now()) / 1000));
  $('input-state').textContent = lock ? t("Keypad locked for {0} s", lock) : data.input.busy ? t("Running command…") : serverText(data.input.lastResult?.message) || '';
  $('shortcuts').replaceChildren(...data.routes.filter((r) => r.enabled).map((r) => button(`${r.prefix} · ${r.name}`, () => enqueue(async () => {
    let result = await api('clear');
    for (const symbol of r.prefix) result = await api('key', { symbol });
    render(result); $('message').textContent = '';
  }), !!lock || data.input.busy)));
  for (const key of document.querySelectorAll('[data-key]')) key.disabled = !!lock || data.input.busy;
  $('usb-state').textContent = !data.usb.enabled ? t("USB keypad disabled.") : data.usb.connected ? t("USB connected · {0}", data.usb.name) : t("Waiting for USB · {0}", serverText(data.usb.error) || t("looking for the device"));
  $('controller-state').textContent = t("Connected Matter devices: {0}. Controller: {1}.", data.peers.filter((p) => p.connected).length, data.controller.label);
  renderTable('history', data.history.map((event) =>
    tableRow(new Date(event.at).toLocaleString(language), serverText(event.source), serverText(event.message))), t("No commands recorded."));
  renderLists(data);
  const beep = data.keyBeep;
  settingsForm.elements.beepEnabled.disabled = !beep?.supported;
  const beepStatus = beep?.supported
    ? beep.error ? t("Key press audio unavailable: {0}", beep.error) : ''
    : t("Key press audio requires the bundled Linux ALSA output.");
  if ($('key-beep-status').textContent !== beepStatus) $('key-beep-status').textContent = beepStatus;
  if (configuration) {
    for (const [name, value] of Object.entries(data.settings)) {
      const field = settingsForm.elements.namedItem(name); if (!field) continue;
      if (field.type === 'checkbox') field.checked = value; else field.value = value;
    }
    renderCodeChoices();
  }
  if (data.usbDiscovery) usbDiscovery = data.usbDiscovery;
  if (configuration || data.usbDiscovery) renderUsbKeypads(configuration ? data.settings.devicePath : usbKeypad.value);
}

function updateManualPath() {
  const manual = usbKeypad.value === '';
  $('manual-device-path').hidden = !manual;
  manualPath.disabled = !manual;
}

function renderUsbKeypads(preferredPath) {
  const { devices, error } = usbDiscovery;
  usbKeypad.replaceChildren(...devices.map(({ path, name }) => new Option(`${name} · ${path}`, path)),
    new Option(t("Enter a path manually"), ''));
  usbKeypad.value = devices.some(({ path }) => path === preferredPath) ? preferredPath : '';
  if (preferredPath && !usbKeypad.value) manualPath.value = preferredPath;
  $('usb-discovery').textContent = serverText(error) || (devices.length ? '' : t("No keypad detected in the container."));
  updateManualPath();
}
function editCredential(credential) {
  if (credential) credentialForm.closest('details').open = true;
  credentialId = credential?.id; credentialForm.reset();
  $('credential-title').textContent = credential ? t("Edit {0}", credential.name) : t("New PIN");
  credentialForm.elements.pin.required = !credential;
  credentialForm.elements.pin.placeholder = credential ? t("Leave blank to keep the PIN") : t("4 to 12 digits");
  if (credential) { credentialForm.elements.name.value = credential.name; credentialForm.elements.enabled.checked = credential.enabled; }
}
function renderCodeChoices(selected) {
  const previous = selected ?? Array.from($('route-codes').querySelectorAll('input:checked'), (i) => i.value);
  $('route-codes').replaceChildren(...(current?.credentials ?? []).map((c) => {
    const label = document.createElement('label'); label.className = 'check';
    const input = document.createElement('input'); input.type = 'checkbox'; input.value = c.id; input.checked = previous.includes(c.id);
    label.append(input, document.createTextNode(c.name + (c.enabled ? '' : t(" (disabled)")))); return label;
  }));
  $('route-codes').hidden = $('all-codes').checked;
}
function endpoints() {
  return (current?.peers ?? []).flatMap((peer) => peer.endpoints.map((part) => {
    const label = part.label === peer.label ? part.label : `${part.label} · ${peer.label}`;
    return { ...part, label, peer: peer.id, title: `${label} · #${part.number}` };
  }));
}
function operationRow(saved) {
  const item = document.createElement('div'); item.className = 'operation';
  const target = document.createElement('select'); target.setAttribute('aria-label', t("Accessory"));
  target.className = 'operation-target';
  const command = document.createElement('select'); command.setAttribute('aria-label', t("Command"));
  let value = document.createElement('input');
  const targets = endpoints().filter((part) => part.commands.length);
  target.append(new Option(t("Select an accessory"), ''));
  for (const part of targets) target.append(new Option(part.title, `${part.peer}:${part.number}`));
  let fallback;
  if (saved && !targets.some((p) => p.peer === saved.peer && p.number === saved.endpoint)) {
    fallback = { peer: saved.peer, number: saved.endpoint, commands: [{ id: saved.command, label: saved.command, ...(saved.command === 'profile' ? { choices: [{ value: saved.value, label: saved.valueLabel || saved.value }] } : {}) }] };
    target.append(new Option((saved.label || saved.peer) + t(" (unavailable)"), `${saved.peer}:${saved.endpoint}`));
  }
  const part = () => targets.find((p) => `${p.peer}:${p.number}` === target.value) || (target.value ? fallback : undefined);
  function drawValue(initial) {
    const capability = part()?.commands.find((c) => c.id === command.value);
    let replacement;
    if (capability?.choices) {
      replacement = document.createElement('select');
      for (const choice of capability.choices) replacement.append(new Option(profileName(choice.value, choice.label), choice.value));
      if (initial !== undefined && !capability.choices.some((c) => c.value === initial)) replacement.append(new Option((saved?.valueLabel || initial) + t(" (unavailable)"), initial));
      replacement.required = true;
    } else {
      replacement = document.createElement('input');
      if (command.value === 'color') replacement.type = 'color';
      else if (['brightness', 'volume', 'temperature'].includes(command.value)) {
        replacement.type = 'number'; replacement.min = capability?.min ?? (command.value === 'temperature' ? 1000 : 0);
        replacement.max = capability?.max ?? (command.value === 'temperature' ? 20000 : 100); replacement.required = true;
      } else { replacement.type = 'text'; replacement.disabled = true; replacement.placeholder = t("No value"); }
    }
    replacement.setAttribute('aria-label', t("Value"));
    if (initial !== undefined) replacement.value = initial;
    else if (replacement.type === 'color') replacement.value = '#ffffff';
    else if (replacement.type === 'number') replacement.value = command.value === 'temperature' ? '3000' : '100';
    value.replaceWith(replacement); value = replacement;
  }
  function drawCommands(initial) {
    command.replaceChildren(...(part()?.commands ?? []).map((c) => new Option(serverText(c.label), c.id)));
    if (initial && !Array.from(command.options).some((o) => o.value === initial)) command.append(new Option(initial + t(" (unavailable)"), initial));
    if (initial) command.value = initial;
    drawValue(initial === saved?.command ? saved?.value : undefined);
  }
  target.required = command.required = true;
  item.append(target, command, value, button(t("Remove"), () => item.remove()));
  target.addEventListener('change', () => drawCommands()); command.addEventListener('change', () => drawValue());
  if (saved) target.value = `${saved.peer}:${saved.endpoint}`;
  drawCommands(saved?.command);
  item.operation = () => {
    const selected = part(); if (!selected || !command.value) throw new Error(t("Choose an accessory and a command."));
    return { peer: selected.peer, endpoint: selected.number, command: command.value,
      ...(['brightness', 'volume', 'temperature'].includes(command.value) ? { value: Number(value.value) }
        : ['color', 'profile'].includes(command.value) ? { value: value.value } : {}) };
  };
  return item;
}
function editRoute(route) {
  if (route) routeForm.closest('details').open = true;
  routeId = route?.id; routeForm.reset(); $('route-title').textContent = route ? t("Edit {0}", route.name) : t("New sequence");
  if (route) {
    routeForm.elements.name.value = route.name; routeForm.elements.prefix.value = route.prefix; routeForm.elements.enabled.checked = route.enabled;
    $('all-codes').checked = route.credentialIds === null;
  }
  renderCodeChoices(route?.credentialIds ?? []);
  $('operations').replaceChildren(...(route?.operations ?? [undefined]).map(operationRow));
}
function load() { return request('status', { refresh: true, scanUsb: true }, () => { if (!$('operations').children.length) editRoute(); }); }
$('reload').addEventListener('click', load);
for (const key of document.querySelectorAll('[data-key]')) key.addEventListener('click', () => request('key', { symbol: key.dataset.key }));
$('refresh').addEventListener('click', () => request('status', { refresh: true }));
$('scan-keypads').addEventListener('click', () => request('status', { scanUsb: true }));
usbKeypad.addEventListener('change', updateManualPath);
$('all-codes').addEventListener('change', () => { $('route-codes').hidden = $('all-codes').checked; });
$('add-operation').addEventListener('click', () => $('operations').append(operationRow()));
$('cancel-route').addEventListener('click', () => editRoute()); $('cancel-credential').addEventListener('click', () => editCredential());
credentialForm.addEventListener('submit', (event) => {
  event.preventDefault(); const f = credentialForm.elements;
  request('credential', { ...(credentialId ? { id: credentialId } : {}), name: f.name.value, pin: f.pin.value, enabled: f.enabled.checked }, () => { editCredential(); renderCodeChoices(); });
  f.pin.value = '';
});
routeForm.addEventListener('submit', (event) => {
  event.preventDefault();
  try {
    const f = routeForm.elements;
    const operations = Array.from($('operations').children, (item) => item.operation());
    request('route', { ...(routeId ? { id: routeId } : {}), name: f.name.value, prefix: f.prefix.value, enabled: f.enabled.checked,
      credentialIds: $('all-codes').checked ? null : Array.from($('route-codes').querySelectorAll('input:checked'), (i) => i.value), operations }, () => editRoute());
  } catch (error) { $('message').textContent = error.message; }
});
settingsForm.addEventListener('submit', (event) => {
  event.preventDefault(); const f = settingsForm.elements;
  request('settings', { settings: { usbEnabled: f.usbEnabled.checked, devicePath: usbKeypad.value || manualPath.value.trim(), exclusive: f.exclusive.checked,
    ...(!f.beepEnabled.disabled ? { beepEnabled: f.beepEnabled.checked } : {}),
    inputSeconds: Number(f.inputSeconds.value), maxAttempts: Number(f.maxAttempts.value), lockSeconds: Number(f.lockSeconds.value) } });
});
$('pair-form').addEventListener('submit', (event) => {
  event.preventDefault(); const field = event.target.elements.code;
  request('pair-device', { code: field.value }); field.value = '';
});
renameForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const { peer, endpoint } = renameForm.dataset;
  request('rename-device', { peer, ...(endpoint ? { endpoint: Number(endpoint) } : {}), name: renameForm.elements.name.value },
    () => { renameForm.hidden = true; });
});
$('cancel-rename').addEventListener('click', () => { renameForm.hidden = true; });
document.addEventListener('keydown', (event) => {
  if (!opened || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.target.closest?.('input,select,textarea,form,button,a,summary') || $('panel-overview').hidden) return;
  if (/^(?:[0-9+*/.\-]|Enter|Backspace|Escape)$/.test(event.key)) { event.preventDefault(); request('key', { symbol: event.key }); }
});
setInterval(async () => {
  if (!opened || pending) return;
  pending++;
  try { render(await api('status')); }
  catch (error) { $('message').textContent = error.message; $('connection').textContent = t("Connection lost"); }
  finally { pending--; }
}, 2000);
void load();
