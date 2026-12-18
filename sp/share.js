/* Simple Panchang — WhatsApp पर दैनिक पंचांग शेयर करना
 * मैसेज हमेशा ब्यावर (राजस्थान) के हिसाब से बनता है, यूज़र ने ऐप में कोई भी स्थान चुना हो।
 * तिथि, नक्षत्र आदि सूर्योदय के समय के होते हैं। ऐप की स्क्रीन पर कुछ नहीं बदलता।
 * यह फ़ाइल astro.js, panchang.js और tyohar.js के बाद लोड होनी चाहिए।
 */
const SP_SHARE_PLACE = { lat: 26.1012, lon: 74.3205, name: 'ब्यावर', state: 'राजस्थान', tz: 330 };
const SP_SHARE_LINK = 'https://samajsneh.com/sp/';

// ब्यावर के लिए PCH को कुछ पल के लिए बदलकर गणना करना, फिर वापस पहले जैसा कर देना।
// पूरा काम एक साथ (synchronous) होता है, इसलिए बीच में ऐप का कोई दूसरा कोड नहीं चलता।
function spShareWithPlace(fn) {
  const saved = Object.assign({}, PCH);
  try {
    PCH.lat = SP_SHARE_PLACE.lat; PCH.lon = SP_SHARE_PLACE.lon;
    PCH.name = SP_SHARE_PLACE.name; PCH.place = SP_SHARE_PLACE.name; PCH.state = SP_SHARE_PLACE.state;
    PCH.tzOffsetMin = SP_SHARE_PLACE.tz; PCH.iana = 'Asia/Kolkata';
    return fn();
  } finally {
    Object.keys(PCH).forEach(function (k) { if (!(k in saved)) delete PCH[k]; });
    Object.assign(PCH, saved);
  }
}

function spShareT(d) { return fmtTime(d, SP_SHARE_PLACE.tz); }
// "8:36 से 9:55 AM" — दोनों AM/PM एक जैसे हों तो एक ही बार लिखना, ताकि लाइन छोटी रहे
let spShareDay0 = null; // सूर्योदय वाले दिन की संख्या, अगले दिन के समय पर "(कल)" लगाने के लिए
function spShareKal(d) { return (spShareDay0 !== null && pchLocalDayNo(d, SP_SHARE_PLACE.tz) > spShareDay0) ? ' (कल)' : ''; }
function spShareRange(a, b) {
  const x = spShareT(a), y = spShareT(b), ka = spShareKal(a), kb = spShareKal(b);
  if (!ka && x.slice(-2) === y.slice(-2)) return x.slice(0, -3) + ' से ' + y + kb;
  return x + ka + ' से ' + y + kb;
}
function spShareTak(jd, ref) { return jd ? pchTakText(toDate(jd), ref, SP_SHARE_PLACE.tz) : ''; }

function spShareFestivals(y, m, d) {
  try {
    const prev = new Date(Date.UTC(y, m, d - 1));
    const list = pchBuildVratTyoharList(3, { y: prev.getUTCFullYear(), m: prev.getUTCMonth(), d: prev.getUTCDate() });
    const hit = list.filter(function (ev) {
      return ev.dateObj.getUTCFullYear() === y && ev.dateObj.getUTCMonth() === m && ev.dateObj.getUTCDate() === d;
    })[0];
    return hit && hit.label ? hit.label : '';
  } catch (e) { console.error('share festivals', e); return ''; }
}

