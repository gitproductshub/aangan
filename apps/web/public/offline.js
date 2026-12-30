// Texts of the three languages (this page is kept on the phone, so it cannot use the site's language files).
var T = {
  en: ['No internet', 'Check your connection and try again.', 'Try again', 'You can look at these now', 'As it was on {d}. To call or to save it you need internet.', 'Back', 'Saved', 'Recently viewed', 'Photo {n}'],
  hi: ['इंटरनेट नहीं है', 'कनेक्शन देखें और फिर कोशिश करें।', 'फिर कोशिश करें', 'ये आप अभी देख सकते हैं', '{d} को जैसी थी। कॉल या सेव करने के लिए इंटरनेट चाहिए।', 'वापस', 'सेव की हुई', 'हाल में देखी', 'फ़ोटो {n}'],
  gu: ['ઇન્ટરનેટ નથી', 'કનેક્શન તપાસો અને ફરી પ્રયત્ન કરો.', 'ફરી પ્રયત્ન કરો', 'આ તમે અત્યારે જોઈ શકો છો', '{d} ના રોજ જેવી હતી. કૉલ કે સેવ કરવા ઇન્ટરનેટ જોઈએ.', 'પાછા', 'સેવ કરેલી', 'હમણાં જોયેલી', 'ફોટો {n}']
};
function cookie(name) {
  var parts = document.cookie.split('; ');
  for (var i = 0; i < parts.length; i++) {
    if (parts[i].indexOf(name + '=') === 0) return parts[i].slice(name.length + 1);
  }
  return '';
}
var root = document.documentElement;
var lang = cookie('aangan_lang'); if (!Object.prototype.hasOwnProperty.call(T, lang)) lang = 'en';
var theme = cookie('aangan_theme'); if (theme === 'light' || theme === 'dark') root.setAttribute('data-theme', theme);
var size = cookie('aangan_text'); if (size === 'large' || size === 'xlarge') root.setAttribute('data-text', size);
// Name and colours of the branding, left here by the last page (apps/web/src/components/KeptLook.tsx).
try {
  var brand = JSON.parse(localStorage.getItem('aangan-look') || 'null');
  if (brand) {
    document.title = String(brand.name);
    var dark = theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    var colors = brand[dark ? 'dark' : 'light'] || {};
    ['brand', 'on', 'soft', 'teal'].forEach(function (name) { if (colors[name]) root.style.setProperty('--' + name, colors[name]); });
  }
} catch { /* ours */ }
root.lang = lang;
var t = T[lang];
function by(id) { return document.getElementById(id); }
by('t').textContent = t[0];
by('s').textContent = t[1];
by('b').textContent = t[2];
by('b').addEventListener('click', function () { location.reload(); });

// The properties this phone has kept (apps/web/src/lib/kept.ts): a list, and one of them after a tap. Only text and small photos.
var KEPT = 'aangan-kept';
var DAYS_MS = 30 * 24 * 3600000;
var kept = [];
function make(tag, name, text) {
  var el = document.createElement(tag);
  if (name) el.className = name;
  if (text) el.textContent = text;
  return el;
}
function two(n) { return (n < 10 ? '0' : '') + n; }
function day(at) { var d = new Date(at); return two(d.getDate()) + '/' + two(d.getMonth() + 1) + '/' + d.getFullYear(); }
function photo(id, n, alt) {
  var img = make('img');
  img.alt = alt;
  caches.open(KEPT).then(function (cache) { return cache.match('/kept/' + id + '/' + n); }).then(function (res) { return res ? res.blob() : null; }).then(function (blob) {
    if (blob) img.src = URL.createObjectURL(blob);
  }, function () {});
  return img;
}
function lines(title, items) {
  if (items.length === 0) return;
  var box = make('section');
  box.appendChild(make('h2', '', title));
  var list = make('ul', 'lines');
  items.forEach(function (one) {
    var row = make('a', 'line');
    row.href = '#' + one.id;
    var shot = make('span', 'shot');
    if (one.photos > 0) shot.appendChild(photo(one.id, 0, ''));
    var words = make('span', 'words');
    words.appendChild(make('b', '', one.price));
    words.appendChild(make('span', '', one.title));
    words.appendChild(make('small', '', one.place));
    row.appendChild(shot);
    row.appendChild(words);
    row.appendChild(make('i', 'go', '\u203a'));
    var li = make('li');
    li.appendChild(row);
    list.appendChild(li);
  });
  box.appendChild(list);
  by('list').appendChild(box);
}
function wanted() {
  var id = location.hash.slice(1) || (/^\/app\/find\/([0-9a-f-]{36})$/.exec(location.pathname) || [])[1];
  return kept.filter(function (one) { return one.id === id; })[0];
}
function show() {
  var one = wanted();
  by('list').textContent = '';
  by('one').textContent = '';
  by('none').hidden = Boolean(one);
  if (!one) {
    if (kept.length > 0) by('list').appendChild(make('p', 'now', t[3]));
    lines(t[6], kept.filter(function (k) { return k.saved; }));
    lines(t[7], kept.filter(function (k) { return !k.saved; }));
    return;
  }
  var box = by('one');
  var back = make('button', 'back', '\u2039 ' + t[5]);
  back.type = 'button';
  back.addEventListener('click', function () {
    if (location.hash) history.back();
    else location.assign('/app/saved');
  });
  box.appendChild(back);
  var card = make('article');
  if (one.photos > 0) {
    var shots = make('div', 'shots');
    for (var n = 0; n < one.photos; n++) shots.appendChild(photo(one.id, n, t[8].replace('{n}', n + 1)));
    card.appendChild(shots);
  }
  var body = make('div', 'body');
  if (one.state) body.appendChild(make('p', 'state', one.state));
  body.appendChild(make('h1', '', one.title));
  body.appendChild(make('p', '', one.place));
  body.appendChild(make('p', 'price', one.price));
  body.appendChild(make('p', 'asof', t[0] + (lang === 'hi' ? '। ' : '. ') + t[4].replace('{d}', day(one.at))));
  var facts = make('dl');
  one.facts.forEach(function (f) {
    var row = make('div');
    row.appendChild(make('dt', '', f[0]));
    row.appendChild(make('dd', '', f[1]));
    facts.appendChild(row);
  });
  body.appendChild(facts);
  if (one.words) body.appendChild(make('p', 'text', one.words));
  card.appendChild(body);
  box.appendChild(card);
  scrollTo(0, 0);
}
function look() {
  if (!('caches' in window)) return;
  caches.has(KEPT).then(function (yes) { return yes ? caches.open(KEPT).then(function (cache) { return cache.match('/kept/list'); }) : null; }).then(function (res) { return res ? res.json() : null; }).then(function (list) {
    kept = ((list && list.items) || []).filter(function (one) { return Date.now() - one.at < DAYS_MS; });
    show();
  }, function () {});
}
look();
addEventListener('hashchange', show);

// Opens the wanted page by itself once our site really answers. The browser's "online" event alone comes too early on many
// phones (the connection is not ready yet), so it also looks every 3 seconds. The property that is being read opens as its real page.
function lookAgain() {
  if (location.pathname === '/offline.html') return;
  fetch('/app-version', { cache: 'no-store' }).then(function (r) {
    if (!r.ok) return;
    var one = location.hash ? wanted() : null;
    if (one) location.replace('/app/find/' + one.id);
    else location.reload();
  }, function () {});
}
window.addEventListener('online', lookAgain);
setInterval(lookAgain, 3000);
