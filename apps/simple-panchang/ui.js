const NET = { started: false, bound: false, ready: false, offline: false, running: null, timer: null, tries: 0, bootP: null, onlineT: null, lastAt: 0 };
const NET_RETRY_MS = [5000, 10000, 20000, 30000, 60000];
const NET_REQ_MS = 8000;
const NET_SYNC_MS = 45000;
const NET_TIMEOUT = { timeout: true };
const NET_MSG = {
  checking: 'कनेक्शन चेक किया जा रहा है...',
  server:   'पंचांग सर्वर से संपर्क किया जा रहा है...',
  sync:     'पंचांग डेटा सिंक किया जा रहा है...',
  verify:   'डेटा की पुष्टि की जा रही है...',
  back:     'इंटरनेट वापस मिल गया है, पंचांग लोड किया जा रहा है...',
  offline:  'आपका डिवाइस अभी ऑफ़लाइन है। कृपया Mobile Data या Wi-Fi चालू करें।',
  internet: 'Mobile Data / Wi-Fi चालू होने के बावजूद इंटरनेट नहीं चल रहा। कृपया नेटवर्क जाँचकर दोबारा प्रयास करें।',
  backend:  'इंटरनेट चालू है, पर पंचांग सर्वर से अभी संपर्क नहीं हो पा रहा। कृपया थोड़ी देर बाद दोबारा प्रयास करें।',
  sync_err: 'पंचांग डेटा सिंक नहीं हो सका। कृपया दोबारा प्रयास करें।',
  timeout:  'सर्वर से जवाब आने में बहुत समय लग रहा है। कृपया दोबारा प्रयास करें।'
};

function netHealthUrl() {
  const lat = (PCH.lat !== null ? PCH.lat : PCH_DEFAULT_LOC.lat).toFixed(2), lon = (PCH.lon !== null ? PCH.lon : PCH_DEFAULT_LOC.lon).toFixed(2);
  return 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon + '&daily=sunrise,sunset&timezone=auto&forecast_days=1';
}
async function netBackendOk() {
  try {
    const d = await pchFetchJson(netHealthUrl(), NET_REQ_MS);
    return !!(d && d.daily && Array.isArray(d.daily.sunrise) && d.daily.sunrise[0] && Array.isArray(d.daily.sunset) && d.daily.sunset[0]);
  } catch (e) { return false; }
}
function netInternetOk() {
  const probes = [
    'https://geocoding-api.open-meteo.com/v1/search?name=Beawar&count=1&language=en&format=json',
    'https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=26.10&longitude=74.32&localityLanguage=en'
  ];
  return new Promise(function (resolve) {
    let left = probes.length;
    probes.forEach(function (u) {
      pchFetchJson(u, NET_REQ_MS).then(function () { resolve(true); }, function () { if (--left === 0) resolve(false); });
    });
  });
}
async function netCheck() {
  if (navigator.onLine === false) return 'offline';
  if (await netBackendOk()) return 'ok';
  return (await netInternetOk()) ? 'backend' : 'internet';
}
function netWithin(p, ms) {
  let t = null;
  return Promise.race([p, new Promise(function (_, rej) { t = setTimeout(function () { rej(NET_TIMEOUT); }, ms); })])
    .then(function (v) { clearTimeout(t); return v; }, function (e) { clearTimeout(t); throw e; });
}

async function netSync() {
  if (!NET.bootP) {
    NET.bootP = Promise.resolve().then(pchBootLocation).then(function (r) { return r === true; }, function () { return false; });
    return await NET.bootP;
  }
  await NET.bootP;
  if (PCH.lat === null) return false;
  return (await pchRunCalculation()) === true;
}
function netValidate() {
  const txt = function (id) { const el = document.getElementById(id); return el ? el.textContent.trim() : ''; };
  const sr = txt('pch-sunrise-summary'), ss = txt('pch-sunset-summary');
  return PCH.lat !== null && !!txt('pch-tithi') && !!txt('pch-nakshatra') && !!sr && sr !== '—' && !!ss && ss !== '—';
}

const netEl = function (id) { return document.getElementById(id); };
function netStatus(text, isError) {
  const el = netEl('pch-off-status');
  if (!el) return;
  el.textContent = text || '';
  el.classList.toggle('is-error', !!isError);
}
function netBusy(on) {
  const card = netEl('pch-off-card'), btn = netEl('pch-off-btn');
  if (card) card.classList.toggle('is-busy', !!on);
  if (btn) { btn.disabled = !!on; btn.setAttribute('aria-busy', on ? 'true' : 'false'); }
}
function netSteps(show) {
  const ol = netEl('pch-off-steps');
  if (!ol) return;
  ol.hidden = !show;
  ol.querySelectorAll('li').forEach(function (li) { li.className = ''; });
}
function netStep(name, state) {
  const li = document.querySelector('#pch-off-steps li[data-step="' + name + '"]');
  if (li) li.className = 'is-' + state;
}
function netNav(on) {
  const s = document.querySelector('.header-settings-btn');
  if (s) { s.disabled = !on; if (on) s.removeAttribute('aria-disabled'); else s.setAttribute('aria-disabled', 'true'); }
  const v = netEl('header-voice-btn');
  if (v) { v.disabled = !on; if (on) v.removeAttribute('aria-disabled'); else v.setAttribute('aria-disabled', 'true'); }
  if (!on && typeof window.vsClose === 'function') window.vsClose();
  if (!on && typeof closeSettings === 'function') closeSettings();
}
function netEnterOffline(reason) {
  if (NET.ready) return;
  NET.offline = true;
  try { pchBusy.hide(true); } catch (e) { }
  document.body.classList.add('pch-offline');
  const sec = netEl('pch-offline');
  if (sec) sec.hidden = false;
  netNav(false);
  netBusy(false);
  netSteps(false);
  netStatus(NET_MSG[reason] || '', !!NET_MSG[reason]);
  netSchedule();
}
function netReveal() {
  NET.ready = true; NET.offline = false;
  clearTimeout(NET.timer); NET.timer = null; clearTimeout(NET.onlineT); NET.onlineT = null;
  try { pchBusy.hide(true); } catch (e) { }
  netBusy(false);
  const sec = netEl('pch-offline');
  if (sec) sec.hidden = true;
  document.body.classList.remove('pch-offline');
  netNav(true);
  const content = netEl('pch-content');
  if (content) { content.style.display = 'block'; spAnimIn(content, 'sp-soft-in'); }
  try { pchCalFitPaksha(); pchGtFitLoc(); } catch (e) { }
}

