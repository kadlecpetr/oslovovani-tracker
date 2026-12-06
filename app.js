(function () {
  'use strict';

  /* ========== Konstanty ========== */
  var KEY = 'oslovovani-tracker/data';
  var SCHEMA = 1;
  var STAVY = ['Nový', 'Osloveno', 'Odpověděl', 'Schůzka', 'Nabídka', 'Vyhráno', 'Prohráno', 'Nezájem'];
  var UZAVRENE = ['Vyhráno', 'Prohráno', 'Nezájem'];
  var ODPOVEDELI = ['Odpověděl', 'Schůzka', 'Nabídka', 'Vyhráno'];
  var KANALY = { email: 'E-mail', telefon: 'Telefon', linkedin: 'LinkedIn', osobne: 'Osobně', sms: 'SMS' };
  var SMERY = { odchozi: 'Odchozí', prichozi: 'Příchozí' };
  var POLE = ['firma', 'ico', 'jmeno', 'role', 'email', 'telefon', 'web', 'obor', 'mesto', 'zdroj', 'poznamka'];
  var POLE_LABEL = { firma: 'Firma', ico: 'IČO', jmeno: 'Jméno kontaktu', role: 'Role', email: 'E-mail', telefon: 'Telefon', web: 'Web', obor: 'Obor', mesto: 'Město', zdroj: 'Zdroj', poznamka: 'Poznámka' };
  var MAXLEN = { firma: 200, ico: 20, jmeno: 200, role: 200, email: 254, telefon: 50, web: 300, obor: 200, mesto: 200, zdroj: 200, poznamka: 5000 };
  var EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

  /* ========== Pomocné funkce ========== */
  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return iso(new Date()); }
  function parseISO(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(s, n) { var d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); }
  function diffDays(a, b) { return Math.round((parseISO(a) - parseISO(b)) / 86400000); }
  function mondayOf(s) { var d = parseISO(s); var w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return iso(d); }
  function validDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var d = parseISO(s); return iso(d) === s;
  }
  function fmtDate(s) { if (!validDate(s)) return ''; var p = s.split('-'); return +p[2] + '. ' + +p[1] + '. ' + p[0]; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function str(v, max) { return (v == null ? '' : String(v)).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max); }
  function deacc(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function safeUrl(u) { try { var x = new URL(u); return (x.protocol === 'http:' || x.protocol === 'https:') ? x.href : null; } catch (e) { return null; } }
  function normWeb(w) { w = str(w, 300); if (!w) return ''; return /^[a-z][a-z0-9+.-]*:/i.test(w) ? w : 'https://' + w; }
  function plural(n, a, b, c) { return n === 1 ? a : (n >= 2 && n <= 4 ? b : c); }

  // DOM helper – vše přes textContent / setAttribute, nikdy innerHTML
  function h(tag, props) {
    var e = document.createElement(tag);
    props = props || {};
    Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (v == null || v === false) return;
      if (k === 'class') e.className = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else if (k === 'value' || k === 'checked' || k === 'selected') e[k] = v;
      else if (k === 'text') e.textContent = v;
      else e.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) add(e, arguments[i]);
    return e;
  }
  function add(e, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { add(e, x); });
    else e.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
  }
  var SVGNS = 'http://www.w3.org/2000/svg';
  function s(tag, attrs, text) {
    var e = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    for (var i = 3; i < arguments.length; i++) e.appendChild(arguments[i]);
    return e;
  }
  function clear(e) { while (e.firstChild) e.removeChild(e.firstChild); }

  var toastTimer;
  function toast(msg, err) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.className = 'toast show' + (err ? ' err' : '');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.className = 'toast'; }, 3500);
  }

  /* ========== Sanitizace a validace ========== */
  function sanitizeEntry(r) {
    if (!r || typeof r !== 'object') return null;
    if (!validDate(r.datum)) return null;
    return {
      id: /^[\w-]{1,40}$/.test(r.id || '') ? r.id : uid(),
      datum: r.datum,
      kanal: KANALY[r.kanal] ? r.kanal : 'email',
      smer: SMERY[r.smer] ? r.smer : 'odchozi',
      zaznam: str(r.zaznam, 3000),
      vysledek: str(r.vysledek, 200)
    };
  }
  function parseTags(v) {
    var arr = Array.isArray(v) ? v : String(v == null ? '' : v).split(/[;,]/);
    var out = [];
    arr.forEach(function (t) {
      t = str(t, 30);
      if (t && out.map(deacc).indexOf(deacc(t)) < 0 && out.length < 20) out.push(t);
    });
    return out;
  }
  // vrací kontakt, nebo null; chyby (varování) přidá do errs
  function sanitizeContact(r, errs) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) { if (errs) errs.push('není objekt'); return null; }
    var c = { id: /^[\w-]{1,40}$/.test(r.id || '') ? r.id : uid() };
    POLE.forEach(function (k) { c[k] = str(r[k], MAXLEN[k]); });
    c.ico = c.ico.replace(/\s+/g, '');
    if (c.ico && !/^\d{1,8}$/.test(c.ico)) { if (errs) errs.push('neplatné IČO „' + c.ico + '“'); return null; }
    if (c.ico) c.ico = c.ico.padStart(8, '0');
    c.web = normWeb(c.web);
    if (c.email && !EMAIL_RE.test(c.email)) { if (errs) errs.push('neplatný e-mail „' + c.email + '“'); return null; }
    if (!c.firma && !c.jmeno) { if (errs) errs.push('chybí firma i jméno'); return null; }
    c.stitky = parseTags(r.stitky);
    c.stav = STAVY.indexOf(r.stav) >= 0 ? r.stav : 'Nový';
    c.followDatum = validDate(r.followDatum) ? r.followDatum : '';
    c.followUkol = str(r.followUkol, 300);
    c.historie = (Array.isArray(r.historie) ? r.historie : []).slice(0, 500).map(sanitizeEntry).filter(Boolean);
    c.vytvoreno = validDate(r.vytvoreno) ? r.vytvoreno : today();
    return c;
  }
  function sanitizeTemplate(r) {
    if (!r || typeof r !== 'object') return null;
    var nazev = str(r.nazev, 100); if (!nazev) return null;
    return {
      id: /^[\w-]{1,40}$/.test(r.id || '') ? r.id : uid(),
      nazev: nazev, typ: r.typ === 'telefon' ? 'telefon' : 'email',
      predmet: str(r.predmet, 200), text: String(r.text == null ? '' : r.text).slice(0, 10000)
    };
  }

  /* ========== Stav a úložiště ========== */
  var DEFAULT_TEMPLATES = [
    { id: 'tpl-prvni', nazev: 'První oslovení (e-mail)', typ: 'email', predmet: 'Spolupráce s firmou {firma}',
      text: 'Dobrý den, {jmeno},\n\nnarazil jsem na {firma} a rád bych se krátce představil. Pomáháme firmám podobného zaměření s [co nabízíte].\n\nMáte tento týden 15 minut na krátký hovor?\n\nS pozdravem\n[Vaše jméno]' },
    { id: 'tpl-follow', nazev: 'Follow-up (e-mail)', typ: 'email', predmet: 'Re: Spolupráce s firmou {firma}',
      text: 'Dobrý den, {jmeno},\n\nnavazuji na svůj předchozí e-mail. Chtěl jsem se zeptat, jestli jste měl(a) možnost se na to podívat.\n\nRád upravím termín nebo formu, jak se vám to hodí.\n\nS pozdravem\n[Vaše jméno]' },
    { id: 'tpl-tel', nazev: 'Telefonát – scénář', typ: 'telefon', predmet: '',
      text: 'Dobrý den, {jmeno}? Tady [Vaše jméno]. Volám kvůli {firma} – máte minutku?\n\n1) Stručně: [co nabízíte]\n2) Otázka: Řešíte u vás [problém]?\n3) Návrh: domluvit krátkou schůzku.\n\nPokud nemá zájem: poděkovat a zeptat se, zda se můžu ozvat za půl roku.' }
  ];
  var state = { contacts: [], templates: [], lastExport: '' };
  var futureSchema = false;

  function fresh() { state = { contacts: [], templates: DEFAULT_TEMPLATES.map(sanitizeTemplate), lastExport: '' }; }
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { toast('Úložiště prohlížeče není dostupné – data se neuloží.', true); }
    if (!raw) { fresh(); return; }
    try {
      var d = JSON.parse(raw);
      if (!d || typeof d !== 'object') throw new Error('bad');
      if (typeof d.schema === 'number' && d.schema > SCHEMA) { futureSchema = true; }
      // migrace: schema 1 je aktuální; do budoucna sem přijdou kroky z verze N na N+1
      state.contacts = (Array.isArray(d.contacts) ? d.contacts : []).map(function (c) { return sanitizeContact(c); }).filter(Boolean);
      state.templates = (Array.isArray(d.templates) ? d.templates : DEFAULT_TEMPLATES).map(sanitizeTemplate).filter(Boolean);
      state.lastExport = validDate(d.lastExport) ? d.lastExport : '';
    } catch (e) {
      try { localStorage.setItem(KEY + '.poskozeno', raw); } catch (e2) { /* nic */ }
      fresh(); toast('Uložená data byla poškozená; kopie je v klíči „' + KEY + '.poskozeno“.', true);
    }
  }
  function save() {
    if (futureSchema) { toast('Data pocházejí z novější verze aplikace – ukládání je vypnuté.', true); return; }
    try {
      localStorage.setItem(KEY, JSON.stringify({ schema: SCHEMA, contacts: state.contacts, templates: state.templates, lastExport: state.lastExport }));
    } catch (e) { toast('Uložení se nepodařilo (plné úložiště?). Udělejte export dat.', true); }
  }
  function byId(id) { return state.contacts.filter(function (c) { return c.id === id; })[0]; }
  function blank() {
    var c = { id: uid(), stitky: [], stav: 'Nový', followDatum: '', followUkol: '', historie: [], vytvoreno: today() };
    POLE.forEach(function (k) { c[k] = ''; }); return c;
  }
  function lastContact(c) {
    var m = ''; c.historie.forEach(function (e) { if (e.datum > m) m = e.datum; }); return m;
  }
  function label(c) { return c.firma || c.jmeno; }

  /* ========== Ukázková data ========== */
  function loadSample() {
    var t = today();
    function e(d, kanal, smer, zaznam, vysledek) { return { id: uid(), datum: addDays(t, d), kanal: kanal, smer: smer, zaznam: zaznam, vysledek: vysledek || '' }; }
    var raw = [
      { firma: 'Pekárna U Nováků s.r.o.', ico: '12345678', jmeno: 'Marie Nováková', role: 'Majitelka', email: 'marie@pekarna-novak.example', telefon: '+420 601 000 001', web: 'pekarna-novak.example', obor: 'Potravinářství', mesto: 'Brno', zdroj: 'Doporučení', stitky: ['ukázka', 'horký lead'], stav: 'Schůzka', followDatum: addDays(t, 0), followUkol: 'Připravit podklady na schůzku',
        historie: [e(-9, 'email', 'odchozi', 'Úvodní e-mail s nabídkou.', 'Bez odpovědi'), e(-5, 'telefon', 'odchozi', 'Zavoláno, domluveno zaslání podkladů.', 'Zájem'), e(-2, 'email', 'prichozi', 'Souhlasí se schůzkou ve čtvrtek.', 'Domluvena schůzka')] },
      { firma: 'Stavby Dvořák a syn', ico: '23456789', jmeno: 'Jan Dvořák', role: 'Jednatel', email: 'jan@dvorak-stavby.example', telefon: '+420 602 000 002', web: 'https://dvorak-stavby.example', obor: 'Stavebnictví', mesto: 'Praha', zdroj: 'LinkedIn', stitky: ['ukázka'], stav: 'Osloveno', followDatum: addDays(t, -3), followUkol: 'Zavolat jako follow-up',
        historie: [e(-8, 'linkedin', 'odchozi', 'Zpráva na LinkedInu.', 'Bez odpovědi')] },
      { firma: 'Kavárna Zrnko', ico: '34567890', jmeno: 'Petra Svobodová', role: 'Provozní', email: 'petra@zrnko.example', telefon: '+420 603 000 003', web: 'zrnko.example', obor: 'Gastronomie', mesto: 'Ostrava', zdroj: 'Veletrh', stitky: ['ukázka', 'malá firma'], stav: 'Odpověděl', followDatum: addDays(t, 2), followUkol: 'Poslat ceník',
        historie: [e(-4, 'email', 'odchozi', 'První oslovení.', ''), e(-1, 'email', 'prichozi', 'Prosí o ceník.', 'Zájem')] },
      { firma: 'Autoservis Kříž', ico: '45678901', jmeno: 'Tomáš Kříž', role: 'Majitel', email: 'tomas@kriz-servis.example', telefon: '+420 604 000 004', web: '', obor: 'Automobilový průmysl', mesto: 'Brno', zdroj: 'Studený e-mail', stitky: ['ukázka'], stav: 'Nový', followDatum: addDays(t, 5), followUkol: 'První oslovení', historie: [] },
      { firma: 'Ateliér Horáková', ico: '56789012', jmeno: 'Eva Horáková', role: 'Architektka', email: 'eva@atelier-horakova.example', telefon: '', web: 'atelier-horakova.example', obor: 'Architektura', mesto: 'Plzeň', zdroj: 'Doporučení', stitky: ['ukázka', 'horký lead'], stav: 'Nabídka', followDatum: addDays(t, -1), followUkol: 'Ozvat se k nabídce',
        historie: [e(-20, 'email', 'odchozi', 'Úvodní e-mail.', ''), e(-17, 'telefon', 'prichozi', 'Zavolala zpět.', 'Zájem'), e(-10, 'osobne', 'odchozi', 'Schůzka v kanceláři.', 'Dobrá'), e(-6, 'email', 'odchozi', 'Odeslána cenová nabídka.', 'Čeká se')] },
      { firma: 'Truhlářství Beneš', ico: '67890123', jmeno: 'Karel Beneš', role: 'Majitel', email: 'karel@benes-truhlarstvi.example', telefon: '+420 606 000 006', web: '', obor: 'Řemesla', mesto: 'Olomouc', zdroj: 'Studený telefonát', stitky: ['ukázka'], stav: 'Nezájem', followDatum: '', followUkol: '',
        historie: [e(-14, 'telefon', 'odchozi', 'Zavoláno, nemá zájem.', 'Odmítl')] }
    ];
    var n = 0;
    raw.forEach(function (r) {
      var c = sanitizeContact(r);
      if (c && !findDup(c)) { state.contacts.push(c); n++; }
    });
    save(); toast('Načteno ukázkových kontaktů: ' + n + '. Smažete je štítkem „ukázka“ nebo v sekci Data.'); render();
  }

  /* ========== Duplicity ========== */
  function findDup(c, list) {
    list = list || state.contacts;
    var em = c.email.toLowerCase();
    for (var i = 0; i < list.length; i++) {
      var x = list[i]; if (x === c) continue;
      if (x.id === c.id) return x;
      if (em && x.email.toLowerCase() === em) return x;
      if (c.ico && x.ico === c.ico) return x;
    }
    return null;
  }

  /* ========== Statistiky ========== */
  function stats() {
    var t = today(), wk = mondayOf(t), mo = t.slice(0, 8) + '01';
    var r = { poStavech: {}, tyden: 0, mesic: 0, osloveno: 0, odpovedelo: 0, vyhrano: 0 };
    STAVY.forEach(function (s) { r.poStavech[s] = 0; });
    state.contacts.forEach(function (c) {
      r.poStavech[c.stav]++;
      var out = false, inn = false;
      c.historie.forEach(function (e) {
        if (e.smer === 'odchozi') { out = true; if (e.datum >= wk && e.datum <= t) r.tyden++; if (e.datum >= mo && e.datum <= t) r.mesic++; } else inn = true;
      });
      var contacted = out || c.stav !== 'Nový';
      if (contacted) {
        r.osloveno++;
        if (inn || ODPOVEDELI.indexOf(c.stav) >= 0) r.odpovedelo++;
        if (c.stav === 'Vyhráno') r.vyhrano++;
      }
    });
    return r;
  }
  function weekly(n) {
    var wk = mondayOf(today()), out = [];
    for (var i = n - 1; i >= 0; i--) out.push({ od: addDays(wk, -7 * i), odch: 0, prich: 0 });
    state.contacts.forEach(function (c) {
      c.historie.forEach(function (e) {
        var m = mondayOf(e.datum);
        out.forEach(function (w) { if (w.od === m) { if (e.smer === 'odchozi') w.odch++; else w.prich++; } });
      });
    });
    return out;
  }
  function pct(a, b) { return b ? Math.round(100 * a / b) + ' %' : '–'; }

  /* ========== Akce nad daty ========== */
  function setStav(c, v) {
    if (STAVY.indexOf(v) < 0 || c.stav === v) return;
    c.stav = v; save(); refreshView();
  }
  function addEntry(c, e) {
    c.historie.push(e);
    var msg = '';
    if (e.smer === 'odchozi' && c.stav === 'Nový') { c.stav = 'Osloveno'; msg = 'Stav změněn na „Osloveno“.'; }
    else if (e.smer === 'prichozi' && (c.stav === 'Nový' || c.stav === 'Osloveno')) { c.stav = 'Odpověděl'; msg = 'Stav změněn na „Odpověděl“.'; }
    return msg;
  }

  /* ========== Router ========== */
  var route = 'panel';
  var currentRefresh = null;
  function refreshView() { if (currentRefresh) currentRefresh(); else render(); }
  function render() {
    var r = (location.hash.replace(/^#\/?/, '') || 'panel').split('?')[0];
    if (['panel', 'kontakty', 'sablony', 'data'].indexOf(r) < 0) r = 'panel';
    route = r; currentRefresh = null;
    document.querySelectorAll('#nav a').forEach(function (a) {
      if (a.dataset.route === r) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    var app = document.getElementById('app'); clear(app);
    var map = { panel: viewPanel, kontakty: viewContacts, sablony: viewTemplates, data: viewData };
    app.appendChild(map[r]());
  }
  window.addEventListener('hashchange', function () { render(); window.scrollTo(0, 0); });

  /* ========== Společné prvky ========== */
  function stavBadge(st) { return h('span', { class: 'badge', 'data-stav': st }, st); }
  function followBadge(c) {
    if (!c.followDatum) return null;
    var d = diffDays(c.followDatum, today());
    var closed = UZAVRENE.indexOf(c.stav) >= 0;
    var cls = 'badge plain', txt = fmtDate(c.followDatum);
    if (!closed && d < 0) { cls += ' over'; txt += ' (po termínu ' + -d + ' ' + plural(-d, 'den', 'dny', 'dní') + ')'; }
    else if (!closed && d === 0) { cls += ' today'; txt = 'Dnes'; }
    return h('span', { class: cls }, txt);
  }
  function tagsEl(c) { return c.stitky.map(function (t) { return h('span', { class: 'tag' }, t); }); }
  function stavSelect(c) {
    var sel = h('select', { 'aria-label': 'Stav: ' + label(c), onchange: function () { setStav(c, sel.value); } },
      STAVY.map(function (s) { return h('option', { value: s, selected: s === c.stav }, s); }));
    return sel;
  }
  function nextStav(c) { var i = STAVY.indexOf(c.stav); return i >= 0 && i < 4 ? STAVY[i + 1] : null; }
  function webLink(c) {
    var u = c.web && safeUrl(c.web);
    return u ? h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, c.web.replace(/^https?:\/\//, '')) : (c.web ? h('span', null, c.web) : null);
  }
  function emptyState() {
    return h('div', { class: 'card empty' },
      h('h2', null, 'Zatím tu nic není'),
      h('p', null, 'Přidejte první kontakt, naimportujte CSV/JSON, nebo si nejdřív vyzkoušejte aplikaci na fiktivních datech.'),
      h('div', { class: 'row', style: 'justify-content:center' },
        h('button', { class: 'primary', onclick: function () { openContact(null); } }, '+ Nový kontakt'),
        h('button', { onclick: loadSample }, 'Načíst ukázková data'),
        h('a', { class: 'btn', href: '#/data', style: 'text-decoration:none;display:inline-flex;align-items:center' }, 'Import dat')));
  }

  /* ========== Panel ========== */
  function viewPanel() {
    var root = h('div');
    currentRefresh = function () { var n = viewPanel(); root.replaceWith(n); root = n; };
    root.appendChild(h('h1', null, 'Panel'));
    var st = stats(), t = today();
    if (futureSchema) root.appendChild(h('div', { class: 'notice' }, 'Data pocházejí z novější verze aplikace. Ukládání je vypnuto, aby nedošlo ke ztrátě dat.'));
    var days = state.lastExport ? diffDays(t, state.lastExport) : null;
    if (state.contacts.length && (days === null || days > 14)) {
      root.appendChild(h('div', { class: 'notice' }, 'Data jsou jen v tomto prohlížeči. ' + (days === null ? 'Zatím jste nezálohovali.' : 'Poslední záloha je z ' + fmtDate(state.lastExport) + '.') + ' ',
        h('a', { href: '#/data' }, 'Exportovat zálohu')));
    }
    if (!state.contacts.length) { root.appendChild(emptyState()); return root; }

    root.appendChild(h('div', { class: 'tiles' }, STAVY.map(function (s) {
      return h('button', { class: 'tile', 'data-stav': s, onclick: function () { ui.stav = s; ui.q = ''; ui.kanal = ui.stitek = ui.mesto = ui.follow = ''; location.hash = '#/kontakty'; }, 'aria-label': s + ': ' + st.poStavech[s] + ' kontaktů' },
        h('b', null, st.poStavech[s]), h('span', null, s));
    })));
    root.appendChild(h('div', { class: 'kpis' },
      kpi(state.contacts.length, 'Kontaktů celkem'), kpi(st.tyden, 'Oslovení tento týden'), kpi(st.mesic, 'Oslovení tento měsíc'),
      kpi(pct(st.odpovedelo, st.osloveno), 'Míra odpovědí'), kpi(pct(st.vyhrano, st.osloveno), 'Konverze (vyhráno)')));

    // follow-upy
    var due = state.contacts.filter(function (c) { return c.followDatum && c.followDatum <= t && UZAVRENE.indexOf(c.stav) < 0; })
      .sort(function (a, b) { return a.followDatum < b.followDatum ? -1 : 1; });
    var soon = state.contacts.filter(function (c) { return c.followDatum && c.followDatum > t && c.followDatum <= addDays(t, 7) && UZAVRENE.indexOf(c.stav) < 0; })
      .sort(function (a, b) { return a.followDatum < b.followDatum ? -1 : 1; });
    root.appendChild(h('div', { class: 'card', style: 'margin-bottom:1rem' },
      h('h2', null, 'Dnes a po termínu (' + due.length + ')'),
      due.length ? h('ul', { class: 'due' }, due.map(function (c) { return dueRow(c, true); })) : h('p', { class: 'muted' }, 'Žádné follow-upy k vyřízení.'),
      soon.length ? [h('h3', { style: 'margin-top:1rem' }, 'Nadcházejících 7 dní (' + soon.length + ')'), h('ul', { class: 'due' }, soon.map(function (c) { return dueRow(c, false); }))] : null));

    // grafy
    var g = h('div', { class: 'grid g2' });
    g.appendChild(h('div', { class: 'card' }, h('h2', null, 'Oslovení po týdnech'), weeklyChart(),
      h('div', { class: 'legend' }, h('span', null, h('i', { style: 'background:var(--c1)' }), 'Odchozí'), h('span', null, h('i', { style: 'background:var(--c2)' }), 'Příchozí'))));
    g.appendChild(h('div', { class: 'card' }, h('h2', null, 'Kontakty podle stavu'), stavChart(st)));
    root.appendChild(g);
    return root;
  }
  function kpi(v, l) { return h('div', { class: 'kpi' }, h('b', null, v), h('span', null, l)); }
  function dueRow(c, over) {
    var late = over && c.followDatum < today();
    return h('li', { class: late ? 'over-row' : '' },
      h('div', { class: 'grow' }, h('button', { class: 'link', onclick: function () { openContact(c.id); } }, label(c)),
        h('div', { class: 'sub' }, (c.followUkol || 'Follow-up') + (c.jmeno && c.firma ? ' · ' + c.jmeno : ''))),
      followBadge(c) || h('span', { class: 'badge plain' }, fmtDate(c.followDatum)), stavBadge(c.stav),
      h('button', { class: 'small', onclick: function () { c.followDatum = ''; c.followUkol = ''; save(); refreshView(); toast('Hotovo – follow-up odstraněn.'); } }, 'Hotovo'),
      over ? h('button', { class: 'small', onclick: function () { c.followDatum = addDays(today(), 1); save(); refreshView(); } }, 'Odložit na zítra') : null);
  }
  function weeklyChart() {
    var data = weekly(8), W = 480, H = 200, L = 28, B = 28, T = 14;
    var max = Math.max(1, Math.max.apply(null, data.map(function (d) { return Math.max(d.odch, d.prich); })));
    var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart', role: 'img', width: '100%',
      'aria-label': 'Sloupcový graf oslovení po týdnech: ' + data.map(function (d) { return 'týden od ' + fmtDate(d.od) + ' odchozích ' + d.odch + ', příchozích ' + d.prich; }).join('; ') });
    var ph = H - B - T;
    [0, 0.5, 1].forEach(function (f) {
      var y = T + ph * (1 - f);
      svg.appendChild(s('line', { x1: L, x2: W, y1: y, y2: y, class: 'axis' }));
      svg.appendChild(s('text', { x: L - 4, y: y + 4, 'text-anchor': 'end' }, String(Math.round(max * f * 10) / 10)));
    });
    var bw = (W - L) / data.length;
    data.forEach(function (d, i) {
      var x = L + i * bw + bw * 0.12, w = bw * 0.76 / 2;
      [['odch', 'bar1'], ['prich', 'bar2']].forEach(function (p, j) {
        var v = d[p[0]], hh = ph * v / max;
        var r = s('rect', { x: x + j * w, y: T + ph - hh, width: w - 2, height: hh, class: p[1], rx: 2 });
        r.appendChild(s('title', {}, 'Týden od ' + fmtDate(d.od) + ': ' + (j ? 'příchozí ' : 'odchozí ') + v));
        svg.appendChild(r);
        if (v) svg.appendChild(s('text', { x: x + j * w + (w - 2) / 2, y: T + ph - hh - 3, 'text-anchor': 'middle' }, String(v)));
      });
      var p = d.od.split('-');
      svg.appendChild(s('text', { x: L + i * bw + bw / 2, y: H - 10, 'text-anchor': 'middle' }, +p[2] + '. ' + +p[1] + '.'));
    });
    return svg;
  }
  function stavChart(st) {
    var W = 480, rh = 26, H = STAVY.length * rh + 6, L = 80;
    var max = Math.max(1, Math.max.apply(null, STAVY.map(function (x) { return st.poStavech[x]; })));
    var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart', role: 'img', width: '100%',
      'aria-label': 'Počty kontaktů podle stavu: ' + STAVY.map(function (x) { return x + ' ' + st.poStavech[x]; }).join(', ') });
    STAVY.forEach(function (x, i) {
      var y = 3 + i * rh, w = (W - L - 40) * st.poStavech[x] / max;
      svg.appendChild(s('text', { x: L - 8, y: y + 16, 'text-anchor': 'end' }, x));
      svg.appendChild(s('rect', { x: L, y: y + 3, width: Math.max(w, st.poStavech[x] ? 3 : 0), height: rh - 8, rx: 3, fill: 'var(--s-' + deacc(x) + ')' }));
      svg.appendChild(s('text', { x: L + w + 6, y: y + 16 }, String(st.poStavech[x])));
    });
    return svg;
  }

  /* ========== Kontakty ========== */
  var ui = { q: '', stav: '', kanal: '', stitek: '', mesto: '', follow: '', sort: 'firma', view: 'table' };
  try { var sv = localStorage.getItem(KEY + '.view'); if (sv === 'kanban' || sv === 'table') ui.view = sv; } catch (e) { /* nic */ }

  function matches(c) {
    var t = today();
    if (ui.stav && c.stav !== ui.stav) return false;
    if (ui.kanal && !c.historie.some(function (e) { return e.kanal === ui.kanal; })) return false;
    if (ui.stitek && c.stitky.indexOf(ui.stitek) < 0) return false;
    if (ui.mesto && c.mesto !== ui.mesto) return false;
    if (ui.follow) {
      var f = c.followDatum, open = UZAVRENE.indexOf(c.stav) < 0;
      if (ui.follow === 'po' && !(f && f < t && open)) return false;
      if (ui.follow === 'dnes' && !(f && f === t)) return false;
      if (ui.follow === 'tyden' && !(f && f >= t && f <= addDays(t, 7))) return false;
      if (ui.follow === 'ano' && !f) return false;
      if (ui.follow === 'ne' && f) return false;
    }
    if (ui.q) {
      var hay = deacc([c.firma, c.jmeno, c.ico, c.email, c.telefon, c.mesto, c.obor, c.role, c.zdroj, c.poznamka, c.web, c.followUkol, c.stitky.join(' '),
        c.historie.map(function (e) { return e.zaznam + ' ' + e.vysledek; }).join(' ')].join(' '));
      if (!ui.q.split(/\s+/).every(function (w) { return hay.indexOf(deacc(w)) >= 0; })) return false;
    }
    return true;
  }
  function sorter() {
    var cmp = {
      firma: function (a, b) { return label(a).localeCompare(label(b), 'cs'); },
      nove: function (a, b) { return a.vytvoreno < b.vytvoreno ? 1 : a.vytvoreno > b.vytvoreno ? -1 : 0; },
      stav: function (a, b) { return STAVY.indexOf(a.stav) - STAVY.indexOf(b.stav) || label(a).localeCompare(label(b), 'cs'); },
      follow: function (a, b) { return (a.followDatum || '9999') < (b.followDatum || '9999') ? -1 : (a.followDatum || '9999') > (b.followDatum || '9999') ? 1 : 0; },
      posledni: function (a, b) { return lastContact(a) < lastContact(b) ? 1 : lastContact(a) > lastContact(b) ? -1 : 0; }
    };
    return cmp[ui.sort] || cmp.firma;
  }
  function uniq(arr) { var o = []; arr.forEach(function (x) { if (x && o.indexOf(x) < 0) o.push(x); }); return o.sort(function (a, b) { return a.localeCompare(b, 'cs'); }); }

  function viewContacts() {
    var root = h('div');
    root.appendChild(h('div', { class: 'row' }, h('h1', null, 'Kontakty'), h('span', { class: 'spacer' }),
      h('button', { class: 'primary', onclick: function () { openContact(null); } }, '+ Nový kontakt')));
    if (!state.contacts.length) { root.appendChild(emptyState()); return root; }
    var results = h('div', { 'aria-live': 'polite' });
    function sel(name, lab, opts, key) {
      return h('label', { class: 'f' }, h('span', null, lab),
        h('select', { onchange: function (e) { ui[key] = e.target.value; refresh(); } },
          opts.map(function (o) { return h('option', { value: o[0], selected: ui[key] === o[0] }, o[1]); })));
    }
    var tags = uniq([].concat.apply([], state.contacts.map(function (c) { return c.stitky; })));
    var towns = uniq(state.contacts.map(function (c) { return c.mesto; }));
    var bar = h('div', { class: 'toolbar', role: 'search' },
      h('label', { class: 'f search' }, h('span', null, 'Hledat'), h('input', { type: 'search', value: ui.q, placeholder: 'Firma, jméno, e-mail, IČO, poznámka…', oninput: function (e) { ui.q = e.target.value.trim(); refresh(); } })),
      sel('stav', 'Stav', [['', 'Všechny']].concat(STAVY.map(function (x) { return [x, x]; })), 'stav'),
      sel('kanal', 'Kanál', [['', 'Všechny']].concat(Object.keys(KANALY).map(function (k) { return [k, KANALY[k]]; })), 'kanal'),
      sel('stitek', 'Štítek', [['', 'Všechny']].concat(tags.map(function (x) { return [x, x]; })), 'stitek'),
      sel('mesto', 'Město', [['', 'Všechna']].concat(towns.map(function (x) { return [x, x]; })), 'mesto'),
      sel('follow', 'Follow-up', [['', 'Vše'], ['po', 'Po termínu'], ['dnes', 'Dnes'], ['tyden', 'Do 7 dnů'], ['ano', 'Má follow-up'], ['ne', 'Bez follow-upu']], 'follow'),
      sel('sort', 'Řazení', [['firma', 'Firma A–Z'], ['nove', 'Nejnovější'], ['stav', 'Stav'], ['follow', 'Follow-up'], ['posledni', 'Poslední oslovení']], 'sort'),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Zobrazení' },
        ['table', 'kanban'].map(function (v) {
          return h('button', { 'aria-pressed': String(ui.view === v), onclick: function (e) {
            ui.view = v; try { localStorage.setItem(KEY + '.view', v); } catch (x) { /* nic */ }
            bar.querySelectorAll('.seg button').forEach(function (b) { b.setAttribute('aria-pressed', String(b === e.currentTarget)); }); refresh(); } }, v === 'table' ? 'Tabulka' : 'Kanban');
        })),
      h('button', { onclick: function () { ui.q = ui.stav = ui.kanal = ui.stitek = ui.mesto = ui.follow = ''; ui.sort = 'firma'; render(); } }, 'Zrušit filtry'));
    root.appendChild(bar); root.appendChild(results);
    function refresh() {
      clear(results);
      var list = state.contacts.filter(matches).sort(sorter());
      results.appendChild(h('p', { class: 'muted' }, 'Zobrazeno ' + list.length + ' z ' + state.contacts.length));
      if (!list.length) { results.appendChild(h('div', { class: 'card empty' }, 'Žádný kontakt neodpovídá filtrům.')); return; }
      results.appendChild(ui.view === 'table' ? tableView(list) : kanbanView(list));
    }
    currentRefresh = refresh; refresh();
    return root;
  }
  function tableView(list) {
    var thead = h('thead', null, h('tr', null, ['Firma', 'Kontakt', 'Stav', 'Poslední oslovení', 'Další krok', 'Štítky'].map(function (x) { return h('th', { scope: 'col' }, x); })));
    var tbody = h('tbody', null, list.map(function (c) {
      var nx = nextStav(c), lc = lastContact(c);
      return h('tr', null,
        h('td', { class: 'first' }, h('button', { class: 'link', onclick: function () { openContact(c.id); } }, label(c)), h('div', { class: 'sub' }, [c.obor, c.mesto].filter(Boolean).join(' · '))),
        h('td', { 'data-label': 'Kontakt' }, c.firma ? c.jmeno : '', c.role ? h('div', { class: 'sub' }, c.role) : null,
          c.email ? h('div', { class: 'sub' }, h('a', { href: 'mailto:' + encodeURIComponent(c.email).replace('%40', '@') }, c.email)) : null,
          c.telefon ? h('div', { class: 'sub' }, c.telefon) : null),
        h('td', { 'data-label': 'Stav' }, h('div', { class: 'stavcell', 'data-stav': c.stav }, stavSelect(c),
          nx ? h('button', { class: 'small', title: 'Posunout na „' + nx + '“', 'aria-label': 'Posunout ' + label(c) + ' na ' + nx, onclick: function () { setStav(c, nx); } }, '→ ' + nx) : null)),
        h('td', { 'data-label': 'Poslední oslovení' }, lc ? fmtDate(lc) : '–'),
        h('td', { 'data-label': 'Další krok' }, followBadge(c), c.followUkol ? h('div', { class: 'sub' }, c.followUkol) : (c.followDatum ? null : '–')),
        h('td', { 'data-label': 'Štítky' }, tagsEl(c)));
    }));
    return h('div', { class: 'tw' }, h('table', null, thead, tbody));
  }
  function kanbanView(list) {
    var board = h('div', { class: 'kanban' });
    STAVY.forEach(function (st) {
      var items = list.filter(function (c) { return c.stav === st; });
      var col = h('div', { class: 'col', 'data-stav': st, role: 'group', 'aria-label': st },
        h('h3', null, h('span', null, st), h('span', { class: 'muted' }, items.length)));
      col.addEventListener('dragover', function (e) { e.preventDefault(); col.classList.add('over'); });
      col.addEventListener('dragleave', function () { col.classList.remove('over'); });
      col.addEventListener('drop', function (e) {
        e.preventDefault(); col.classList.remove('over');
        var c = byId(e.dataTransfer.getData('text/plain')); if (c) setStav(c, st);
      });
      items.forEach(function (c) {
        var card = h('div', { class: 'kcard', draggable: 'true' },
          h('button', { class: 'link', onclick: function () { openContact(c.id); } }, label(c)),
          c.firma && c.jmeno ? h('div', { class: 'sub' }, c.jmeno) : null,
          c.followDatum ? h('div', null, followBadge(c)) : null,
          h('div', { class: 'row' }, stavSelect(c)));
        card.addEventListener('dragstart', function (e) { e.dataTransfer.setData('text/plain', c.id); });
        col.appendChild(card);
      });
      board.appendChild(col);
    });
    return board;
  }

  /* ========== Detail kontaktu ========== */
  var cur = null, curIsNew = false;
  var dlg = document.getElementById('dlg');
  function openContact(id) {
    var c = id ? byId(id) : null;
    curIsNew = !c; cur = c || blank();
    drawContact(); if (!dlg.open) dlg.showModal();
  }
  function fld(name, lab, type, val, extra) {
    var attrs = Object.assign({ name: name, type: type || 'text', value: val || '', maxlength: MAXLEN[name] || 300 }, extra || {});
    return h('label', { class: 'f' }, h('span', null, lab), h('input', attrs));
  }
  function readForm() {
    var f = document.getElementById('cform'); if (!f) return;
    POLE.forEach(function (k) { if (f.elements[k]) cur[k] = str(f.elements[k].value, MAXLEN[k]); });
    cur.web = normWeb(cur.web);
    cur.ico = cur.ico.replace(/\s+/g, '');
    cur.stitky = parseTags(f.elements.stitky.value);
    cur.followDatum = validDate(f.elements.followDatum.value) ? f.elements.followDatum.value : '';
    cur.followUkol = str(f.elements.followUkol.value, 300);
  }
  function commit() {
    var f = document.getElementById('cform'), fm = f.elements.firma;
    fm.setCustomValidity('');
    readForm();
    if (!cur.firma && !cur.jmeno) { fm.setCustomValidity('Vyplňte firmu nebo jméno kontaktu.'); fm.reportValidity(); return false; }
    if (cur.ico && !/^\d{1,8}$/.test(cur.ico)) { f.elements.ico.setCustomValidity('IČO má mít nejvýše 8 číslic.'); f.elements.ico.reportValidity(); return false; }
    f.elements.ico.setCustomValidity('');
    if (cur.ico) cur.ico = cur.ico.padStart(8, '0');
    if (!f.reportValidity()) return false;
    var dup = findDup(cur);
    if (dup && !confirm('Kontakt se stejným e-mailem nebo IČO už existuje (' + label(dup) + '). Přesto uložit?')) return false;
    if (curIsNew) { state.contacts.push(cur); curIsNew = false; }
    save(); return true;
  }
  function closeContact(saveFirst) {
    if (saveFirst && document.getElementById('cform')) {
      if (curIsNew) { readForm(); if (!cur.firma && !cur.jmeno) { dlg.close(); return; } }
      if (!commit()) return;
    }
    dlg.close();
  }
  dlg.addEventListener('close', function () { cur = null; clear(dlg); refreshView(); });
  dlg.addEventListener('cancel', function (e) { // Esc: existující kontakt uložit, nový zahodit
    if (cur && !curIsNew) { readForm(); save(); }
  });

  function drawContact() {
    clear(dlg);
    var c = cur;
    var form = h('form', { id: 'cform', novalidate: true, onsubmit: function (e) { e.preventDefault(); if (commit()) { toast('Uloženo.'); dlg.close(); } } },
      h('div', { class: 'fgrid' },
        fld('firma', 'Firma', 'text', c.firma, { autocomplete: 'off' }), fld('ico', 'IČO', 'text', c.ico, { inputmode: 'numeric' }),
        fld('jmeno', 'Jméno kontaktu', 'text', c.jmeno), fld('role', 'Role', 'text', c.role),
        fld('email', 'E-mail', 'email', c.email), fld('telefon', 'Telefon', 'tel', c.telefon),
        fld('web', 'Web', 'text', c.web), fld('obor', 'Obor', 'text', c.obor),
        fld('mesto', 'Město', 'text', c.mesto), fld('zdroj', 'Zdroj', 'text', c.zdroj),
        h('label', { class: 'f span2' }, h('span', null, 'Štítky (oddělte čárkou)'),
          h('input', { name: 'stitky', type: 'text', value: c.stitky.join(', '), list: 'taglist', maxlength: '300' })),
        h('label', { class: 'f span2' }, h('span', null, 'Poznámka'), h('textarea', { name: 'poznamka', maxlength: '5000', value: c.poznamka }))),
      h('fieldset', { style: 'margin-top:1rem' }, h('legend', null, 'Další krok (follow-up)'),
        h('div', { class: 'fgrid' },
          h('label', { class: 'f' }, h('span', null, 'Datum'), h('input', { name: 'followDatum', type: 'date', value: c.followDatum })),
          h('label', { class: 'f' }, h('span', null, 'Úkol'), h('input', { name: 'followUkol', type: 'text', value: c.followUkol, maxlength: '300', placeholder: 'např. zavolat, poslat nabídku' }))),
        h('div', { class: 'row', style: 'margin-top:.5rem' }, h('span', { class: 'muted' }, 'Rychle:'),
          [[1, 'zítra'], [3, '+3 dny'], [7, '+1 týden'], [14, '+2 týdny']].map(function (p) {
            return h('button', { type: 'button', class: 'small', onclick: function () { document.getElementById('cform').elements.followDatum.value = addDays(today(), p[0]); } }, p[1]);
          }),
          h('button', { type: 'button', class: 'small', onclick: function () { var f = document.getElementById('cform'); f.elements.followDatum.value = ''; f.elements.followUkol.value = ''; } }, 'Vymazat'))));
    var datalist = h('datalist', { id: 'taglist' }, uniq([].concat.apply([], state.contacts.map(function (x) { return x.stitky; }))).map(function (t) { return h('option', { value: t }); }));

    var chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Stav kontaktu' }, STAVY.map(function (st) {
      return h('button', { type: 'button', 'data-stav': st, 'aria-pressed': String(c.stav === st), onclick: function () { readForm(); c.stav = st; if (!curIsNew) save(); drawContact(); dlg.querySelector('.chips [aria-pressed="true"]').focus(); } }, st);
    }));

    // historie
    var hist = h('ul', { class: 'hist' });
    var list = c.historie.slice().sort(function (a, b) { return a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : 0; });
    if (!list.length) hist.appendChild(h('li', { class: 'muted' }, 'Zatím žádný záznam.'));
    list.forEach(function (e) {
      hist.appendChild(h('li', null,
        h('div', { class: 'grow' },
          h('div', null, h('b', null, fmtDate(e.datum)), ' · ', KANALY[e.kanal], ' · ', h('span', { class: 'badge plain' }, SMERY[e.smer]), e.vysledek ? [' · ', h('em', null, e.vysledek)] : null),
          e.zaznam ? h('div', { class: 'txt' }, e.zaznam) : null),
        h('button', { type: 'button', class: 'small danger', 'aria-label': 'Smazat záznam z ' + fmtDate(e.datum), onclick: function () {
          readForm(); c.historie = c.historie.filter(function (x) { return x.id !== e.id; }); if (!curIsNew) save(); drawContact(); } }, 'Smazat')));
    });
    var hf = h('form', { id: 'hform', onsubmit: function (ev) {
      ev.preventDefault();
      var el = ev.target.elements;
      if (!validDate(el.datum.value)) { el.datum.focus(); return; }
      readForm();
      var msg = addEntry(c, { id: uid(), datum: el.datum.value, kanal: el.kanal.value, smer: el.smer.value, zaznam: str(el.zaznam.value, 3000), vysledek: str(el.vysledek.value, 200) });
      if (!curIsNew) save();
      drawContact(); toast('Záznam přidán. ' + msg);
      dlg.querySelector('#hform [name=zaznam]').focus();
    } },
      h('div', { class: 'fgrid' },
        h('label', { class: 'f' }, h('span', null, 'Datum'), h('input', { name: 'datum', type: 'date', required: true, value: today() })),
        h('label', { class: 'f' }, h('span', null, 'Kanál'), h('select', { name: 'kanal' }, Object.keys(KANALY).map(function (k) { return h('option', { value: k }, KANALY[k]); }))),
        h('label', { class: 'f' }, h('span', null, 'Směr'), h('select', { name: 'smer' }, Object.keys(SMERY).map(function (k) { return h('option', { value: k }, SMERY[k]); }))),
        h('label', { class: 'f' }, h('span', null, 'Výsledek'), h('input', { name: 'vysledek', type: 'text', maxlength: '200', list: 'reslist', placeholder: 'např. Bez odpovědi' })),
        h('label', { class: 'f span2' }, h('span', null, 'Stručný záznam'), h('textarea', { name: 'zaznam', maxlength: '3000', style: 'min-height:60px' }))),
      h('datalist', { id: 'reslist' }, ['Bez odpovědi', 'Zájem', 'Zavolat později', 'Domluvena schůzka', 'Odmítl', 'Čeká se'].map(function (x) { return h('option', { value: x }); })),
      h('div', { style: 'margin-top:.5rem' }, h('button', { class: 'primary', type: 'submit' }, '+ Přidat záznam')));

    dlg.appendChild(h('div', { class: 'dh' }, h('h2', { id: 'dlg-title' }, curIsNew ? 'Nový kontakt' : label(c)),
      h('button', { type: 'button', 'aria-label': 'Zavřít', onclick: function () { closeContact(true); } }, '✕')));
    dlg.appendChild(h('div', { class: 'db' },
      h('div', null, h('h3', null, 'Stav'), chips), form, datalist,
      h('div', null, h('h3', null, 'Historie oslovení'), hf, hist)));
    dlg.appendChild(h('div', { class: 'df' },
      h('button', { class: 'primary', type: 'submit', form: 'cform' }, 'Uložit'),
      h('button', { type: 'button', onclick: function () { closeContact(false); } }, curIsNew ? 'Zahodit' : 'Zavřít'),
      !curIsNew ? h('button', { type: 'button', onclick: function () { tplContact = c.id; readForm(); save(); dlg.close(); location.hash = '#/sablony'; } }, 'Zprávy ze šablon') : null,
      h('span', { class: 'spacer' }),
      !curIsNew ? h('button', { type: 'button', class: 'danger', onclick: function () {
        if (confirm('Opravdu smazat kontakt „' + label(c) + '“ včetně historie?')) {
          state.contacts = state.contacts.filter(function (x) { return x.id !== c.id; }); save(); dlg.close(); toast('Kontakt smazán.'); }
      } }, 'Smazat kontakt') : null));
  }

  /* ========== Šablony ========== */
  var tplId = '', tplContact = '';
  function fillTpl(text, c) {
    return String(text).replace(/\{(jmeno|firma)\}/g, function (m, k) { return c && c[k] ? c[k] : m; });
  }
  function copyText(t) {
    function fallback() {
      var ta = h('textarea', { 'aria-hidden': 'true', style: 'position:fixed;opacity:0' }); ta.value = t; document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) { /* nic */ }
      ta.remove(); toast(ok ? 'Zkopírováno do schránky.' : 'Kopírování se nepodařilo.', !ok);
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(function () { toast('Zkopírováno do schránky.'); }, fallback); else fallback();
  }
  function viewTemplates() {
    var root = h('div');
    root.appendChild(h('h1', null, 'Šablony zpráv'));
    if (!state.templates.some(function (t) { return t.id === tplId; })) tplId = state.templates.length ? state.templates[0].id : '';
    if (tplContact && !byId(tplContact)) tplContact = '';
    var t = state.templates.filter(function (x) { return x.id === tplId; })[0];
    var side = h('div', null,
      h('ul', { class: 'tpl-list' }, state.templates.map(function (x) {
        return h('li', null, h('button', { 'aria-current': String(x.id === tplId), onclick: function () { tplId = x.id; render(); } }, (x.typ === 'telefon' ? '☎ ' : '✉ ') + x.nazev));
      })),
      h('button', { onclick: function () {
        var n = sanitizeTemplate({ nazev: 'Nová šablona', typ: 'email', predmet: '', text: 'Dobrý den, {jmeno},\n\n' }); state.templates.push(n); tplId = n.id; save(); render(); } }, '+ Nová šablona'),
      h('p', { class: 'muted' }, 'Proměnné: {jmeno}, {firma}'));
    var main = h('div', { class: 'grid' });
    if (t) {
      var ed = h('form', { class: 'card', onsubmit: function (e) {
        e.preventDefault(); var f = e.target.elements;
        var n = sanitizeTemplate({ id: t.id, nazev: f.nazev.value, typ: f.typ.value, predmet: f.predmet.value, text: f.text.value });
        if (!n) { f.nazev.focus(); toast('Zadejte název šablony.', true); return; }
        state.templates[state.templates.indexOf(t)] = n; save(); render(); toast('Šablona uložena.');
      } },
        h('h2', null, 'Úprava šablony'),
        h('div', { class: 'fgrid' },
          h('label', { class: 'f' }, h('span', null, 'Název'), h('input', { name: 'nazev', value: t.nazev, required: true, maxlength: '100' })),
          h('label', { class: 'f' }, h('span', null, 'Typ'), h('select', { name: 'typ' }, [['email', 'E-mail'], ['telefon', 'Telefonát']].map(function (o) { return h('option', { value: o[0], selected: o[0] === t.typ }, o[1]); }))),
          h('label', { class: 'f span2' }, h('span', null, 'Předmět (jen e-mail)'), h('input', { name: 'predmet', value: t.predmet, maxlength: '200' })),
          h('label', { class: 'f span2' }, h('span', null, 'Text'), h('textarea', { name: 'text', style: 'min-height:180px', value: t.text }))),
        h('div', { class: 'row', style: 'margin-top:.75rem' }, h('button', { class: 'primary', type: 'submit' }, 'Uložit šablonu'),
          h('button', { type: 'button', class: 'danger', onclick: function () {
            if (confirm('Smazat šablonu „' + t.nazev + '“?')) { state.templates = state.templates.filter(function (x) { return x !== t; }); save(); render(); } } }, 'Smazat')));
      var c = tplContact ? byId(tplContact) : null;
      var outBody = fillTpl(t.text, c), outSubj = fillTpl(t.predmet, c);
      var prev = h('div', { class: 'card' }, h('h2', null, 'Náhled a kopírování'),
        h('label', { class: 'f', style: 'margin-bottom:.75rem' }, h('span', null, 'Dosadit údaje kontaktu'),
          h('select', { onchange: function (e) { tplContact = e.target.value; render(); } },
            [h('option', { value: '' }, '— bez dosazení —')].concat(state.contacts.slice().sort(function (a, b) { return label(a).localeCompare(label(b), 'cs'); })
              .map(function (x) { return h('option', { value: x.id, selected: x.id === tplContact }, label(x) + (x.jmeno && x.firma ? ' (' + x.jmeno + ')' : '')); })))),
        t.typ === 'email' && outSubj ? [h('h3', null, 'Předmět'), h('pre', { class: 'out' }, outSubj)] : null,
        h('h3', { style: 'margin-top:.75rem' }, 'Text'), h('pre', { class: 'out' }, outBody),
        h('div', { class: 'row', style: 'margin-top:.75rem' },
          h('button', { class: 'primary', onclick: function () { copyText(outBody); } }, 'Kopírovat text'),
          t.typ === 'email' && outSubj ? h('button', { onclick: function () { copyText(outSubj); } }, 'Kopírovat předmět') : null,
          c && c.email && t.typ === 'email' ? h('a', { class: 'btn', style: 'text-decoration:none;display:inline-flex;align-items:center',
            href: 'mailto:' + encodeURIComponent(c.email).replace('%40', '@') + '?subject=' + encodeURIComponent(outSubj) + '&body=' + encodeURIComponent(outBody) }, 'Otevřít v e-mailu') : null));
      main.appendChild(prev); main.appendChild(ed);
    } else main.appendChild(h('div', { class: 'card empty' }, 'Žádné šablony. Přidejte první.'));
    root.appendChild(h('div', { class: 'tpl-layout' }, side, main));
    return root;
  }

  /* ========== Import / export ========== */
  var CSV_HEAD = ['Firma', 'IČO', 'Jméno', 'Role', 'E-mail', 'Telefon', 'Web', 'Obor', 'Město', 'Zdroj', 'Poznámka', 'Štítky', 'Stav', 'Další krok (datum)', 'Další krok (úkol)', 'Poslední oslovení'];
  function csvCell(v) {
    v = String(v == null ? '' : v);
    if (/^[=@\t\r]/.test(v) || /^[+-]\D/.test(v)) v = "'" + v; // ochrana proti vkládání vzorců v Excelu
    return /[",;\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function toCSV() {
    var rows = [CSV_HEAD.map(csvCell).join(';')];
    state.contacts.forEach(function (c) {
      rows.push([c.firma, c.ico, c.jmeno, c.role, c.email, c.telefon, c.web, c.obor, c.mesto, c.zdroj, c.poznamka, c.stitky.join(', '), c.stav, c.followDatum, c.followUkol, lastContact(c)].map(csvCell).join(';'));
    });
    return '﻿' + rows.join('\r\n') + '\r\n';
  }
  function download(name, mime, text) {
    var a = h('a', { href: URL.createObjectURL(new Blob([text], { type: mime })), download: name });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function stamp() { return today(); }
  function doExport(kind) {
    if (!state.contacts.length && kind === 'csv') { toast('Není co exportovat.', true); return; }
    if (kind === 'csv') download('kontakty-' + stamp() + '.csv', 'text/csv;charset=utf-8', toCSV());
    else download('oslovovani-zaloha-' + stamp() + '.json', 'application/json', JSON.stringify({ app: 'oslovovani-tracker', schema: SCHEMA, exportedAt: new Date().toISOString(), contacts: state.contacts, templates: state.templates }, null, 2));
    state.lastExport = today(); save(); toast('Export stažen.');
  }
  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    var first = text.split(/\r?\n/)[0] || '';
    var delim = [';', ',', '\t'].map(function (d) { return [d, first.split(d).length]; }).sort(function (a, b) { return b[1] - a[1]; })[0][0];
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; rows.push(row); row = []; }
      else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return x.trim() !== ''; }); });
  }
  var ALIASY = {
    firma: ['firma', 'company', 'nazev', 'nazevfirmy', 'spolecnost'], ico: ['ico', 'ic'], jmeno: ['jmeno', 'kontakt', 'jmenokontaktu', 'name', 'osoba'],
    role: ['role', 'pozice', 'funkce'], email: ['email', 'mail'], telefon: ['telefon', 'tel', 'phone', 'mobil'], web: ['web', 'www', 'url'],
    obor: ['obor', 'odvetvi'], mesto: ['mesto', 'city'], zdroj: ['zdroj', 'source'], poznamka: ['poznamka', 'note', 'notes'],
    stitky: ['stitky', 'tagy', 'tags'], stav: ['stav', 'status'], followDatum: ['dalsikrokdatum', 'dalsikrok', 'followup', 'followupdatum', 'followdatum'],
    followUkol: ['dalsikrokukol', 'ukol', 'followukol', 'followupukol']
  };
  function csvToRaw(rows) {
    var head = rows[0].map(function (x) { return deacc(x).replace(/[^a-z0-9]/g, ''); });
    var idx = {};
    Object.keys(ALIASY).forEach(function (k) { var i = -1; ALIASY[k].some(function (a) { i = head.indexOf(a); return i >= 0; }); if (i >= 0) idx[k] = i; });
    if (idx.firma == null && idx.jmeno == null) throw new Error('V CSV chybí sloupec „Firma“ nebo „Jméno“.');
    return rows.slice(1).map(function (r) {
      var o = {};
      Object.keys(idx).forEach(function (k) {
        var v = (r[idx[k]] || '').trim();
        if (/^'[=@+-]/.test(v)) v = v.slice(1);
        o[k] = v;
      });
      return o;
    });
  }
  function startImport(file) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { toast('Soubor je příliš velký (limit 10 MB).', true); return; }
    var fr = new FileReader();
    fr.onerror = function () { toast('Soubor se nepodařilo přečíst.', true); };
    fr.onload = function () {
      var raw, tpls = null;
      try {
        var txt = String(fr.result);
        if (/\.json$/i.test(file.name) || /^\s*[\[{]/.test(txt.replace(/^﻿/, ''))) {
          var j = JSON.parse(txt.replace(/^﻿/, ''));
          if (typeof j.schema === 'number' && j.schema > SCHEMA) throw new Error('Záloha je z novější verze aplikace.');
          raw = Array.isArray(j) ? j : j && j.contacts;
          if (!Array.isArray(raw)) throw new Error('JSON neobsahuje pole „contacts“.');
          if (Array.isArray(j.templates)) tpls = j.templates.map(sanitizeTemplate).filter(Boolean);
        } else {
          var rows = parseCSV(txt);
          if (rows.length < 2) throw new Error('CSV neobsahuje žádná data.');
          raw = csvToRaw(rows);
        }
        if (raw.length > 20000) throw new Error('Příliš mnoho záznamů (limit 20 000).');
      } catch (e) { toast('Import selhal: ' + e.message, true); return; }
      var errors = [], good = [];
      raw.forEach(function (r, i) {
        var errs = [], c = sanitizeContact(r, errs);
        if (c) good.push(c); else errors.push('Záznam ' + (i + 1) + ': ' + errs.join(', '));
      });
      showImport(good, errors, tpls, file.name);
    };
    fr.readAsText(file, 'utf-8');
  }
  var dlgImp = document.getElementById('dlg-import');
  function showImport(good, errors, tpls, fname) {
    clear(dlgImp);
    var nw = [], dups = [], seen = [];
    good.forEach(function (c) {
      var d = findDup(c);
      if (!d) d = findDup(c, seen);
      if (d) dups.push([c, d]); else { nw.push(c); seen.push(c); }
    });
    var opt = { replace: false, mode: 'skip' };
    dlgImp.appendChild(h('div', { class: 'dh' }, h('h2', { id: 'imp-title' }, 'Import: ' + fname), h('button', { 'aria-label': 'Zavřít', onclick: function () { dlgImp.close(); } }, '✕')));
    var body = h('div', { class: 'db' },
      h('p', null, 'Nových kontaktů: ', h('b', null, nw.length), ' · duplicit (shoda e-mailu nebo IČO): ', h('b', null, dups.length), ' · neplatných záznamů: ', h('b', null, errors.length)),
      errors.length ? h('details', null, h('summary', null, 'Zobrazit neplatné záznamy'), h('ul', null, errors.slice(0, 30).map(function (e) { return h('li', null, e); }), errors.length > 30 ? h('li', null, '… a dalších ' + (errors.length - 30)) : null)) : null,
      dups.length ? h('fieldset', null, h('legend', null, 'Duplicity'),
        [['skip', 'Přeskočit (ponechat stávající)'], ['merge', 'Doplnit prázdná pole u stávajících a připojit nové záznamy historie']].map(function (o) {
          return h('label', { style: 'display:block' }, h('input', { type: 'radio', name: 'mode', value: o[0], checked: o[0] === 'skip', style: 'width:auto;min-height:0', onchange: function () { opt.mode = o[0]; } }), ' ' + o[1]);
        })) : null,
      h('label', null, h('input', { type: 'checkbox', style: 'width:auto;min-height:0', onchange: function (e) { opt.replace = e.target.checked; } }), ' Nahradit všechna stávající data (smaže aktuální kontakty)'));
    dlgImp.appendChild(body);
    dlgImp.appendChild(h('div', { class: 'df' },
      h('button', { class: 'primary', disabled: !good.length && !tpls, onclick: function () {
        if (opt.replace) {
          if (!confirm('Opravdu nahradit všechna stávající data (' + state.contacts.length + ' kontaktů)?')) return;
          state.contacts = good.slice(); if (tpls && tpls.length) state.templates = tpls;
          toast('Import: nahrazeno daty ze souboru (' + good.length + ' kontaktů).');
        } else {
          var added = 0, merged = 0;
          nw.forEach(function (c) { state.contacts.push(c); added++; });
          if (opt.mode === 'merge') dups.forEach(function (p) { mergeInto(findDup(p[0]) || p[1], p[0]); merged++; });
          if (tpls) tpls.forEach(function (t) { if (!state.templates.some(function (x) { return x.id === t.id || x.nazev === t.nazev; })) state.templates.push(t); });
          toast('Import hotov: přidáno ' + added + ', sloučeno ' + merged + ', přeskočeno duplicit ' + (opt.mode === 'skip' ? dups.length : 0) + '.');
        }
        save(); dlgImp.close(); render();
      } }, 'Importovat'),
      h('button', { onclick: function () { dlgImp.close(); } }, 'Zrušit')));
    dlgImp.showModal();
  }
  function mergeInto(t, src) {
    POLE.forEach(function (k) { if (!t[k] && src[k]) t[k] = src[k]; });
    src.stitky.forEach(function (x) { if (t.stitky.indexOf(x) < 0 && t.stitky.length < 20) t.stitky.push(x); });
    if (!t.followDatum && src.followDatum) { t.followDatum = src.followDatum; t.followUkol = src.followUkol; }
    var keys = t.historie.map(ek);
    src.historie.forEach(function (e) { if (keys.indexOf(ek(e)) < 0) t.historie.push(e); });
  }
  function ek(e) { return [e.datum, e.kanal, e.smer, e.zaznam].join('|'); }

  function viewData() {
    var root = h('div'), fileIn;
    root.appendChild(h('h1', null, 'Data'));
    root.appendChild(h('div', { class: 'notice' }, 'Všechna data jsou uložena pouze v tomto prohlížeči (localStorage) – nikam se neodesílají. Při smazání dat prohlížeče, v anonymním okně nebo na jiném zařízení je neuvidíte. Pravidelně zálohujte exportem.'));
    var size = 0; try { size = (localStorage.getItem(KEY) || '').length; } catch (e) { /* nic */ }
    fileIn = h('input', { type: 'file', accept: '.csv,.json,text/csv,application/json', class: 'sr', id: 'impfile', onchange: function (e) { startImport(e.target.files[0]); e.target.value = ''; } });
    root.appendChild(h('div', { class: 'grid g2' },
      h('div', { class: 'card' }, h('h2', null, 'Export'),
        h('p', { class: 'muted' }, 'Kontaktů: ' + state.contacts.length + ' · šablon: ' + state.templates.length + ' · velikost dat: ' + Math.round(size / 1024) + ' kB' + (state.lastExport ? ' · poslední export: ' + fmtDate(state.lastExport) : '')),
        h('div', { class: 'row' }, h('button', { class: 'primary', onclick: function () { doExport('json'); } }, 'Záloha JSON (vše včetně historie)'),
          h('button', { onclick: function () { doExport('csv'); } }, 'Export CSV (pro Excel)')),
        h('p', { class: 'muted' }, 'CSV je v UTF-8 s BOM, oddělovač středník; historie oslovení je jen v JSON záloze.')),
      h('div', { class: 'card' }, h('h2', null, 'Import'),
        h('p', { class: 'muted' }, 'Soubor CSV (sloupce např. Firma, IČO, Jméno, E-mail…) nebo JSON záloha. Před importem uvidíte náhled a duplicity (podle e-mailu / IČO).'),
        fileIn, h('label', { for: 'impfile', class: 'btn primary', tabindex: '0', role: 'button', style: 'display:inline-block;cursor:pointer;background:var(--primary);color:var(--primary-t);border-radius:8px;padding:.45rem .8rem;font-weight:600',
          onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileIn.click(); } } }, 'Vybrat soubor…')),
      h('div', { class: 'card' }, h('h2', null, 'Ukázková data'),
        h('p', { class: 'muted' }, 'Přidá několik fiktivních kontaktů (štítek „ukázka“) k vyzkoušení aplikace.'),
        h('button', { onclick: loadSample }, 'Načíst ukázková data'),
        ' ', h('button', { onclick: function () {
          var n = state.contacts.filter(function (c) { return c.stitky.indexOf('ukázka') >= 0; }).length;
          if (!n) { toast('Žádné ukázkové kontakty.'); return; }
          if (confirm('Smazat ' + n + ' kontaktů se štítkem „ukázka“?')) { state.contacts = state.contacts.filter(function (c) { return c.stitky.indexOf('ukázka') < 0; }); save(); render(); toast('Ukázkové kontakty smazány.'); }
        } }, 'Smazat ukázkové')),
      h('div', { class: 'card' }, h('h2', null, 'Nebezpečná zóna'),
        h('p', { class: 'muted' }, 'Trvale smaže všechny kontakty, historii i šablony z tohoto prohlížeče.'),
        h('button', { class: 'danger', onclick: function () {
          if (!confirm('Opravdu smazat VŠECHNA data (' + state.contacts.length + ' kontaktů)? Tuto akci nelze vrátit. Máte zálohu?')) return;
          if (!confirm('Poslední potvrzení: smazat všechna data?')) return;
          fresh(); state.lastExport = ''; futureSchema = false; save(); toast('Všechna data smazána.'); render();
        } }, 'Smazat všechna data'))));
    return root;
  }

  /* ========== Start ========== */
  load();
  render();
})();