function spShareProfileName() {
  try {
    const p = pchGetProfile();
    return ((p.firstName || '') + ' ' + (p.lastName || '')).replace(/[*_~`]/g, '').replace(/\s+/g, ' ').trim();
  } catch (e) { return ''; }
}

function spBuildShareMessage() {
  return spShareWithPlace(function () {
    const tz = SP_SHARE_PLACE.tz;
    const base = PCH.customDateTime ? new Date(PCH.customDateTime) : new Date();
    const loc = new Date(base.getTime() + tz * 60000);
    const y = loc.getUTCFullYear(), m = loc.getUTCMonth(), d = loc.getUTCDate();
    const nowLoc = new Date(Date.now() + tz * 60000);
    const isToday = nowLoc.getUTCFullYear() === y && nowLoc.getUTCMonth() === m && nowLoc.getUTCDate() === d;

    const sunAt = function (yy, mm, dd) {
      const r = pchApproxSunriseSetMin(yy, mm, dd, tz), b = Date.UTC(yy, mm, dd);
      return { rise: new Date(b + (r.rise - tz) * 60000), set: new Date(b + (r.set - tz) * 60000) };
    };
    const today = sunAt(y, m, d), next = sunAt(y, m, d + 1), prev = sunAt(y, m, d - 1);
    const sunrise = today.rise, sunset = today.set, nextSunrise = next.rise;
    const wd = new Date(Date.UTC(y, m, d)).getUTCDay();
    spShareDay0 = pchLocalDayNo(sunrise, tz);

    const jd = julianDay(sunrise);
    const lon = sunMoonLongitudes(jd);
    const tithi = getTithi(lon.sun, lon.moon);
    const masa = getPurnimantMasa(jd, tithi.index);
    let samvat;
    try { samvat = vikramSamvatAt(jd); } catch (e) { samvat = vikramSamvat(sunrise); }
    const moonRS = findMoonRiseSet(localMidnightJD(sunrise, tz), SP_SHARE_PLACE.lat, SP_SHARE_PLACE.lon);

    const L = [];
    const add = function () { for (let i = 0; i < arguments.length; i++) L.push(arguments[i]); };

    add('🌞🚩 ।। ॐ ।। 🚩🌞', '🕉️ ।। श्री गणेशाय नमः ।। 🕉️', '🙏 सुप्रभातम् 🙏', '');
    add(isToday ? '🌐 आज का पंचांग 🌐' : '🌐 पंचांग 🌐');
    add('📅 ' + d + ' ' + MONTH_NAMES_HI[m] + ' ' + y);
    add('🔔 वार: ' + WEEKDAY_NAMES[wd]);
    add('🌕 तिथि: ' + tithi.name, '    (' + spShareTak(findNextTransition(jd, tithiIndexAt), sunrise) + ')');
    add('🌙 पक्ष: ' + tithi.paksha.replace(/\s*पक्ष$/, ''));
    add('🗓️ मास: ' + masa);
    add('⭐ नक्षत्र: ' + getNakshatra(lon.moon, jd), '    (' + spShareTak(findNextTransition(jd, nakshatraIndexAt), sunrise) + ')');
    add('🔱 योग: ' + getYoga(lon.sun, lon.moon, jd));
    add('🪔 करण: ' + getKarana(lon.sun, lon.moon));
    add('🌜 चंद्र राशि: ' + getChandraRashi(lon.moon, jd));
    add('☀️ सूर्य राशि: ' + getSuryaRashi(lon.sun, jd));
    add('🍂 ऋतु: ' + getDrikRitu(jd).replace(/\s*ऋतु$/, ''));
    add('🧭 अयन: ' + getAyan(jd), '');

    add('🌅 सूर्योदय: ' + spShareT(sunrise));
    add('🌇 सूर्यास्त: ' + spShareT(sunset));
    if (moonRS && moonRS.riseJD) add('🌙 चंद्रोदय: ' + spShareT(toDate(moonRS.riseJD)));
    add('');

    add('📜 संवत',
      '• विक्रम संवत: ' + samvat,
      '• शक संवत: ' + (samvat - 135),
      '• कलियुगाब्द: ' + (samvat + 3044),
      '• वीर संवत: ' + (samvat + 470),
      '• बुद्ध संवत: ' + (samvat + 487), '');

    const brahma = brahmaMuhurtWindow(sunrise), abhijit = abhijitWindow(sunrise, sunset);
    const vy = getVaraYogas(sunrise, nextSunrise, wd);
    add('✅ शुभ मुहूर्त',
      '• ब्रह्म मुहूर्त:', '   ' + spShareRange(brahma.start, brahma.end),
      '• अभिजित मुहूर्त:', '   ' + spShareRange(abhijit.start, abhijit.end));
    if (vy.sarvartha) add('• सर्वार्थ सिद्धि योग:', '   ' + spShareRange(vy.sarvartha.start, vy.sarvartha.end));
    if (vy.amrit) add('• अमृत सिद्धि योग:', '   ' + spShareRange(vy.amrit.start, vy.amrit.end));
    if (vy.pushya) add('• ' + vy.pushyaLabel + ':', '   ' + spShareRange(vy.pushya.start, vy.pushya.end));
    add('');

    const rahu = kaalWindow(sunrise, sunset, wd, RAHU_SLOT);
    const yama = kaalWindow(sunrise, sunset, wd, YAMA_SLOT);
    const gulika = kaalWindow(sunrise, sunset, wd, GULIKA_SLOT);
    const bhadra = findBhadraKaalToday(julianDay(new Date(Date.UTC(y, m, d) - tz * 60000)));
    add('⛔ अशुभ काल', '(शुभ कार्य वर्जित)',
      '• राहु काल:', '   ' + spShareRange(rahu.start, rahu.end),
      '• यमगंड:', '   ' + spShareRange(yama.start, yama.end),
      '• गुलिक काल:', '   ' + spShareRange(gulika.start, gulika.end));
    if (bhadra) add('• भद्रा:', '   ' + spShareRange(bhadra.start, bhadra.end));
    add('');

    const ch = buildChoghadiya(sunrise, sunset, nextSunrise, wd, prev.set).dayRows;
    add('🕰️ चौघड़िया (सूर्योदय से)',
      '• ' + ch[0].name + ': ' + spShareRange(ch[0].start, ch[0].end),
      '• ' + ch[1].name + ': ' + spShareRange(ch[1].start, ch[1].end), '');
    const hr = buildHora(sunrise, sunset, nextSunrise, wd, prev.set).dayRows;
    add('🪐 होरा (सूर्योदय से)',
      '• ' + hr[0].planet + ': ' + spShareRange(hr[0].start, hr[0].end),
      '• ' + hr[1].planet + ': ' + spShareRange(hr[1].start, hr[1].end), '');

    add('🚫 दिशा शूल: ' + getDishaShool(wd));
    // पंचक / विंचुडो: सूर्योदय पर चल रहा हो या अगले सूर्योदय से पहले शुरू हो, तभी लाइन आएगी
    const jdNext = julianDay(nextSunrise);
    const flag = function (label, test) {
      if (test(jd) === 1) {
        const end = findNextTransitionSlow(jd, test, 40);
        add('⚠️ ' + label + ': है' + (end ? ' (' + spShareTak(end, sunrise) + ')' : ''));
      } else {
        const start = findNextTransitionSlow(jd, test, 2);
        if (start && start < jdNext) add('⚠️ ' + label + ': ' + spShareT(toDate(start)) + ' से');
      }
    };
    flag('पंचक', function (j) { const r = chandraRashiIndexAt(j); return (r === 10 || r === 11) ? 1 : 0; });
    flag('विंचुडो', function (j) { return chandraRashiIndexAt(j) === 7 ? 1 : 0; });
    add('');

    const fest = spShareFestivals(y, m, d);
    if (fest) {
      add('🎉 व्रत-त्योहार');
      fest.split(/,\s*/).filter(Boolean).forEach(function (f) { add('• ' + f); });
      add('');
    }

    add('📍 स्थान: ' + SP_SHARE_PLACE.name + ' (' + SP_SHARE_PLACE.state + ')', '');
    add('🌻 ।। आपका दिन मंगलमय हो ।। 🌻', '🙏 • जय श्री कृष्ण • 🙏');

    const name = spShareProfileName();
    if (name) add('', '*' + name + '*');
    add('', '📲 आप भी ऐसा ही पंचांग मैसेज', 'बनाएं यहाँ से:', SP_SHARE_LINK);
    return L.join('\n');
  });
}

function spShareNote(text) {
  const el = document.getElementById('sp-share-note');
  if (!el) return;
  el.textContent = text;
  clearTimeout(spShareNote._t);
  spShareNote._t = setTimeout(function () { el.textContent = ''; }, 4000);
}

function spShareGetText() {
  try { return spBuildShareMessage(); }
  catch (e) { console.error('share message failed', e); spShareNote('मैसेज नहीं बन सका, कृपया दोबारा कोशिश करें।'); return ''; }
}

function spShareWhatsApp() {
  const text = spShareGetText();
  if (!text) return;
  const a = document.createElement('a');
  a.href = 'https://wa.me/?text=' + encodeURIComponent(text);
  a.target = '_blank';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function spShareCopy() {
  const text = spShareGetText();
  if (!text) return;
  const done = function () { spShareNote('मैसेज कॉपी हो गया, अब WhatsApp में पेस्ट करें।'); };
  const legacy = function () {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { }
    ta.remove();
    if (ok) done(); else spShareNote('कॉपी नहीं हो सका।');
  };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, legacy);
  else legacy();
}