async function netRun(manual, contextMsg) {
  if (!manual && navigator.onLine === false) { netStatus(NET_MSG.offline, true); return false; }
  NET.lastAt = Date.now();
  netBusy(true);
  netSteps(true);
  netStatus(contextMsg || NET_MSG.checking);
  netStep('net', 'active');
  const res = await netCheck();
  if (res === 'offline' || res === 'internet') {
    netStep('net', 'fail'); netBusy(false); netStatus(NET_MSG[res], true); return false;
  }
  netStep('net', 'done');
  netStep('server', 'active'); netStatus(NET_MSG.server);
  if (res === 'backend') { netStep('server', 'fail'); netBusy(false); netStatus(NET_MSG.backend, true); return false; }
  netStep('server', 'done');
  netStep('sync', 'active'); netStatus(NET_MSG.sync);
  let ok = false, timedOut = false;
  try { ok = await netWithin(netSync(), NET_SYNC_MS); } catch (e) { ok = false; timedOut = e === NET_TIMEOUT; }
  if (!ok) { netStep('sync', 'fail'); netBusy(false); netStatus(timedOut ? NET_MSG.timeout : NET_MSG.sync_err, true); return false; }
  netStep('sync', 'done');
  netStep('verify', 'active'); netStatus(NET_MSG.verify);
  if (!netValidate()) { netStep('verify', 'fail'); netBusy(false); netStatus(NET_MSG.sync_err, true); return false; }
  netStep('verify', 'done');
  netReveal();
  return true;
}
function netAttempt(manual, contextMsg) {
  if (NET.ready) return Promise.resolve(true);
  if (NET.running) return NET.running;
  clearTimeout(NET.timer); NET.timer = null;
  if (manual) NET.tries = 0;
  NET.running = netRun(manual, contextMsg).catch(function (e) {
    console.error('Offline recovery failed:', e);
    netBusy(false); netStatus(NET_MSG.sync_err, true);
    return false;
  }).then(function (ok) {
    NET.running = null;
    if (!ok) netSchedule();
    return ok;
  });
  return NET.running;
}
function netSchedule() {
  clearTimeout(NET.timer); NET.timer = null;
  if (NET.ready || !NET.offline || NET.running) return;
  if (navigator.onLine === false) return;
  const ms = NET_RETRY_MS[Math.min(NET.tries, NET_RETRY_MS.length - 1)];
  NET.tries++;
  NET.timer = setTimeout(function () {
    NET.timer = null;
    if (!document.hidden) netAttempt(false);
  }, ms);
}
function netBind() {
  if (NET.bound) return;
  NET.bound = true;
  window.addEventListener('online', function () {
    if (NET.ready || !NET.offline) return;
    clearTimeout(NET.onlineT);
    NET.onlineT = setTimeout(function () {
      NET.onlineT = null; NET.tries = 0;
      netAttempt(false, NET_MSG.back);
    }, 1200);
  });
  window.addEventListener('offline', function () {
    if (NET.ready || !NET.offline || NET.running) return;
    clearTimeout(NET.timer); NET.timer = null;
    netSteps(false);
    netStatus(NET_MSG.offline, true);
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden || NET.ready || !NET.offline || NET.running) return;
    if (Date.now() - NET.lastAt < 5000) { netSchedule(); return; }
    netAttempt(false);
  });
}
window.pchNetRetry = function () { return netAttempt(true); };

function pchNetStart() {
  if (NET.started) return;
  NET.started = true;
  netBind();
  if (navigator.onLine === false) { netEnterOffline('offline'); return; }
  pchBusy.show('sun');
  NET.bootP = Promise.resolve().then(pchBootLocation).then(function (r) { return r === true; }, function () { return false; });
  NET.bootP.then(async function (booted) {
    if (booted && netValidate()) { NET.ready = true; return; }
    if (navigator.onLine === false) { netEnterOffline('offline'); return; }
    if (!(await netBackendOk())) { const internet = await netInternetOk(); netEnterOffline(internet ? 'backend' : 'internet'); return; }
    netEnterOffline('sync_err');
  });
}

var spMainY = 0;
var spPendingPage = null;
var spPopping = false, spPopTimer = null;
var spQueue = [];
var spModals = [];
var spRestore = null;
function spMainVisible() {
  var m = document.getElementById('page-panchang');
  return !!m && m.style.display !== 'none';
}
function spPageVisible(id) {
  var el = document.getElementById(id);
  return !!el && el.style.display !== 'none';
}
function spCopyState(extra) {
  var st = history.state || {}, o = {}, k;
  for (k in st) o[k] = st[k];
  for (k in (extra || {})) o[k] = extra[k];
  return o;
}
function spHistoryOp(fn) { if (spPopping) spQueue.push(fn); else fn(); }
function spRunQueue() {
  var q = spQueue; spQueue = [];
  q.forEach(function (fn) { try { fn(); } catch (e) { } });
}
function spHistoryBack(n) {
  n = n || 1;
  if (spPopping) { spQueue.push(function () { spHistoryBack(n); }); return; }
  spPopping = true;
  clearTimeout(spPopTimer);
  spPopTimer = setTimeout(function () { spPopping = false; spRunQueue(); }, 1500);
  try { history.go(-n); } catch (e) { clearTimeout(spPopTimer); spPopping = false; spRunQueue(); }
}
function spBackToUnder() {
  spModals.forEach(function (m) { m.pushed = false; });
  spHistoryOp(function () {
    var st = history.state || {}, k = (st.spDepth || 0) - (st.spUnderDepth || 0);
    if (k > 0) spHistoryBack(k);
  });
}
function spDetailOpening(pageId) {
  if (spMainVisible()) spMainY = window.pageYOffset || document.documentElement.scrollTop || 0;
  spPendingPage = pageId;
}
function spDetailOpened() {
  var page = spPendingPage;
  spPendingPage = null;
  if (!page) return;
  spHistoryOp(function () {
    var st = history.state || {};
    try {
      if (st.spDepth >= 1) history.replaceState({ spPage: page, spDepth: st.spDepth, spUnder: st.spDepth >= 2 ? st.spUnder : 'page-panchang', spUnderDepth: st.spDepth >= 2 ? st.spUnderDepth : 0 }, '');
      else history.pushState({ spPage: page, spDepth: 1, spUnder: 'page-panchang', spUnderDepth: 0 }, '');
    } catch (e) { }
  });
}
function spHistoryPushOver(pageId, underId, extra) {
  spHistoryOp(function () {
    var st = history.state || {}, d = st.spDepth || 0;
    var o = { spPage: pageId, spDepth: d + 1, spUnder: underId, spUnderDepth: d };
    for (var k in (extra || {})) o[k] = extra[k];
    try { history.pushState(o, ''); } catch (e) { }
  });
}
function spDropHistory() {
  spModals.forEach(function (m) { m.pushed = false; });
  spHistoryOp(function () {
    var st = history.state;
    if (st && st.spDepth > 0) spHistoryBack(st.spDepth);
  });
}
function spModalOpened(id, closeFn) {
  for (var i = 0; i < spModals.length; i++) if (spModals[i].id === id) return;
  var item = { id: id, close: closeFn, pushed: false };
  spModals.push(item);
  spHistoryOp(function () {
    if (spModals.indexOf(item) === -1) return;
    var st = history.state || {};
    try { history.pushState(spCopyState({ spModal: id, spDepth: (st.spDepth || 0) + 1 }), ''); item.pushed = true; } catch (e) { }
  });
}
function spModalClosed(id) {
  var i = -1;
  for (var j = 0; j < spModals.length; j++) if (spModals[j].id === id) i = j;
  if (i === -1) return;
  var item = spModals.splice(i, 1)[0];
  if (item.pushed && i === spModals.length) spHistoryBack(1);
}
function spReturnToMain() {
  showSecondaryPage('page-panchang');
  spRestoreScroll(spMainY);
}
function spShowPage(id) {
  if (id === 'page-panchang') spReturnToMain(); else showSecondaryPage(id);
}
window.spCloseDetail = function () {
  var st = history.state || {};
  if (st.spDepth && st.spPage && !spPageVisible(st.spPage)) return;
  spShowPage(st.spDepth ? (st.spUnder || 'page-panchang') : 'page-panchang');
  if (st.spDepth) spBackToUnder();
};
window.addEventListener('popstate', function () {
  if (spPopping) {
    spPopping = false; clearTimeout(spPopTimer); spRunQueue();
    return;
  }
  var st = history.state || {};
  if (spModals.length && st.spModal !== spModals[spModals.length - 1].id) {
    var top = spModals.pop();
    try { top.close(); } catch (e) { }
    return;
  }
  if (st.spModal && !spModals.some(function (m) { return m.id === st.spModal; })) { spHistoryBack(1); return; }
  if (st.pchEld) return;
  var target = st.spPage || 'page-panchang';
  if (spPageVisible(target)) return;
  spShowPage(target);
});

function spRestoreScroll(y) {
  if (spRestore && spRestore.stop) spRestore.stop();
  if (!y) return;
  var evs = ['wheel', 'touchstart', 'keydown', 'mousedown'];
  var r = { y: y, until: Date.now() + 3000, cancelled: false, stop: null };
  r.stop = function () {
    r.cancelled = true;
    evs.forEach(function (e) { window.removeEventListener(e, r.stop, true); });
    if (spRestore === r) spRestore = null;
  };
  evs.forEach(function (e) { window.addEventListener(e, r.stop, { capture: true, passive: true }); });
  spRestore = r;
  var go = function () { if (!r.cancelled) window.scrollTo(0, y); };
  go();
  window.requestAnimationFrame(go);
  [60, 200, 500, 1000].forEach(function (t) { setTimeout(go, t); });
  setTimeout(r.stop, 3000);
}
function spReapplyScroll() {
  if (spRestore && !spRestore.cancelled && Date.now() < spRestore.until) window.scrollTo(0, spRestore.y);
}

var SP_PAGE_IDS = ['page-panchang', 'page-vrattyohar', 'page-holidays', 'page-choghadiya', 'page-hora', 'page-moon', 'page-fullpanchang', 'page-element-detail', 'page-about', 'page-accountsettings',
     'page-appsettings', 'page-help', 'page-contactus'];
var spNavAnim = null;
function spPageLevel(id) { return id === 'page-panchang' ? 0 : (id === 'page-element-detail' ? 2 : 1); }
function spNavFinish() {
  var a = spNavAnim;
  if (!a) return;
  spNavAnim = null;
  clearTimeout(a.timer);
  [a.leave, a.enter].forEach(function (el) {
    el.classList.remove('sp-nav-leave', 'sp-nav-enter', 'sp-nav-fwd', 'sp-nav-back');
    el.removeEventListener('animationend', a.onEnd);
  });
  a.leave.style.removeProperty('top'); a.leave.style.removeProperty('left'); a.leave.style.removeProperty('width');
  if (!a.leaveWasInert) a.leave.removeAttribute('inert');
  document.documentElement.classList.remove('sp-nav-anim');
}
function spNavStart(leave, enter, leaveTop, dir, col) {
  var a = { leave: leave, enter: enter, leaveWasInert: true, left: 2, timer: null, onEnd: null };
  a.onEnd = function (e) {
    if (e.target !== leave && e.target !== enter) return;
    if (--a.left <= 0 && spNavAnim === a) spNavFinish();
  };
  if (!leave.classList.contains('sp-nav-leave')) {
    leave.style.top = leaveTop + 'px'; leave.style.left = col.left + 'px'; leave.style.width = col.width + 'px';
    leave.classList.add('sp-nav-leave', 'sp-nav-' + dir);
  }
  enter.classList.add('sp-nav-enter', 'sp-nav-' + dir);
  document.documentElement.classList.add('sp-nav-anim');
  leave.addEventListener('animationend', a.onEnd);
  enter.addEventListener('animationend', a.onEnd);
  a.timer = setTimeout(function () { if (spNavAnim === a) spNavFinish(); }, 700);
  spNavAnim = a;
}
function showSecondaryPage(pageId) {
    spNavFinish();
    var curEl = null;
    SP_PAGE_IDS.forEach(function (id) { var el = document.getElementById(id); if (!curEl && el && el.style.display !== 'none') curEl = el; });
    var newEl = document.getElementById(pageId);
    var still = false;
    try { still = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { }
    var animate = !!(curEl && newEl && curEl !== newEl && !still);
    var leaveTop = animate ? curEl.getBoundingClientRect().top : 0;
    var navDir = animate ? (spPageLevel(pageId) < spPageLevel(curEl.id) ? 'back' : 'fwd') : '';
    var col = animate ? (document.querySelector('.pages') || document.body).getBoundingClientRect() : null;
    if (animate) {
      curEl.style.top = leaveTop + 'px'; curEl.style.left = col.left + 'px'; curEl.style.width = col.width + 'px';
      curEl.classList.add('sp-nav-leave', 'sp-nav-' + navDir);
    }
    SP_PAGE_IDS.forEach(function(id) {
      var el = document.getElementById(id);
      if (!el) return;
      if (id === pageId) {
        el.style.display = 'block';
        el.classList.add('active');
      } else {
        el.style.display = 'none';
        el.classList.remove('active');
      }
    });
    window.scrollTo(0, 0);
    if (animate) spNavStart(curEl, newEl, leaveTop, navDir, col);
  }

  var _profilePendingPhoto = null;
  var _cropState = {
    img: null,
    naturalW: 0,
    naturalH: 0,
    scale: 1,
    minScale: 1,
    offsetX: 0,
    offsetY: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    vp: 260
  };
  function cropVp() { var v = document.getElementById('crop-viewport'); return (v && v.clientWidth) || 260; }
  function profilePhotoError(msg) {
    var errEl = document.getElementById('profile-modal-error');
    if (errEl) { errEl.textContent = msg; errEl.style.display = msg ? 'block' : 'none'; }
  }

  function applyAvatarToHeader(photoDataUrl) {
    var img = document.getElementById('header-avatar-img');
    var svg = document.getElementById('header-avatar-svg');
    var wrap = document.getElementById('header-avatar');
    if (!img || !wrap) return;
    if (photoDataUrl) {
      img.onerror = function () { applyAvatarToHeader(null); };
      img.src = photoDataUrl;
      img.style.display = 'block';
      if (svg) svg.style.display = 'none';
      wrap.classList.add('has-photo');
    } else {
      img.removeAttribute('src');
      img.style.display = 'none';
      if (svg) svg.style.display = '';
      wrap.classList.remove('has-photo');
    }
  }

  function refreshProfilePhotoUI(photoDataUrl) {
    var preview = document.getElementById('profile-photo-preview');
    var img = document.getElementById('profile-photo-img');
    var placeholder = document.getElementById('profile-photo-placeholder');
    var removeBtn = document.getElementById('profile-photo-remove');
    var uploadBtn = document.getElementById('profile-photo-upload-btn');
    if (uploadBtn) uploadBtn.textContent = photoDataUrl ? 'फ़ोटो बदलें' : 'फ़ोटो अपलोड करें';
    if (!preview || !img) return;
    if (photoDataUrl) {
      img.onerror = function () { refreshProfilePhotoUI(null); };
      img.src = photoDataUrl;
      img.style.display = 'block';
      if (placeholder) placeholder.style.display = 'none';
      preview.classList.add('has-photo');
      if (removeBtn) removeBtn.style.display = '';
    } else {
      img.removeAttribute('src');
      img.style.display = 'none';
      if (placeholder) placeholder.style.display = '';
      preview.classList.remove('has-photo');
      if (removeBtn) removeBtn.style.display = 'none';
    }
  }

  function profileIsoToDmy(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? (m[3] + '/' + m[2] + '/' + m[1]) : '';
  }
  function profileDmyToIso(dmy) {
    var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(dmy || '');
    if (!m) return '';
    var d = +m[1], mo = +m[2], y = +m[3];
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (y < 1800 || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return '';
    if (dt.getTime() > Date.now()) return '';
    return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }
  window.profileFormatDateInput = function profileFormatDateInput(el) {
    var digits = el.value.replace(/\D/g, '').slice(0, 8);
    var out = digits;
    if (digits.length > 4) out = digits.slice(0, 2) + '/' + digits.slice(2, 4) + '/' + digits.slice(4);
    else if (digits.length > 2) out = digits.slice(0, 2) + '/' + digits.slice(2);
    el.value = out;
  };

  window.openProfileModal = function openProfileModal() {
    var profile = window.pchGetProfile();
    _profilePendingPhoto = profile.photo || null;

    var firstEl = document.getElementById('profile-firstname');
    var lastEl = document.getElementById('profile-lastname');
    var dateEl = document.getElementById('profile-birth-date');
    var timeEl = document.getElementById('profile-birth-time');
    var unknownEl = document.getElementById('profile-birth-time-unknown');
    var errEl = document.getElementById('profile-modal-error');

    if (firstEl) firstEl.value = profile.firstName || '';
    if (lastEl) lastEl.value = profile.lastName || '';
    if (dateEl) dateEl.value = profileIsoToDmy(profile.birthDate || '');
    if (timeEl) {
      timeEl.value = profile.birthTime || '';
      timeEl.disabled = false;
    }
    if (unknownEl) unknownEl.checked = false;
    var gm = document.getElementById('profile-gender-m'), gf = document.getElementById('profile-gender-f');
    if (gm) gm.checked = profile.gender === 'm';
    if (gf) gf.checked = profile.gender === 'f';
    if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }

    refreshProfilePhotoUI(_profilePendingPhoto);

    var modal = document.getElementById('profile-modal');
    if (modal) modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    spModalOpened('profile-modal', function () { window.closeProfileModal(); });
  };

  window.closeProfileModal = function closeProfileModal() {
    var modal = document.getElementById('profile-modal');
    if (modal) { modal.style.display = 'none'; spAnimOut(modal, 'sp-out'); }
    document.body.style.overflow = '';
    spModalClosed('profile-modal');
    _profilePendingPhoto = null;
    var fileInput = document.getElementById('profile-photo-input');
    if (fileInput) fileInput.value = '';
  };

  window.profileRemovePhoto = function profileRemovePhoto() {
    _profilePendingPhoto = '';
    refreshProfilePhotoUI(null);
  };

  window.saveProfileModal = function saveProfileModal() {
    var firstEl = document.getElementById('profile-firstname');
    var lastEl = document.getElementById('profile-lastname');
    var dateEl = document.getElementById('profile-birth-date');
    var timeEl = document.getElementById('profile-birth-time');
    var unknownEl = document.getElementById('profile-birth-time-unknown');
    var errEl = document.getElementById('profile-modal-error');

    var firstName = firstEl ? firstEl.value.trim() : '';
    var lastName = lastEl ? lastEl.value.trim() : '';
    var rawDate = dateEl ? dateEl.value.trim() : '';
    var birthDate = '';
    if (rawDate) {
      birthDate = profileDmyToIso(rawDate);
      if (!birthDate) {
        if (errEl) { errEl.textContent = 'कृपया जन्म तिथि dd/mm/yyyy रूप में सही लिखें (जैसे 25/12/1990)।'; errEl.style.display = 'block'; }
        return;
      }
    }
    var birthTime = (unknownEl && unknownEl.checked) ? '07:00' : ((timeEl && timeEl.value) ? timeEl.value : '12:00');
    var gSel = document.querySelector('input[name="profile-gender"]:checked');

    var saved = window.pchSaveProfile({
      firstName: firstName,
      lastName: lastName,
      photo: _profilePendingPhoto == null ? undefined : _profilePendingPhoto,
      birthDate: birthDate,
      birthTime: birthTime,
      gender: gSel ? gSel.value : ''
    });
    if (!saved) {
      if (errEl) { errEl.textContent = 'प्रोफ़ाइल सेव नहीं हो पाई। फ़ोन में जगह कम हो सकती है या ब्राउज़र स्टोरेज बंद है।'; errEl.style.display = 'block'; }
      return;
    }

    applyAvatarToHeader(saved.photo || null);
    window.pchApplyGender();

    window.pchRecalcIfReady();

    if (errEl) errEl.style.display = 'none';
    window.closeProfileModal();
  };

  window.profileOnPhotoSelected = function profileOnPhotoSelected(ev) {
    var file = ev.target && ev.target.files && ev.target.files[0];
    if (!file) return;
    if (!file.type || file.type.indexOf('image/') !== 0) {
      profilePhotoError('कृपया एक मान्य छवि फ़ाइल चुनें।');
      ev.target.value = '';
      return;
    }
    profilePhotoError('');
    var reader = new FileReader();
    reader.onload = function(e) {
      openCropModal(e.target.result);
    };
    reader.onerror = function () { profilePhotoError('यह फ़ोटो पढ़ी नहीं जा सकी। कृपया दूसरी फ़ोटो चुनें।'); };
    reader.readAsDataURL(file);
    ev.target.value = '';
  };

  function openCropModal(dataUrl) {
    var modal = document.getElementById('profile-crop-modal');
    var img = document.getElementById('crop-image');
    var zoom = document.getElementById('crop-zoom');
    if (!modal || !img) return;
    _cropState.img = null; _cropState.naturalW = 0; _cropState.naturalH = 0;

    img.onerror = function () {
      window.closeCropModal();
      profilePhotoError('यह फ़ोटो खुल नहीं पाई (जैसे HEIC फ़ॉर्मैट)। कृपया JPG या PNG फ़ोटो चुनें।');
    };
    img.onload = function() {
      if (!img.naturalWidth) { img.onerror(); return; }
      _cropState.img = img;
      _cropState.naturalW = img.naturalWidth;
      _cropState.naturalH = img.naturalHeight;
      var vp = _cropState.vp = cropVp();
      _cropState.minScale = Math.max(vp / _cropState.naturalW, vp / _cropState.naturalH);
      _cropState.scale = _cropState.minScale;
      _cropState.offsetX = 0;
      _cropState.offsetY = 0;
      if (zoom) {
        zoom.min = '1';
        zoom.max = '3';
        zoom.value = '1';
      }
      updateCropTransform();
    };
    img.src = dataUrl;
    modal.style.display = 'flex';
    spModalOpened('profile-crop-modal', function () { window.closeCropModal(); });
  }

  window.closeCropModal = function closeCropModal() {
    var modal = document.getElementById('profile-crop-modal');
    var img = document.getElementById('crop-image');
    if (modal) {
      modal.style.display = 'none';
      spAnimOut(modal, 'sp-out', function () { if (img && modal.style.display === 'none') img.removeAttribute('src'); });
    } else if (img) img.removeAttribute('src');
    spModalClosed('profile-crop-modal');
  };

  function updateCropTransform() {
    var img = document.getElementById('crop-image');
    if (!img || !_cropState.naturalW) return;
    var dispW = _cropState.naturalW * _cropState.scale;
    var dispH = _cropState.naturalH * _cropState.scale;
    var maxOx = Math.max(0, (dispW - _cropState.vp) / 2);
    var maxOy = Math.max(0, (dispH - _cropState.vp) / 2);
    _cropState.offsetX = Math.max(-maxOx, Math.min(maxOx, _cropState.offsetX));
    _cropState.offsetY = Math.max(-maxOy, Math.min(maxOy, _cropState.offsetY));
    img.style.width = dispW + 'px';
    img.style.height = dispH + 'px';
    img.style.transform = 'translate(calc(-50% + ' + _cropState.offsetX + 'px), calc(-50% + ' + _cropState.offsetY + 'px))';
  }

  window.applyCrop = function applyCrop() {
    if (!_cropState.img || !_cropState.naturalW || !_cropState.img.naturalWidth) return;
    var size = 256;
    var canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext('2d');
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();

    var vp = _cropState.vp;
    var scaleRatio = size / vp;
    var dispW = _cropState.naturalW * _cropState.scale;
    var dispH = _cropState.naturalH * _cropState.scale;
    var imgLeft = vp / 2 + _cropState.offsetX - dispW / 2;
    var imgTop = vp / 2 + _cropState.offsetY - dispH / 2;

    ctx.drawImage(
      _cropState.img,
      imgLeft * scaleRatio,
      imgTop * scaleRatio,
      dispW * scaleRatio,
      dispH * scaleRatio
    );

    var dataUrl;
    try { dataUrl = canvas.toDataURL('image/jpeg', 0.88); }
    catch (e) { window.closeCropModal(); profilePhotoError('यह फ़ोटो सेव नहीं हो पाई। कृपया दूसरी फ़ोटो चुनें।'); return; }
    _profilePendingPhoto = dataUrl;
    refreshProfilePhotoUI(dataUrl);
    window.closeCropModal();
  };

  function initCropInteractions() {
    var viewport = document.getElementById('crop-viewport');
    var zoom = document.getElementById('crop-zoom');
    if (!viewport) return;

    function onPointerDown(e) {
      _cropState.dragging = true;
      _cropState.lastX = e.clientX;
      _cropState.lastY = e.clientY;
      if (viewport.setPointerCapture) {
        try { viewport.setPointerCapture(e.pointerId); } catch (err) { }
      }
    }
    function onPointerMove(e) {
      if (!_cropState.dragging) return;
      var dx = e.clientX - _cropState.lastX;
      var dy = e.clientY - _cropState.lastY;
      _cropState.lastX = e.clientX;
      _cropState.lastY = e.clientY;
      _cropState.offsetX += dx;
      _cropState.offsetY += dy;
      updateCropTransform();
    }
    function onPointerUp() {
      _cropState.dragging = false;
    }

    viewport.addEventListener('pointerdown', onPointerDown);
    viewport.addEventListener('pointermove', onPointerMove);
    viewport.addEventListener('pointerup', onPointerUp);
    viewport.addEventListener('pointercancel', onPointerUp);

    if (zoom) {
      zoom.addEventListener('input', function() {
        var factor = parseFloat(zoom.value) || 1;
        _cropState.scale = _cropState.minScale * factor;
        updateCropTransform();
      });
    }
  }

  function loadProfileOnBoot() {
    var profile = window.pchGetProfile();
    if (profile && profile.photo) applyAvatarToHeader(profile.photo);
    window.pchApplyGender();
  }

  document.addEventListener('DOMContentLoaded', function() {
    renderFooters();
    showPanchang();
    initCropInteractions();
    loadProfileOnBoot();
  });

var SP_CONTACT_EMAIL = 'trovatoindia@protonmail.com';
var SP_APP_VERSION = 'v4.1.0';
var SP_APP_RELEASE_DATE = '17 December 2026';
var SP_SETTINGS_KEY = 'sp_app_settings';

var SP_FOOTER_DEV = '<p class="dev-info" style="line-height:1.6; text-align:center; margin-bottom:10px;"><span class="dev-by">Developed by</span><br><strong class="dev-company">Trovato Communications Private Limited</strong><br><span class="dev-email-line">Email: <a href="mailto:' + SP_CONTACT_EMAIL + '" style="color:var(--indigo); text-decoration:none;">' + SP_CONTACT_EMAIL + '</a></span></p>';
var SP_FOOTER_DISCLAIMER = "Disclaimer: इस एप्लिकेशन में दिया गया पंचांग मात्र अनुमान है, जिसकी सटीकता आपकी वर्तमान GPS location और वर्तमान समय पर निर्भर करती है। किसी भी महत्त्वपूर्ण उपयोग से पहले कृपया किसी प्रामाणिक पंडित/ज्योतिषी से परामर्श अवश्य करें। व्रत-त्योहार एवं सार्वजनिक अवकाश की सूचियाँ सामान्यतः सटीक हैं और विभिन्न पोर्टलों से संकलित की गई हैं, इसलिए कृपया किसी प्रकार की निर्भरता या उपयोग से पूर्व आधिकारिक व अद्यतन सूचना से पुष्टि अवश्य करें।";
function renderFooters() {
  var nodes = document.querySelectorAll('.about-footer[data-footer]');
  for (var i = 0; i < nodes.length; i++) {
    var kind = nodes[i].getAttribute('data-footer');
    var html = SP_FOOTER_DEV;
    if (kind === 'about') {
      html = '<p class="dev-info" style="line-height:1.6; text-align:center; margin-bottom:10px;"><span class="dev-email-line">App Version: ' + SP_APP_VERSION + ' | Released On: ' + SP_APP_RELEASE_DATE + '</span></p>';
    }
    if (kind !== 'plain' && kind !== 'about') {
      html += '<p' + (kind === 'disclaimer-pch' ? ' class="pch-disclaimer"' : '') + ' style="font-size:11px; opacity:0.75; line-height:1.5; text-align:justify;">' + SP_FOOTER_DISCLAIMER + '</p>';
    }
    var lotus = (window.SP_ART && window.SP_ART.lotus) ? '<span class="about-footer-lotus" aria-hidden="true">' + window.SP_ART.lotus + '</span>' : '';
    nodes[i].innerHTML = lotus + html;
  }
}

function spFillMenuProfile() {
  var nameEl = document.getElementById('settings-profile-name');
  var subEl = document.getElementById('settings-profile-sub');
  if (!nameEl) return;
  var p = {};
  try { p = (typeof window.pchGetProfile === 'function' && window.pchGetProfile()) || {}; } catch (e) { p = {}; }
  var name = [p.firstName, p.lastName].map(function (x) { return (x || '').trim(); }).filter(Boolean).join(' ');
  nameEl.textContent = name || 'प्रोफ़ाइल जोड़ें';
  if (subEl) subEl.textContent = name ? 'प्रोफ़ाइल देखें / बदलें' : 'नाम, फ़ोटो और जन्म विवरण';
}
function spSetMenuExpanded(open) {
  var b = document.getElementById('header-settings-btn');
  if (b) b.setAttribute('aria-expanded', open ? 'true' : 'false');
}
function toggleSettings() {
  var m = document.getElementById('settings-menu');
  if (m.classList.contains('open')) { closeSettings(); return; }
  spFillMenuProfile();
  m.classList.add('open');
  spSetMenuExpanded(true);
  spModalOpened('settings-menu', closeSettings);
}
function closeSettings() {
  var m = document.getElementById('settings-menu');
  if (m && m.classList.contains('open')) { m.classList.remove('open'); spAnimOut(m, 'sp-out'); }
  spSetMenuExpanded(false);
  spModalClosed('settings-menu');
}
document.addEventListener('click', function(e) {
  var menu = document.getElementById('settings-menu');
  if (!menu) return;
  if (menu.classList.contains('open') && !menu.contains(e.target) && !e.target.closest('.header-settings-btn')) closeSettings();
});
document.addEventListener('keydown', function(e) { if (e.key === 'Escape') closeSettings(); });

function spAccSet(acc, open) {
  if (!acc) return;
  var head = acc.querySelector('.hacc-head'), body = acc.querySelector('.hacc-body');
  acc.classList.toggle('is-open', open);
  if (head) head.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (body) { if (open) body.removeAttribute('inert'); else body.setAttribute('inert', ''); }
}
function spAccToggle(btn) {
  var acc = btn && btn.closest('.hacc');
  if (acc) spAccSet(acc, !acc.classList.contains('is-open'));
}
function spAccCloseAll(root) {
  if (!root) return;
  var list = root.querySelectorAll('.hacc');
  for (var i = 0; i < list.length; i++) spAccSet(list[i], false);
}
function spOpenSettingsPage(id) { spDetailOpening(id); showSecondaryPage(id); spDetailOpened(); }
function showAbout() { spOpenSettingsPage('page-about'); }
function showAccountSettings() { spOpenSettingsPage('page-accountsettings'); syncGpsConsentUI(); syncMicConsentUI(); }
function syncGpsConsentUI(msg, isError) {
  var t = document.getElementById('setting-gps-consent');
  var n = document.getElementById('gps-consent-note');
  var on = !!(window.pchGpsConsentOn && window.pchGpsConsentOn());
  if (t) { t.checked = on; t.disabled = false; }
  var g = document.getElementById('gps-consent-grant');
  if (g) g.hidden = false;
  if (n) { n.textContent = msg || ''; n.classList.toggle('success', !isError); n.classList.toggle('is-error', !!isError); }
}
function toggleGpsConsent(on) {
  var t = document.getElementById('setting-gps-consent');
  var n = document.getElementById('gps-consent-note');
  if (n) { n.textContent = ''; n.classList.remove('is-error'); }
  if (on) {
    t.disabled = true;
    if (n) { n.textContent = 'आपकी GPS लोकेशन प्राप्त की जा रही है…'; n.classList.remove('success'); }
    Promise.resolve(window.pchGpsConsentGrant ? window.pchGpsConsentGrant() : { ok: false, msg: '' }).then(function (r) {
      if (r && r.ok) syncGpsConsentUI('पंचांग अब आपकी Current GPS Location' + (r.place ? ' (' + r.place + ')' : '') + ' के अनुसार दिखाया जाएगा।');
      else syncGpsConsentUI((r && r.msg) || 'GPS स्थान प्राप्त नहीं हो सका।', true);
    });
    return;
  }
  if (!window.confirm('क्या आप GPS Location की सहमति वापस लेना चाहते हैं?\n\nसहेजी गई GPS लोकेशन इस डिवाइस से हटा दी जाएगी और पंचांग आपके चुने हुए शहर (या Beawar) के अनुसार दिखाया जाएगा।')) {
    t.checked = true;
    return;
  }
  t.disabled = true;
  Promise.resolve(window.pchGpsConsentWithdraw ? window.pchGpsConsentWithdraw() : null).then(function (place) {
    syncGpsConsentUI('सहमति वापस ले ली गई' + (place ? '; पंचांग अब ' + place + ' के अनुसार दिखाया जाएगा।' : '।'), true);
  });
}
function syncMicConsentUI(msg, isError) {
  var t = document.getElementById('setting-mic-consent');
  var n = document.getElementById('mic-consent-note');
  var on = !!(window.pchMicConsentOn && window.pchMicConsentOn());
  if (t) { t.checked = on; t.disabled = false; }
  var g = document.getElementById('mic-consent-grant');
  if (g) g.hidden = false;
  if (n) { n.textContent = msg || ''; n.classList.toggle('success', !isError); n.classList.toggle('is-error', !!isError); }
}
function toggleMicConsent(on) {
  var t = document.getElementById('setting-mic-consent');
  var n = document.getElementById('mic-consent-note');
  if (n) { n.textContent = ''; n.classList.remove('is-error'); }
  if (on) {
    t.disabled = true;
    if (n) { n.textContent = 'माइक्रोफ़ोन की अनुमति माँगी जा रही है…'; n.classList.remove('success'); }
    Promise.resolve(window.pchMicConsentGrant ? window.pchMicConsentGrant() : { ok: false, msg: '' }).then(function (r) {
      if (r && r.ok) syncMicConsentUI('बोलकर पूछने की सुविधा चालू है।');
      else syncMicConsentUI((r && r.msg) || 'माइक्रोफ़ोन की अनुमति नहीं मिली।', true);
    });
    return;
  }
  if (!window.confirm('क्या आप माइक्रोफ़ोन की सहमति वापस लेना चाहते हैं?\n\nइसके बाद ऐप माइक का उपयोग नहीं करेगा, और बोलकर पूछने पर सहमति फिर से माँगी जाएगी।')) {
    t.checked = true;
    return;
  }
  if (window.pchMicConsentWithdraw) window.pchMicConsentWithdraw();
  syncMicConsentUI('सहमति वापस ले ली गई। ब्राउज़र में पहले दी गई माइक की अनुमति हटाने के लिए ब्राउज़र की साइट सेटिंग देखें।', true);
}
function showAppSettings() { spOpenSettingsPage('page-appsettings'); syncAppSettingsUI(); }
function showContactUs() { spOpenSettingsPage('page-contactus'); }

function getAppSettings() {
  try { return JSON.parse(localStorage.getItem(SP_SETTINGS_KEY) || '{}'); } catch (e) { return {}; }
}
function saveAppSettings(s) {
  try { localStorage.setItem(SP_SETTINGS_KEY, JSON.stringify(s)); } catch (e) {}
}
function toggleDarkMode(on) {
  document.body.classList.toggle('dark-mode', on);
  var s = getAppSettings(); s.darkMode = on; saveAppSettings(s);
}
function syncAppSettingsUI() {
  var dm = document.getElementById('setting-dark-mode');
  if (dm) dm.checked = !!getAppSettings().darkMode;
}
function applyStoredAppSettings() {
  document.body.classList.toggle('dark-mode', !!getAppSettings().darkMode);
}
applyStoredAppSettings();

function submitHelpQuery() {
  var box = document.getElementById('help-query-text');
  var note = document.getElementById('help-query-note');
  var text = (box.value || '').trim();
  if (!text) {
    note.textContent = 'Please type your question or issue before submitting.';
    note.classList.remove('success');
    return;
  }
  var subject = encodeURIComponent('Help Query — Simple Panchang');
  window.location.href = 'mailto:' + SP_CONTACT_EMAIL + '?subject=' + subject + '&body=' + encodeURIComponent(text);
  note.textContent = 'Opening your email app to send this query…';
  note.classList.add('success');
  box.value = '';
}

function deleteMyLocalData() {
  if (!window.confirm('Delete your profile, photo, birth details and settings from this device? This cannot be undone.')) return;
  try {
    var drop = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && (k.indexOf('pch_') === 0 || k === SP_SETTINGS_KEY)) drop.push(k);
    }
    drop.forEach(function(k) { localStorage.removeItem(k); });
  } catch (e) {}
  window.location.reload();
}

(function () {
  function isBackdrop(t) {
    if (!t || !t.id) return false;
    if (t.id === 'profile-modal' || t.id === 'profile-crop-modal' || t.id === 'pch-info-popup') return true;
    return t.id === 'pch-location-section' && t.classList.contains('is-popup');
  }
  function block(e) { if (isBackdrop(e.target)) e.preventDefault(); }
  document.addEventListener('touchmove', block, { passive: false });
  document.addEventListener('wheel', block, { passive: false });
})();

document.addEventListener('touchstart', function () {}, { passive: true });

function spMotionMs(token, fallback) {
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 0;
    var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(token));
    return isNaN(v) ? fallback : v;
  } catch (e) { return fallback; }
}
function spAnimOut(el, cls, after) {
  if (!el) return;
  clearTimeout(el._spOutT);
  if (el.classList.contains(cls)) { el.classList.remove(cls); void el.offsetWidth; }
  el.classList.add(cls);
  var ms = spMotionMs('--sp-dur-pop-out', 200);
  if (!ms) { el.classList.remove(cls); if (after) after(); return; }
  el._spOutT = setTimeout(function () { el.classList.remove(cls); if (after) after(); }, ms + 60);
}
function spAnimIn(el, cls) {
  if (!el || !spMotionMs('--sp-dur-small', 200)) return;
  clearTimeout(el._spInT);
  el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
  el._spInT = setTimeout(function () { el.classList.remove(cls); }, spMotionMs('--sp-dur-pop-in', 250) + 100);
}

var SP_SWIPES = {};
function spSwipeSetup(name, cfg) {
  var clip = document.getElementById(cfg.clip), slide = document.getElementById(cfg.slide);
  if (!clip || !slide) return;
  var zone = cfg.zone ? document.getElementById(cfg.zone) : clip;
  clip.classList.add('sp-swipe-clip-box');
  zone.classList.add('sp-swipe-zone');
  var btn = function (dir) { return document.getElementById(dir > 0 ? cfg.next : cfg.prev); };
  var canGo = function (dir) { var b = btn(dir); return !!b && !b.disabled && b.offsetParent !== null; };
  var S = null;
  var lastDragEnd = 0;

  function nav(dir) {
    var p = null;
    try { p = cfg.nav(dir); } catch (e) { }
    if (p && typeof p.then === 'function') {
      S.async = true;
      slide.classList.add('sp-swipe-wait');
      var limit = new Promise(function (ok) { setTimeout(ok, 3000); });
      S.pending = Promise.all([S.pending, Promise.race([p.catch(function () {}), limit])]);
      var mine = S.pending;
      mine.then(function () { if (S && S.pending === mine) slide.classList.remove('sp-swipe-wait'); });
    }
  }
  function makeGhost() {
    var g = slide.cloneNode(true);
    g.classList.add('sp-swipe-ghost');
    g.classList.remove('sp-swipe-wait');
    g.setAttribute('inert', ''); g.setAttribute('aria-hidden', 'true');
    g.style.willChange = 'transform';
    g.style.left = slide.offsetLeft + 'px'; g.style.top = slide.offsetTop + 'px'; g.style.width = slide.offsetWidth + 'px';
    slide.parentNode.insertBefore(g, slide.nextSibling);
    return g;
  }
  function setX(el, x, ms) {
    if (!el) return;
    var tr = ms ? 'transform ' + ms + 'ms var(--sp-ease-enter)' : 'none';
    if (el._spTr !== tr) { el.style.transition = tr; el._spTr = tr; }
    el.style.transform = 'translate3d(' + (x || 0) + 'px,0,0)';
  }
  function rubber(dx) { var w = S.W; return (dx / Math.abs(dx || 1)) * w * 0.12 * (1 - Math.exp(-Math.abs(dx) / (w * 0.5))); }
  function lockHeight() { slide.style.minHeight = Math.max(S.oldH, slide.offsetHeight) + 'px'; }
  function prepare(dir) {
    if (S.dir === dir) return;
    if (S.dir) {
      nav(-S.dir);
      if (S.can[dir]) { nav(dir); S.dir = dir; }
      else { S.ghost.remove(); S.ghost = null; S.dir = 0; }
      return;
    }
    if (S.can[dir]) {
      S.ghost = makeGhost();
      S.dir = dir;
      nav(dir);
      lockHeight();
      S.pending.then(function () { if (S && S.dir === dir) lockHeight(); });
    }
  }
  function place(dx) {
    S.dx = dx;
    if (S.dir) { setX(S.ghost, dx, 0); setX(slide, dx + (S.dir > 0 ? S.W : -S.W), 0); }
    else setX(slide, rubber(dx), 0);
  }
  function begin(pointerId) {
    window.spSwipeBusy = true;
    S = { id: pointerId, W: clip.getBoundingClientRect().width, oldH: slide.offsetHeight, dir: 0, ghost: null, dx: 0,
          can: { '1': canGo(1), '-1': canGo(-1) },
          pending: Promise.resolve(), async: false, samples: [], settling: false, done: null };
    slide.style.willChange = 'transform';
    zone.classList.add('sp-swiping');
  }
  function cleanup() {
    if (!S) return;
    var s = S;
    if (s.ghost) s.ghost.remove();
    slide.style.transform = ''; slide.style.transition = ''; slide._spTr = null; slide.style.willChange = '';
    slide.classList.remove('sp-swipe-wait');
    zone.classList.remove('sp-swiping');
    slide.style.minHeight = '';
    S = null;
    window.spSwipeBusy = false;
  }
  function settle(commit, speed) {
    var s = S; s.settling = true;
    var full = spMotionMs('--sp-dur-settle', 250);
    var endGhost = commit ? (s.dir > 0 ? -s.W : s.W) : 0;
    var endSlide = commit ? 0 : (s.dir > 0 ? s.W : -s.W);
    var left = s.dir ? Math.abs(endGhost - s.dx) : Math.abs(rubber(s.dx));
    var ms = full ? Math.round(Math.max(120, Math.min(full, left / Math.max(Math.abs(speed || 0), s.W / full)))) : 0;
    if (s.dir) { setX(s.ghost, endGhost, ms); setX(slide, endSlide, ms); } else setX(slide, 0, ms);
    s.done = function () {
      if (S !== s || !s.done) return; s.done = null;
      if (s.dir && !commit) nav(-s.dir);
      if (s.async) s.pending.then(function () { if (S === s) cleanup(); }); else cleanup();
    };
    setTimeout(function () { if (s.done) s.done(); }, ms + 30);
  }
  function finishNow() { if (S && S.done) { S.done(); } }

  var P = null;
  zone.addEventListener('pointerdown', function (e) {
    if (S && !S.settling && S.id !== null && e.pointerId !== S.id) release(null);
    if (S && S.settling) finishNow();
    if (S || P) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest && e.target.closest('input, textarea, select')) return;
    P = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  zone.addEventListener('pointermove', function (e) {
    if (P && e.pointerId === P.id && !S) {
      var dx0 = e.clientX - P.x, dy0 = e.clientY - P.y;
      if (Math.abs(dx0) < 10 && Math.abs(dy0) < 10) return;
      if (Math.abs(dx0) < Math.abs(dy0) * 1.2) { P = null; return; }
      begin(P.id);
      S.x0 = P.x;
      try { zone.setPointerCapture(e.pointerId); } catch (err) { }
    }
    if (!S || S.settling || e.pointerId !== S.id) return;
    var dx = e.clientX - S.x0, now = performance.now();
    S.samples.push({ t: now, x: e.clientX });
    while (S.samples.length > 2 && now - S.samples[0].t > 100) S.samples.shift();
    if (Math.abs(dx) > 2) prepare(dx < 0 ? 1 : -1);
    place(dx);
  });
  function release(e) {
    if (P && (!e || e.pointerId === P.id)) P = null;
    if (!S || S.settling || (e && e.pointerId !== S.id)) return;
    lastDragEnd = performance.now();
    var a = S.samples[0], b = S.samples[S.samples.length - 1];
    var v = (a && b && b.t > a.t) ? (b.x - a.x) / (b.t - a.t) : 0;
    var commit = !!S.dir && (Math.abs(S.dx) > S.W * 0.3 || (Math.abs(v) > 0.35 && (v < 0) === (S.dir > 0) && Math.abs(S.dx) > 16));
    settle(commit, v);
  }
  zone.addEventListener('pointerup', release);
  zone.addEventListener('pointercancel', release);
  window.addEventListener('pointerup', function (e) { if (S && !S.settling && e.pointerId === S.id) release(e); }, true);
  window.addEventListener('pointercancel', function (e) { if (S && !S.settling && e.pointerId === S.id) release(e); }, true);
  window.addEventListener('blur', function () { if (S && !S.settling && S.id !== null) release(null); });
  document.addEventListener('visibilitychange', function () { if (document.hidden && S && !S.settling && S.id !== null) release(null); });
  zone.addEventListener('lostpointercapture', function (e) { if (e.target === zone && S && !S.settling && e.pointerId === S.id) release(e); });
  zone.addEventListener('click', function (e) {
    if (performance.now() - lastDragEnd < 400) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  zone.addEventListener('dragstart', function (e) { e.preventDefault(); });

  function go(dir) {
    finishNow();
    if (S || !canGo(dir)) return;
    if (!spMotionMs('--sp-dur-settle', 250)) { try { cfg.nav(dir); } catch (e) { } return; }
    begin(null);
    prepare(dir);
    place(0);
    void slide.offsetWidth;
    settle(true, 0);
  }
  SP_SWIPES[name] = { go: go };
}
window.spSwipeGo = function (name, dir) {
  var s = SP_SWIPES[name];
  if (s) s.go(dir);
};
(function spSwipeInit() {
  spSwipeSetup('cal',    { clip: 'pch-cal-card', slide: 'pch-cal-grid', prev: 'pch-cal-prev', next: 'pch-cal-next', nav: function (d) { return window.pchCalNav(d); } });
  spSwipeSetup('muhurt', { clip: 'pch-muhurt-card', slide: 'pch-muhurt-dates-list', prev: 'pch-muhurt-prev', next: 'pch-muhurt-next', nav: function (d) { return window.pchMuhurtNav(d); } });
  spSwipeSetup('vrat',   { clip: 'vrat-swipe', slide: 'vrat-full-list', prev: 'vrat-month-prev', next: 'vrat-month-next', nav: function (d) { return window.pchVratNav(d); } });
  spSwipeSetup('hol',    { clip: 'hol-swipe', slide: 'hol-full-list', prev: 'hol-month-prev', next: 'hol-month-next', nav: function (d) { return window.pchHolNav(d); } });
  spSwipeSetup('chogh',  { clip: 'chogh-swipe', slide: 'chogh-swipe-slide', prev: 'chogh-date-prev', next: 'chogh-date-next', nav: function (d) { return window.pchChoghDateNav(d); } });
  spSwipeSetup('hora',   { clip: 'hora-swipe', slide: 'hora-swipe-slide', prev: 'hora-date-prev', next: 'hora-date-next', nav: function (d) { return window.pchHoraDateNav(d); } });
})();
