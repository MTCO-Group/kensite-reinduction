/*
 * Kensite Re-induction.
 * A static app: no server, no sign-in, no tracking. Everything the person enters
 * is kept in this browser's localStorage under the key in content/settings.json.
 * All wording comes from the files in content/. Nothing is hard-coded here.
 */
(function () {
  'use strict';

  var C = {};          // content, loaded from content/
  var S = null;        // saved state for this person on this device
  var storageOk = true;
  var lastHash = '#/home';
  var app = document.getElementById('app');

  /* ------------------------------------------------------------------ helpers */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function t(key, vars) {
    var s = C.settings.text[key];
    if (s == null) return '[' + key + ']';
    return s.replace(/\{(\w+)\}/g, function (m, k) { return vars && k in vars ? vars[k] : m; });
  }
  function T(key, vars) { return esc(t(key, vars)); }
  function nowIso() { return new Date().toISOString(); }
  function fmtDate(iso) {
    return iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  }
  function firstKey(o) { return Object.keys(o)[0]; }
  function pct(score, total) { return Math.round((score / total) * 100); }
  function minutesFor(sid) { return C.settings.sections[C.order.indexOf(sid)].minutes || 0; }
  function fmtTime(mins) {
    var h = Math.floor(mins / 60), m = mins % 60;
    if (!h) return t('timeMinutes', { m: m });
    if (!m) return h === 1 ? t('timeOneHour') : t('timeHours', { h: h });
    return h === 1 ? t('timeOneHourMinutes', { m: m }) : t('timeHoursMinutes', { h: h, m: m });
  }
  function totalTimeLine() {
    var total = C.order.reduce(function (n, sid) { return n + minutesFor(sid); }, 0);
    return total ? '<p class="time-total">' + T('totalTime', { time: fmtTime(total) }) + '</p>' : '';
  }

  /* ------------------------------------------------------------------ content */

  function jsonError(path, txt, e) {
    var m = /position (\d+)/.exec(e.message);
    if (m) {
      var pos = +m[1], before = txt.slice(0, pos), line = before.split('\n').length;
      return path + ': the file is not valid JSON near line ' + line + '. ' + e.message;
    }
    return path + ': the file is not valid JSON. ' + e.message;
  }

  function loadJson(path) {
    return fetch(path, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(path + ': could not be loaded (' + r.status + ').');
      return r.text();
    }).then(function (txt) {
      try { return JSON.parse(txt); } catch (e) { throw new Error(jsonError(path, txt, e)); }
    });
  }

  function loadContent() {
    return loadJson('content/settings.json').then(function (settings) {
      C.settings = settings;
      C.order = settings.sections.map(function (s) { return s.id; });
      C.sections = {}; C.quizzes = {};
      var jobs = [];
      C.order.forEach(function (id) {
        jobs.push(loadJson('content/sections/' + id + '.json').then(function (d) { C.sections[id] = d; }));
        jobs.push(loadJson('content/quizzes/' + id + '.json').then(function (d) { C.quizzes[id] = d; }));
      });
      jobs.push(loadJson('content/reflect.json').then(function (d) { C.reflect = d; }));
      jobs.push(loadJson('content/cora.json').then(function (d) { C.cora = d; }));
      jobs.push(loadJson('content/acknowledgements.json').then(function (d) { C.ack = d; }));
      return Promise.allSettled(jobs);
    }).then(function (results) {
      var problems = results.filter(function (r) { return r.status === 'rejected'; })
        .map(function (r) { return r.reason.message; });
      if (!problems.length) problems = validate();
      return problems;
    });
  }

  var BLOCKS = ['eyebrow', 'title', 'heading', 'tagline', 'lede', 'text', 'small', 'statement', 'closing',
    'next', 'attribution', 'footer', 'big', 'stat', 'callout', 'cards', 'grid', 'steps', 'wordSteps',
    'rows', 'table', 'columns', 'flywheel', 'clipLabel', 'clipTitle', 'clipBy', 'clipAsk', 'play'];
  var CARD_PARTS = ['heading', 'text', 'list', 'stat', 'big'];

  /* Checks the content files fit together, so an editing slip shows a clear message. */
  function validate() {
    var p = [];
    C.order.forEach(function (sid) {
      var sec = C.sections[sid], quiz = C.quizzes[sid];
      var f = 'content/sections/' + sid + '.json', qf = 'content/quizzes/' + sid + '.json';
      var ids = {};
      (sec.slides || []).forEach(function (sl, i) {
        if (!sl.id) p.push(f + ': slide ' + (i + 1) + ' has no id.');
        if (ids[sl.id]) p.push(f + ': two slides have the id "' + sl.id + '".');
        ids[sl.id] = true;
        (sl.blocks || []).forEach(function (b) { checkBlock(b, f + ', slide "' + sl.id + '"', p); });
      });
      if (sec.targetSlide && !ids[sec.targetSlide]) p.push(f + ': targetSlide names a slide that is not there: "' + sec.targetSlide + '".');
      if (sec.practicalAfter && !ids[sec.practicalAfter]) p.push(f + ': practicalAfter names a slide that is not there: "' + sec.practicalAfter + '".');
      if (typeof quiz.version !== 'number') p.push(qf + ': version should be a number.');
      if (typeof quiz.passMark !== 'number') p.push(qf + ': passMark should be a number.');
      var ns = {};
      (quiz.questions || []).forEach(function (q, i) {
        var where = qf + ', question ' + (q.n || i + 1);
        if (ns[q.n]) p.push(where + ': two questions have the number ' + q.n + '.');
        ns[q.n] = true;
        if (!ids[q.afterSlide]) p.push(where + ': afterSlide names a slide that is not there: "' + q.afterSlide + '".');
        var keys = Object.keys(q.options || {});
        if (keys.length < 2) p.push(where + ': it needs at least two options.');
        var ans = q.type === 'pickTwo' ? q.answer : [q.answer];
        if (!Array.isArray(ans) || (q.type === 'pickTwo' && ans.length !== 2)) p.push(where + ': a pickTwo question needs two answers, like ["D", "F"].');
        else ans.forEach(function (a) { if (keys.indexOf(a) < 0) p.push(where + ': the answer "' + a + '" is not one of the options.'); });
      });
    });
    var kw = sectionByNumber(C.reflect.section);
    if (!kw) p.push('content/reflect.json: section ' + C.reflect.section + ' is not in the list of sections.');
    else {
      var has = slideIds(kw);
      C.reflect.values.forEach(function (v) {
        [v.before && v.before.showBefore, v.afterClip && v.afterClip.showAfter, v.check && v.check.showAfter, v.lookBack && v.lookBack.showAfter].forEach(function (id) {
          if (id && !has[id]) p.push('content/reflect.json, ' + v.value + ': names a slide that is not there: "' + id + '".');
        });
      });
      if (!has[C.reflect.commitment.showAfter]) p.push('content/reflect.json, commitment: names a slide that is not there.');
    }
    C.cora.tasks.forEach(function (task) {
      if (!C.sections[task.section]) p.push('content/cora.json, task "' + task.id + '": section "' + task.section + '" is not in the list.');
      else if (!slideIds(task.section)[task.showAfter]) p.push('content/cora.json, task "' + task.id + '": names a slide that is not there: "' + task.showAfter + '".');
    });
    C.ack.items.forEach(function (it) {
      if (!C.sections[it.section]) p.push('content/acknowledgements.json, "' + it.id + '": section "' + it.section + '" is not in the list.');
      else if (!slideIds(it.section)[it.showAfter]) p.push('content/acknowledgements.json, "' + it.id + '": names a slide that is not there: "' + it.showAfter + '".');
    });
    return p;
  }

  function checkBlock(b, where, p) {
    var k = firstKey(b || {});
    if (BLOCKS.indexOf(k) < 0) { p.push(where + ': unknown block "' + k + '".'); return; }
    if (k === 'cards' || k === 'grid') b[k].forEach(function (card) {
      (card.content || []).forEach(function (part) {
        if (CARD_PARTS.indexOf(firstKey(part)) < 0) p.push(where + ': unknown card part "' + firstKey(part) + '".');
      });
    });
    if (k === 'columns') b[k].forEach(function (col) { col.forEach(function (x) { checkBlock(x, where, p); }); });
  }

  function sectionByNumber(n) {
    for (var i = 0; i < C.order.length; i++) if (C.sections[C.order[i]].section === n) return C.order[i];
    return null;
  }
  function slideIds(sid) {
    var o = {};
    C.sections[sid].slides.forEach(function (s) { o[s.id] = true; });
    return o;
  }

  /* ------------------------------------------------------------------ saved state */

  /* reflect, tryCora and cora sit outside the attempts, so they are kept on a retake. */
  function blankState() { return { v: 1, details: null, sections: {}, reflect: { before: {}, afterClip: {}, check: {}, lookBack: {}, commitment: {} }, tryCora: {}, cora: {}, ack: {} }; }
  function fillState() {
    var b = blankState();
    Object.keys(b).forEach(function (k) { if (S[k] == null) S[k] = b[k]; });
    Object.keys(b.reflect).forEach(function (k) { if (!S.reflect[k]) S.reflect[k] = {}; });
  }
  function key() { return C.settings.storageKey; }

  function loadState() {
    try {
      localStorage.setItem(key() + ':test', '1');
      localStorage.removeItem(key() + ':test');
    } catch (e) { storageOk = false; }
    try {
      var raw = localStorage.getItem(key());
      S = raw ? JSON.parse(raw) : blankState();
    } catch (e) { S = blankState(); }
    fillState();
  }
  function save() {
    try { localStorage.setItem(key(), JSON.stringify(S)); storageOk = true; }
    catch (e) { storageOk = false; }
  }

  function secState(sid) { return S.sections[sid] || (S.sections[sid] = { attempts: [] }); }
  function openAttempt(sid) {
    var a = secState(sid).attempts, last = a[a.length - 1];
    return last && !last.finishedAt ? last : null;
  }
  function lastFinished(sid) {
    var a = secState(sid).attempts;
    for (var i = a.length - 1; i >= 0; i--) if (a[i].finishedAt) return a[i];
    return null;
  }
  function passedAttempt(sid) {
    return secState(sid).attempts.filter(function (a) { return a.passed; })[0] || null;
  }
  function available(sid) {
    return C.settings.sections[C.order.indexOf(sid)].available !== false;
  }
  function status(sid) {
    var i = C.order.indexOf(sid);
    if (passedAttempt(sid)) return 'passed';
    if (i > 0 && !passedAttempt(C.order[i - 1])) return 'locked';
    if (!available(sid)) return 'coming';
    if (openAttempt(sid)) return 'progress-s';
    if (secState(sid).attempts.length) return 'retake';
    return 'ready';
  }
  function startAttempt(sid) {
    var st = secState(sid);
    var att = { n: st.attempts.length + 1, quizVersion: C.quizzes[sid].version, startedAt: nowIso(), answers: {}, step: 0, furthest: 0 };
    st.attempts.push(att);
    save();
    return att;
  }

  /* ------------------------------------------------------------------ section flow */

  /* Builds the run of screens for a section: each slide, then anything that follows it. */
  function buildFlow(sid) {
    var sec = C.sections[sid], quiz = C.quizzes[sid], steps = [];
    var isKW = C.reflect && C.reflect.section === sec.section;
    var values = isKW ? C.reflect.values : [];
    var tasks = C.cora.tasks.filter(function (x) { return x.section === sid; });
    var firstTask = C.cora.tasks[0] && C.cora.tasks[0].id;
    var reflectNotice = false;
    function notice() { if (!reflectNotice) { steps.push({ type: 'reflectNotice' }); reflectNotice = true; } }

    sec.slides.forEach(function (sl) {
      values.forEach(function (v, i) {
        if (v.before && v.before.showBefore === sl.id) { notice(); steps.push({ type: 'before', value: i }); }
      });
      steps.push({ type: 'slide', slide: sl });
      if (sec.practicalAfter === sl.id) steps.push({ type: 'tryCora' });
      quiz.questions.filter(function (q) { return q.afterSlide === sl.id; })
        .sort(function (a, b) { return a.n - b.n; })
        .forEach(function (q) { steps.push({ type: 'question', q: q }); });
      values.forEach(function (v, i) {
        if (v.afterClip && v.afterClip.showAfter === sl.id) { notice(); steps.push({ type: 'afterClip', value: i }); }
      });
      values.forEach(function (v, i) {
        if (v.check && v.check.showAfter === sl.id) { notice(); steps.push({ type: 'check', value: i }); }
      });
      values.forEach(function (v, i) {
        if (v.lookBack && v.lookBack.showAfter === sl.id) { notice(); steps.push({ type: 'lookBack', value: i }); }
      });
      tasks.filter(function (x) { return x.showAfter === sl.id; }).forEach(function (task) {
        if (task.id === firstTask) steps.push({ type: 'coraNotice' });
        steps.push({ type: 'cora', task: task });
      });
      C.ack.items.filter(function (x) { return x.section === sid && x.showAfter === sl.id; }).forEach(function (it) {
        steps.push({ type: 'ack', item: it });
      });
      if (isKW && C.reflect.commitment.showAfter === sl.id) steps.push({ type: 'commitment' });
    });
    return steps;
  }

  function isCorrect(q, ans) {
    if (q.type === 'pickTwo') {
      return Array.isArray(ans) && ans.length === 2 &&
        ans.slice().sort().join() === q.answer.slice().sort().join();
    }
    return ans === q.answer;
  }

  function stepDone(sid, att, step) {
    if (step.type === 'question') {
      var a = att.answers[step.q.n];
      return step.q.type === 'pickTwo' ? Array.isArray(a) && a.length === 2 : !!a;
    }
    var R = S.reflect, filled = function (s) { return !!(s && String(s).trim()); };
    switch (step.type) {
      case 'before': return !!R.before[step.value];
      case 'afterClip': return filled(R.afterClip[step.value]);
      case 'check':
        var c = R.check[step.value] || [];
        return C.reflect.values[step.value].check.questions.every(function (x, i) { return !!c[i]; });
      case 'lookBack':
        var lb = R.lookBack[step.value] || {};
        return filled(lb.when) && filled(lb.change);
      case 'commitment': return !!R.commitment.value && filled(R.commitment.text) && (!C.reflect.commitment.pledge || !!R.commitment.pledge);
      case 'ack': return !!(S.ack[step.item.id] || {}).ticked;
      case 'tryCora': return !!(S.tryCora.done || S.tryCora.down);
      case 'cora':
        var k = S.cora[step.task.id] || {};
        return !!k.down || (!!k.ticked && filled(k.answer));
    }
    return true;
  }

  function allPassed() { return C.order.every(function (sid) { return !!passedAttempt(sid); }); }
  function completedAt() {
    return C.order.map(function (sid) { return passedAttempt(sid).finishedAt; }).sort().pop();
  }
  /* The slide that holds the Cora practical (practicalAfter) */
  function practicalSlide() {
    for (var i = 0; i < C.order.length; i++) {
      var sec = C.sections[C.order[i]];
      if (sec.practicalAfter) return { sid: C.order[i], slide: sec.slides.filter(function (s) { return s.id === sec.practicalAfter; })[0] };
    }
    return null;
  }
  function blocksOf(slide, type) {
    return (slide ? slide.blocks : []).filter(function (b) { return firstKey(b) === type; }).map(function (b) { return b[type]; });
  }
  function slideById(sid, id) { return C.sections[sid].slides.filter(function (s) { return s.id === id; })[0]; }
  function kwSid() { return sectionByNumber(C.reflect.section); }

  function finishAttempt(sid, att) {
    var quiz = C.quizzes[sid], score = 0;
    quiz.questions.forEach(function (q) { if (isCorrect(q, att.answers[q.n])) score++; });
    att.score = score;
    att.total = quiz.questions.length;
    att.passed = score >= quiz.passMark;
    att.finishedAt = nowIso();
    save();
  }

  /* ------------------------------------------------------------------ routing */

  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
  function replace(hash) { history.replaceState(null, '', hash); render(); }

  function render() {
    var h = location.hash.replace(/^#\/?/, '').split('/');
    if (!S.details && h[0] !== 'details' && h[0] !== 'help') return replace('#/details');
    if (h[0] !== 'help') lastHash = location.hash || '#/home';
    if (h[0] === 'details') return screenDetails();
    if (h[0] === 'help') return screenHelp();
    if (h[0] === 's') return routeSection(h[1], h[2]);
    if (h[0] === 'complete') return allPassed() ? screenComplete() : replace('#/home');
    if (location.hash !== '#/home') return replace('#/home');
    return screenHome();
  }

  function routeSection(sid, part) {
    if (!C.sections[sid]) return replace('#/home');
    var st = status(sid);
    if (st === 'locked' || st === 'coming') return replace('#/home');
    var att = openAttempt(sid);
    if (part === 'result') {
      if (att) return replace('#/s/' + sid + '/' + att.step);
      if (!lastFinished(sid)) return replace('#/home');
      return screenResult(sid);
    }
    if (!att) return replace(lastFinished(sid) ? '#/s/' + sid + '/result' : '#/home');
    var n = parseInt(part, 10);
    if (isNaN(n) || n < 0 || n > att.furthest) return replace('#/s/' + sid + '/' + att.furthest);
    att.step = n;
    save();
    screenStep(sid, att, n);
  }

  function openSection(sid) {
    var st = status(sid);
    if (st === 'passed' || st === 'retake') return go('#/s/' + sid + '/result');
    if (st === 'progress-s') return go('#/s/' + sid + '/' + openAttempt(sid).step);
    if (st === 'ready') { startAttempt(sid); return go('#/s/' + sid + '/0'); }
  }

  /* ------------------------------------------------------------------ page frame */

  function frame(o) {
    var top = '<header class="topbar"><div class="topbar-inner">' +
      (o.hideLogo ? '<img class="hidden" src="assets/kensite-logo.png" alt="">' : '<img src="assets/kensite-logo.png" alt="' + T('logoAlt') + '">') +
      '<span class="where">' + esc(o.where || '') + '</span>' +
      '<nav class="links">' +
      (S.details && o.showHome !== false ? '<a class="toplink" href="#/home">' + T('home') + '</a>' : '') +
      '<a class="toplink" href="#/help">' + T('help') + '</a>' +
      '</nav></div></header>';
    if (o.progress) {
      var w = Math.round(((o.progress.n) / o.progress.total) * 100);
      top += '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + o.progress.total +
        '" aria-valuenow="' + o.progress.n + '" aria-label="' + T('stepOf', o.progress) + '"><span style="width:' + w + '%"></span></div>';
    }
    var nav = o.nav ? '<footer class="navbar"><div class="navbar-inner">' + o.nav + '</div></footer>' : '';
    app.innerHTML = '<div class="page">' + top + '<main class="' + (o.mainClass || '') + '">' + o.body + '</main>' + nav + '</div>';
    window.scrollTo(0, 0);
    var focus = app.querySelector('main h1, main h2, main .qtext');
    if (focus) { focus.setAttribute('tabindex', '-1'); focus.focus({ preventScroll: true }); }
  }

  function storageBanner() {
    return storageOk ? '' : '<p class="notice" role="alert">' + T('storageError') + '</p>';
  }

  /* ------------------------------------------------------------------ screen: details */

  function screenDetails() {
    var d = S.details || {};
    var body = '<div class="wrap narrow"><div class="panel">' +
      '<img class="logo-lg" src="assets/kensite-logo.png" alt="' + T('logoAlt') + '">' +
      '<h1 class="screen">' + T('appTitle') + '</h1>' +
      '<p class="intro">' + T('detailsIntro') + '</p>' + totalTimeLine() +
      '<p class="notice">' + T('detailsRecordNotice') + '</p>' +
      storageBanner() +
      '<form id="details" novalidate>' +
      field('name', t('fieldName'), d.name, 'name') +
      field('job', t('fieldJob'), d.jobTitle, 'organization-title') +
      field('manager', t('fieldManager'), d.lineManager, 'off', t('fieldManagerHint')) +
      '<p class="error" id="err" hidden>' + T('detailsMissing') + '</p>' +
      '<div class="actions"><button class="btn wide" type="submit">' + T(S.details ? 'saveDetails' : 'start') + '</button></div>' +
      '</form>' +
      '<p class="note">' + T('sameDevice') + '</p>' +
      '</div></div>';
    frame({ body: body, showHome: !!S.details, hideLogo: true });
    document.getElementById('details').addEventListener('submit', function (e) {
      e.preventDefault();
      var v = function (id) { return document.getElementById('f-' + id).value.trim(); };
      if (!v('name') || !v('job') || !v('manager')) { document.getElementById('err').hidden = false; return; }
      var first = !S.details;
      S.details = { name: v('name'), jobTitle: v('job'), lineManager: v('manager'), savedAt: nowIso() };
      if (first) S.startedAt = nowIso();
      save();
      go('#/home');
    });
  }

  function field(id, label, value, auto, hint) {
    return '<div class="field"><label for="f-' + id + '">' + esc(label) + '</label>' +
      (hint ? '<p class="hint" id="h-' + id + '">' + esc(hint) + '</p>' : '') +
      '<input id="f-' + id + '" type="text" maxlength="80" autocomplete="' + auto + '" value="' + esc(value || '') + '"' +
      (hint ? ' aria-describedby="h-' + id + '"' : '') + ' required></div>';
  }

  /* ------------------------------------------------------------------ screen: home */

  function screenHome() {
    var total = C.order.length;
    var passed = C.order.filter(function (sid) { return status(sid) === 'passed'; }).length;
    var items = C.order.map(function (sid, i) {
      var sec = C.sections[sid], st = status(sid), meta = '', btn = '';
      var chip = { locked: 'statusLocked', ready: 'statusReady', 'progress-s': 'statusInProgress', retake: 'statusNotPassed', passed: 'statusPassed', coming: 'statusComing' }[st];
      if (st === 'passed') {
        var a = passedAttempt(sid);
        meta = t('passedLine', { score: a.score, total: a.total, percent: pct(a.score, a.total), date: fmtDate(a.finishedAt) });
      } else if (st === 'locked') {
        meta = t('lockedLine', { n: i });
      } else if (st === 'retake' || st === 'progress-s') {
        meta = t('attemptsLine', { n: secState(sid).attempts.length });
      }
      if (st !== 'locked' && st !== 'coming') btn = '<button class="btn' + (st === 'passed' ? ' secondary' : '') + '" data-open="' + sid + '">' + T('open') + '<span class="sr-only"> ' + esc(sec.title) + '</span></button>';
      return '<li class="sec ' + st + '"><span class="num">' + sec.section + '</span><div class="body">' +
        '<span class="chip ' + st + '">' + T(chip) + '</span>' +
        '<h2>' + esc(sec.title) + '</h2>' + (meta ? '<p class="meta">' + esc(meta) + '</p>' : '') +
        (st !== 'passed' && minutesFor(sid) ? '<p class="meta time">' + T('sectionTime', { minutes: minutesFor(sid) }) + '</p>' : '') +
        '</div>' + btn + '</li>';
    }).join('');
    var d = S.details;
    var body = '<div class="wrap">' +
      '<h1 class="screen">' + T('homeHeading') + '</h1>' +
      '<p>' + T('homeFor', { name: d.name, job: d.jobTitle, manager: d.lineManager }) + '</p>' + totalTimeLine() +
      storageBanner() +
      (passed === total ? '<div class="notice done"><p>' + T('homeAllPassed') + '</p><a class="btn" href="#/complete">' + T('goToRecord') + '</a></div>' : '') +
      '<div class="overall"><p>' + T('homeProgress', { passed: passed, total: total }) + '</p>' +
      '<div class="bar"><span style="width:' + Math.round(passed / total * 100) + '%"></span></div></div>' +
      '<ol class="sections">' + items + '</ol>' +
      '<p class="note">' + T('sameDevice') + '</p></div>';
    frame({ where: t('appTitle'), body: body, showHome: false });
    app.querySelectorAll('[data-open]').forEach(function (b) {
      b.addEventListener('click', function () { openSection(b.getAttribute('data-open')); });
    });
  }

  /* ------------------------------------------------------------------ screen: one step in a section */

  function sectionWhere(sid) {
    var sec = C.sections[sid];
    return t('sectionLabel', { n: sec.section, total: C.order.length }) + ': ' + sec.title;
  }

  function screenStep(sid, att, n) {
    var steps = buildFlow(sid), step = steps[n], last = n === steps.length - 1;
    var body, mainClass = '';
    if (step.type === 'slide') {
      mainClass = 'slide look-' + (step.slide.look || 'white');
      body = '<div class="wrap">' + (n === 0 && minutesFor(sid) ? '<p class="time-note">' + T('sectionTimeNote', { minutes: minutesFor(sid) }) + '</p>' : '') +
        renderBlocks(step.slide.blocks) + '</div>';
    } else if (step.type === 'question') {
      body = questionBody(sid, att, step.q);
    } else {
      body = '<div class="wrap narrow">' + EXTRA[step.type].body(sid, step) + '</div>';
    }
    var nav = '<button class="btn quiet" data-act="back">' + T('back') + '</button>' +
      '<span class="hint">' + T('stepOf', { n: n + 1, total: steps.length }) + '</span>' +
      '<button class="btn" data-act="next"' + (stepDone(sid, att, step) ? '' : ' disabled') + '>' + T(last ? 'seeResult' : 'next') + '</button>';
    frame({ where: sectionWhere(sid), progress: { n: n + 1, total: steps.length }, body: body, nav: nav, mainClass: mainClass });

    app.querySelector('[data-act="back"]').addEventListener('click', function () {
      go(n > 0 ? '#/s/' + sid + '/' + (n - 1) : '#/home');
    });
    var nextBtn = app.querySelector('[data-act="next"]');
    nextBtn.addEventListener('click', function () {
      if (!stepDone(sid, att, step)) return;
      if (last) { finishAttempt(sid, att); return go('#/s/' + sid + '/result'); }
      att.furthest = Math.max(att.furthest, n + 1);
      save();
      go('#/s/' + sid + '/' + (n + 1));
    });
    if (step.type === 'question') bindQuestion(sid, att, step, nextBtn);
    else if (EXTRA[step.type] && EXTRA[step.type].bind) {
      EXTRA[step.type].bind(sid, step, function () { save(); nextBtn.disabled = !stepDone(sid, att, step); });
    }
  }

  /* ------------------------------------------------------------------ about you, Try Cora and Cora tasks */

  function badge(key, cls) { return '<p class="badge ' + (cls || '') + '">' + T(key) + '</p>'; }
  function maxTyped() { return C.settings.maxTyped || 200; }

  function choiceList(name, options, selected, labelledBy) {
    return '<fieldset class="options"' + (labelledBy ? ' aria-labelledby="' + labelledBy + '"' : '') + '>' + options.map(function (o) {
      var on = selected === o;
      return '<label class="option plain' + (on ? ' checked' : '') + '"><input type="radio" name="' + esc(name) + '" value="' + esc(o) + '"' +
        (on ? ' checked' : '') + '><span>' + esc(o) + '</span></label>';
    }).join('') + '</fieldset>';
  }
  function bindChoices(root, onPick) {
    var inputs = root.querySelectorAll('input[type=radio]');
    inputs.forEach(function (inp) {
      inp.addEventListener('change', function () {
        root.querySelectorAll('input[name="' + inp.name + '"]').forEach(function (i) { i.parentNode.classList.toggle('checked', i.checked); });
        onPick(inp.name, inp.value);
      });
    });
  }
  function textBox(id, value, labelHtml) {
    var v = value || '', max = maxTyped();
    return '<div class="field">' + labelHtml +
      '<textarea id="' + id + '" maxlength="' + max + '" rows="3">' + esc(v) + '</textarea>' +
      '<p class="count" id="' + id + '-count" aria-live="polite">' + T('charCount', { n: v.length, max: max }) + '</p></div>';
  }
  function bindText(id, onType) {
    var el = document.getElementById(id), cnt = document.getElementById(id + '-count');
    el.addEventListener('input', function () {
      cnt.textContent = t('charCount', { n: el.value.length, max: maxTyped() });
      onType(el.value);
    });
  }
  function tickBox(id, label, on) {
    return '<label class="tick"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '><span>' + esc(label) + '</span></label>';
  }
  function openCoraBtn() {
    return '<p class="cora-row"><a class="btn secondary" href="' + esc(C.settings.coraTeamsLink) + '" target="_blank" rel="noopener">' + T('openCora') + '</a></p>';
  }
  function openImsBtn() {
    return C.settings.imsLink ? '<p class="cora-row"><a class="btn secondary" href="' + esc(C.settings.imsLink) + '" target="_blank" rel="noopener">' + T('openImsFolder') + '</a></p>' : '';
  }
  function whereList(where) {
    return '<h3 class="saylabel">' + T('imsWhere') + '</h3><ul class="where">' + where.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul>';
  }
  /* ims: true for the IMS look-ups, false for Cora */
  function downBlock(rec, downText, ims) {
    return '<div class="down" data-ims="' + (ims ? 1 : 0) + '">' +
      '<button type="button" class="btn small quiet-border" data-act="down"' + (rec.down ? ' hidden' : '') + '>' + T(ims ? 'imsDown' : 'coraDown') + '</button>' +
      '<div class="down-msg" ' + (rec.down ? '' : 'hidden') + '><p class="notice">' + esc(downText) + '</p>' +
      '<p class="note">' + T(ims ? 'imsDownRecorded' : 'coraDownRecorded', { date: fmtDate(rec.downAt) }) + '</p></div></div>';
  }
  function bindDown(rec, done) {
    var b = app.querySelector('[data-act="down"]');
    b.addEventListener('click', function () {
      rec.down = true; rec.downAt = nowIso();
      b.hidden = true;
      var m = app.querySelector('.down-msg');
      m.hidden = false;
      var ims = app.querySelector('.down').getAttribute('data-ims') === '1';
      m.querySelector('.note').textContent = t(ims ? 'imsDownRecorded' : 'coraDownRecorded', { date: fmtDate(rec.downAt) });
      done();
    });
  }
  function valueName(i) { return C.reflect.values[i].value; }

  var EXTRA = {
    reflectNotice: {
      body: function () {
        return '<div class="panel">' + badge('aboutYou') + '<h2 class="qtext">' + esc(C.reflect.title) + '</h2>' +
          '<p class="intro">' + esc(C.reflect.notice) + '</p></div>';
      }
    },
    before: {
      body: function (sid, step) {
        var b = C.reflect.values[step.value].before;
        return badge('aboutYou') + '<p class="qlabel">' + esc(valueName(step.value)) + '</p>' +
          '<h2 class="qtext" id="qtext">' + esc(b.question) + '</h2><p class="qhint">' + T('pickOne') + '</p>' +
          choiceList('before', b.options, S.reflect.before[step.value], 'qtext');
      },
      bind: function (sid, step, done) {
        bindChoices(app.querySelector('main'), function (n, v) { S.reflect.before[step.value] = v; done(); });
      }
    },
    afterClip: {
      body: function (sid, step) {
        var a = C.reflect.values[step.value].afterClip;
        var play = blocksOf(slideById(sid, a.showAfter), 'play')[0];
        return badge('aboutYou') + '<p class="qlabel">' + esc(valueName(step.value)) + '</p>' +
          '<p class="clipfirst">' + T('watchClipFirst') + '</p>' +
          (play ? '<p class="s-play small"><a href="' + esc(play.url) + '" target="_blank" rel="noopener">' + esc(play.text) + '</a></p>' : '') +
          textBox('ans', S.reflect.afterClip[step.value], '<label class="qtext" for="ans">' + esc(a.question) + '</label>');
      },
      bind: function (sid, step, done) { bindText('ans', function (v) { S.reflect.afterClip[step.value] = v; done(); }); }
    },
    check: {
      body: function (sid, step) {
        var qs = C.reflect.values[step.value].check.questions, got = S.reflect.check[step.value] || [];
        return badge('aboutYou') + '<h2 class="qtext">' + esc(valueName(step.value)) + '</h2>' +
          '<p class="qhint">' + esc(C.reflect.checkHelp) + '</p>' +
          qs.map(function (q, i) {
            return '<div class="checkq"><p class="checktext" id="cq' + i + '">' + esc(q) + '</p>' +
              choiceList('c' + i, C.reflect.scale, got[i], 'cq' + i).replace('class="options"', 'class="options scale"') + '</div>';
          }).join('');
      },
      bind: function (sid, step, done) {
        bindChoices(app.querySelector('main'), function (n, v) {
          var arr = S.reflect.check[step.value] || (S.reflect.check[step.value] = []);
          arr[+n.slice(1)] = v; done();
        });
      }
    },
    lookBack: {
      body: function (sid, step) {
        var lb = C.reflect.values[step.value].lookBack, got = S.reflect.lookBack[step.value] || {};
        return badge('aboutYou') + '<p class="qlabel">' + esc(valueName(step.value)) + '</p>' +
          (C.reflect.lookBackHelp ? '<p class="qhint">' + esc(C.reflect.lookBackHelp) + '</p>' : '') +
          textBox('ans1', got.when, '<label class="qtext" for="ans1">' + esc(lb.question) + '</label>') +
          textBox('ans2', got.change, '<label class="qtext second" for="ans2">' + esc(lb.then) + '</label>');
      },
      bind: function (sid, step, done) {
        var rec = S.reflect.lookBack[step.value] || (S.reflect.lookBack[step.value] = {});
        bindText('ans1', function (v) { rec.when = v; done(); });
        bindText('ans2', function (v) { rec.change = v; done(); });
      }
    },
    commitment: {
      body: function () {
        var c = C.reflect.commitment, got = S.reflect.commitment;
        return badge('aboutYou') + '<h2 class="qtext" id="qtext">' + esc(c.pick) + '</h2><p class="qhint">' + T('pickOne') + '</p>' +
          choiceList('value', C.reflect.values.map(function (v) { return v.value; }), got.value, 'qtext') +
          textBox('ans', got.text, '<label class="qtext second" for="ans">' + esc(c.text) + '</label>') +
          (c.pledge ? '<div class="pledge">' + tickBox('tick', c.pledge, got.pledge) + '</div>' : '');
      },
      bind: function (sid, step, done) {
        bindChoices(app.querySelector('main'), function (n, v) { S.reflect.commitment.value = v; done(); });
        bindText('ans', function (v) { S.reflect.commitment.text = v; done(); });
        var tk = document.getElementById('tick');
        if (tk) tk.addEventListener('change', function (e) {
          S.reflect.commitment.pledge = e.target.checked; S.reflect.commitment.pledgeAt = nowIso(); done();
        });
      }
    },
    tryCora: {
      body: function (sid) {
        var sl = slideById(sid, C.sections[sid].practicalAfter), rec = S.tryCora;
        return badge('withIms') + '<h2 class="qtext">' + esc(blocksOf(sl, 'heading')[0] || '') + '</h2>' +
          blocksOf(sl, 'tagline').map(function (x) { return '<p class="intro">' + esc(x) + '</p>'; }).join('') +
          renderBlocks(sl.blocks.filter(function (b) { return firstKey(b) === 'steps'; })) +
          openImsBtn() +
          blocksOf(sl, 'callout').map(function (x) { return '<p class="s-callout">' + esc(x) + '</p>'; }).join('') +
          blocksOf(sl, 'small').map(function (x) { return '<p class="note">' + esc(x) + '</p>'; }).join('') +
          tickBox('tick', t('tryCoraConfirm'), rec.done) +
          downBlock(rec, C.cora.ifImsIsDown, true);
      },
      bind: function (sid, step, done) {
        var rec = S.tryCora;
        document.getElementById('tick').addEventListener('change', function (e) {
          rec.done = e.target.checked; rec.at = e.target.checked ? nowIso() : null; done();
        });
        bindDown(rec, done);
      }
    },
    ack: {
      body: function (sid, step) {
        var it = step.item, rec = S.ack[it.id] || {};
        var links = [[it.breatheLink, 'openBreathe'], [it.imsLink, 'openIms']].filter(function (l) { return l[0]; }).map(function (l) {
          return '<a class="btn secondary" href="' + esc(l[0]) + '" target="_blank" rel="noopener">' + T(l[1]) + '</a>';
        }).join('');
        return badge('ackBadge') + '<h2 class="qtext">' + esc(it.heading) + '</h2>' +
          '<p class="intro">' + esc(it.intro) + '</p>' +
          '<h3 class="saylabel">' + T('ackWhere') + '</h3>' +
          '<ul class="where">' + it.where.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul>' +
          (links ? '<div class="actions tight">' + links + '</div>' : '') +
          (it.say ? '<div class="say"><p id="say">' + esc(it.say) + '</p><button type="button" class="btn small secondary" data-act="copy">' + T('copy') + '</button></div>' + openCoraBtn() : '') +
          tickBox('tick', it.confirm, rec.ticked);
      },
      bind: function (sid, step, done) {
        var rec = S.ack[step.item.id] || (S.ack[step.item.id] = {});
        document.getElementById('tick').addEventListener('change', function (e) {
          rec.ticked = e.target.checked; rec.at = nowIso(); done();
        });
        bindCopy(step.item.say);
      }
    },
    coraNotice: {
      body: function () {
        return '<div class="panel">' + badge('withCora') + '<h2 class="qtext">' + esc(C.cora.title) + '</h2>' +
          '<p class="intro">' + esc(C.cora.notice) + '</p><p>' + esc(C.cora.ifCoraIsDown) + '</p></div>';
      }
    },
    cora: {
      body: function (sid, step) {
        var task = step.task, rec = S.cora[task.id] || {}, find = task.type === 'find';
        var h = badge(find ? 'withIms' : 'withCora') + '<h2 class="qtext">' + esc(task.heading) + '</h2>';
        if (find) {
          h += '<p class="intro">' + esc(task.find) + '</p>' + whereList(task.where) + openImsBtn() +
            '<p class="intro">' + esc(task.then) + '</p>';
        } else if (task.type === 'log') {
          h += '<p class="intro">' + esc(task.intro) + '</p>' +
            '<ol class="numbered">' + task.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
            '<p class="example">' + esc(task.example) + '</p>' +
            '<p class="helpline">' + esc(task.help) + '</p>' + openCoraBtn();
        } else {
          h += '<p class="saylabel">' + T('coraSayLabel') + '</p>' +
            '<div class="say"><p id="say">' + esc(task.say) + '</p><button type="button" class="btn small secondary" data-act="copy">' + T('copy') + '</button></div>' +
            openCoraBtn() + '<p class="intro">' + esc(task.then) + '</p>';
        }
        return h + textBox('ans', rec.answer, '<label for="ans">' + esc(task.answer.label) + '</label>') +
          tickBox('tick', task.confirm, rec.ticked) + downBlock(rec, find ? C.cora.ifImsIsDown : C.cora.ifCoraIsDown, find);
      },
      bind: function (sid, step, done) {
        var id = step.task.id, rec = S.cora[id] || (S.cora[id] = {});
        bindText('ans', function (v) { rec.answer = v; if (rec.ticked) rec.at = nowIso(); done(); });
        document.getElementById('tick').addEventListener('change', function (e) {
          rec.ticked = e.target.checked; rec.at = nowIso(); done();
        });
        bindDown(rec, done);
        bindCopy(step.task.say);
      }
    }
  };

  function bindCopy(txt) {
        var copy = app.querySelector('[data-act="copy"]');
        if (copy) copy.addEventListener('click', function () {
          var okMsg = function () { copy.textContent = t('copied'); };
          if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(txt).then(okMsg, fallback);
          else fallback();
          function fallback() {
            var r = document.createRange(); r.selectNodeContents(document.getElementById('say'));
            var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
            try { if (document.execCommand('copy')) okMsg(); } catch (e) { /* the text stays selected to copy by hand */ }
          }
        });
  }

  /* ------------------------------------------------------------------ slides */

  var P_TAGS = { eyebrow: 1, tagline: 1, lede: 1, text: 1, small: 1, statement: 1, closing: 1, next: 1, attribution: 1, footer: 1, big: 1, stat: 1, clipLabel: 1, clipBy: 1, clipAsk: 1, callout: 1 };

  function renderBlocks(blocks) { return blocks.map(renderBlock).join(''); }

  function renderBlock(b) {
    var k = firstKey(b), v = b[k];
    if (P_TAGS[k]) return '<p class="s-' + k + '">' + esc(v) + '</p>';
    switch (k) {
      case 'title': return '<h1 class="s-title">' + esc(v) + '</h1>';
      case 'heading': return '<h2 class="s-heading">' + esc(v) + '</h2>';
      case 'clipTitle': return '<h2 class="s-clipTitle">' + esc(v) + '</h2>';
      case 'play': return '<p class="s-play"><a href="' + esc(v.url) + '" target="_blank" rel="noopener">' + esc(v.text) + '</a></p>';
      case 'cards': return '<div class="s-cards">' + v.map(renderCard).join('') + '</div>';
      case 'grid': return '<div class="s-grid">' + v.map(renderCard).join('') + '</div>';
      case 'steps':
      case 'wordSteps':
        return '<div class="s-steps s-' + k + '">' + v.map(function (s) {
          return '<div class="step">' + (s.number ? '<p class="stepnum">' + esc(s.number) + '</p>' : '') +
            (s.heading ? '<h3>' + esc(s.heading) + '</h3>' : '') +
            (s.text ? '<p class="steptext">' + esc(s.text) + '</p>' : '') + '</div>';
        }).join('') + '</div>';
      case 'rows':
        return '<div class="s-rows">' + v.map(function (r) {
          return '<div class="row"><span class="rnum">' + esc(r.number) + '</span><span class="rname">' + esc(r.name) +
            '</span><span class="rtext">' + esc(r.text) + '</span></div>';
        }).join('') + '</div>';
      case 'table': return renderTable(v);
      case 'columns':
        var wheel = v.some(function (col) { return col.some(function (x) { return firstKey(x) === 'flywheel'; }); });
        return '<div class="s-columns' + (wheel ? ' has-wheel' : '') + '">' + v.map(function (col) { return '<div>' + renderBlocks(col) + '</div>'; }).join('') + '</div>';
      case 'flywheel': return renderFlywheel(v);
    }
    return '';
  }

  function renderCard(c) {
    return '<div class="card' + (c.accent === 'grey' ? ' grey' : '') + '">' + c.content.map(function (part) {
      var k = firstKey(part), v = part[k];
      if (k === 'heading') return '<h3>' + esc(v) + '</h3>';
      if (k === 'list') return '<ul>' + v.map(function (li) { return '<li>' + esc(li) + '</li>'; }).join('') + '</ul>';
      return '<p class="s-' + k + '">' + esc(v) + '</p>';
    }).join('') + '</div>';
  }

  function renderTable(v) {
    var cell = function (c, i) {
      var label = ' data-label="' + esc(v.header[i] || '') + '"';
      if (typeof c === 'string') return '<td' + label + '>' + esc(c) + '</td>';
      var k = firstKey(c);
      return '<td class="' + k + '"' + label + '>' + esc(c[k]) + '</td>';
    };
    return '<table class="s-table"><thead><tr>' + v.header.map(function (h) { return '<th scope="col">' + esc(h) + '</th>'; }).join('') +
      '</tr></thead><tbody>' + v.rows.map(function (r) { return '<tr>' + r.map(cell).join('') + '</tr>'; }).join('') + '</tbody></table>';
  }

  function renderFlywheel(v) {
    var cx = 380, cy = 340, R = 250, n = v.spokes.length, font = 'Figtree, Arial, sans-serif';
    var lines = function (ls, x, y, size, weight, fill) {
      return ls.map(function (l, i) {
        var yy = y + (i - (ls.length - 1) / 2) * (size * 1.25) + size * 0.35;
        return '<text x="' + x + '" y="' + yy.toFixed(1) + '" font-family="' + font + '" font-size="' + size + '" font-weight="' + weight + '" fill="' + fill + '" text-anchor="middle">' + esc(l) + '</text>';
      }).join('');
    };
    var svg = '<svg viewBox="0 0 760 680" role="img" aria-label="' + esc(v.description) + '">' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="none" stroke="#0d823b" stroke-width="8" stroke-dasharray="26 18">' +
      '<animateTransform attributeName="transform" type="rotate" from="0 380 340" to="360 380 340" dur="12s" repeatCount="2"/></circle>';
    v.spokes.forEach(function (s, i) {
      var a = -Math.PI / 2 + i * 2 * Math.PI / n, x = cx + R * Math.cos(a), y = cy + R * Math.sin(a);
      svg += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="84" fill="#ffffff" stroke="#0d823b" stroke-width="5"/>' +
        lines(s, x.toFixed(1), y, 24, 800, '#40424a');
    });
    svg += '<circle cx="' + cx + '" cy="' + cy + '" r="118" fill="#0d823b"/>' + lines(v.centre, cx, cy, 32, 900, '#ffffff') + '</svg>';
    return '<div class="s-flywheel">' + svg + '</div>';
  }

  /* ------------------------------------------------------------------ scored questions */

  function questionBody(sid, att, q) {
    var quiz = C.quizzes[sid];
    var pos = quiz.questions.slice().sort(function (a, b) { return a.n - b.n; }).indexOf(q) + 1;
    var two = q.type === 'pickTwo', chosen = att.answers[q.n];
    var picked = function (k) { return two ? Array.isArray(chosen) && chosen.indexOf(k) >= 0 : chosen === k; };
    var full = two && Array.isArray(chosen) && chosen.length >= 2;
    var opts = Object.keys(q.options).map(function (k) {
      var on = picked(k), off = full && !on;
      return '<label class="option' + (on ? ' checked' : '') + (off ? ' disabled' : '') + '">' +
        '<input type="' + (two ? 'checkbox' : 'radio') + '" name="q" value="' + esc(k) + '"' + (on ? ' checked' : '') + (off ? ' disabled' : '') + '>' +
        '<span class="key" aria-hidden="true">' + esc(k) + '</span><span>' + esc(q.options[k]) + '</span></label>';
    }).join('');
    var cora = q.type === 'findIms' ? '<p class="badge-cora">' + T('needIms') + '</p>' + openImsBtn() : '';
    return '<div class="wrap narrow">' +
      '<p class="qlabel">' + T('questionOf', { n: pos, total: quiz.questions.length }) + '</p>' + cora +
      '<h2 class="qtext" id="qtext">' + esc(q.question) + '</h2>' +
      '<p class="qhint">' + T(two ? 'pickTwo' : 'pickOne') + '</p>' +
      '<fieldset class="options" aria-labelledby="qtext">' + opts + '</fieldset></div>';
  }

  function bindQuestion(sid, att, step, nextBtn) {
    var q = step.q, two = q.type === 'pickTwo';
    var inputs = app.querySelectorAll('.options input');
    inputs.forEach(function (inp) {
      inp.addEventListener('change', function () {
        if (two) {
          var vals = [];
          inputs.forEach(function (i) { if (i.checked) vals.push(i.value); });
          att.answers[q.n] = vals;
          inputs.forEach(function (i) {
            var off = vals.length >= 2 && !i.checked;
            i.disabled = off;
            i.parentNode.classList.toggle('disabled', off);
          });
        } else {
          att.answers[q.n] = inp.value;
        }
        inputs.forEach(function (i) { i.parentNode.classList.toggle('checked', i.checked); });
        save();
        nextBtn.disabled = !stepDone(sid, att, step);
      });
    });
  }

  /* ------------------------------------------------------------------ screen: section result */

  function screenResult(sid) {
    var att = lastFinished(sid), quiz = C.quizzes[sid], sec = C.sections[sid];
    var i = C.order.indexOf(sid), nextSid = C.order[i + 1];
    var body = '<div class="wrap narrow"><div class="panel">' +
      '<p class="qlabel">' + esc(sectionWhere(sid)) + '</p>' +
      '<h1 class="screen">' + T('resultHeading') + '</h1>' +
      '<p class="result-score">' + T('resultScore', { score: att.score, total: att.total }) + '<small>' + pct(att.score, att.total) + '%</small></p>' +
      '<p class="result-status">' + T(att.passed ? 'resultPassed' : 'resultNotPassed', { passMark: quiz.passMark, total: att.total }) + '</p>' +
      '<p class="attempt">' + T('attemptN', { n: att.n }) + '</p>';
    var actions = '';
    if (att.passed) {
      if (allPassed()) actions += '<a class="btn" href="#/complete">' + T('goToRecord') + '</a>';
      else if (nextSid && available(nextSid)) actions += '<button class="btn" data-act="continue">' + T('continueTo', { n: C.sections[nextSid].section }) + '</button>';
      actions += '<a class="btn secondary" href="#/home">' + T('backHome') + '</a>';
    } else {
      var seen = {}, titles = [];
      quiz.questions.slice().sort(function (a, b) { return a.n - b.n; }).forEach(function (q) {
        if (!isCorrect(q, att.answers[q.n]) && !seen[q.slide]) { seen[q.slide] = true; titles.push(q.slide); }
      });
      body += '<h2 class="sub">' + T('goBackOver') + '</h2><ul class="goback">' +
        titles.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>' +
        '<p class="note">' + T('retakeNote', { total: att.total }) + '</p>';
      actions += '<button class="btn" data-act="retake">' + T('retake') + '</button>' +
        '<a class="btn secondary" href="#/home">' + T('backHome') + '</a>';
    }
    body += '<div class="actions">' + actions + '</div></div></div>';
    frame({ where: sectionWhere(sid), body: body });
    var r = app.querySelector('[data-act="retake"]');
    if (r) r.addEventListener('click', function () { startAttempt(sid); go('#/s/' + sid + '/0'); });
    var c = app.querySelector('[data-act="continue"]');
    if (c) c.addEventListener('click', function () { openSection(nextSid); });
  }

  /* ------------------------------------------------------------------ screen: re-induction complete */

  function screenComplete() {
    var p = practicalSlide(), tsl = p && C.sections[p.sid].targetSlide ? slideById(p.sid, C.sections[p.sid].targetSlide) : p && p.slide;
    var target = tsl ? blocksOf(tsl, 'callout')[0] : '';
    var body = '<div class="wrap narrow"><div class="panel">' +
      '<h1 class="screen">' + T('completeHeading') + '</h1>' +
      '<p class="intro">' + T('completeIntro', { date: fmtDate(completedAt()) }) + '</p>' +
      '<ol class="bigsteps"><li>' + T('completeStep1') + '</li><li>' + T('completeStep2', { hr: C.settings.hrEmail }) + '</li><li>' + T('completeStep3') + '</li></ol>' +
      '<div class="actions"><button class="btn" data-act="pdf">' + T('downloadRecord') + '</button>' +
      '<a class="btn secondary" href="' + esc(mailto()) + '">' + T('emailRecord') + '</a></div>' +
      '<p class="error" id="pdferr" hidden>' + T('pdfError') + '</p>' +
      '<p class="note">' + T('completeAttach') + '</p>' +
      '<p class="note">' + T('completeNotStored') + '</p>' +
      (target ? '<p class="s-callout target">' + esc(target) + '</p>' : '') +
      '</div></div>';
    frame({ where: t('appTitle'), body: body });
    var btn = app.querySelector('[data-act="pdf"]');
    btn.addEventListener('click', function () {
      btn.disabled = true;
      makeRecord().then(function () { btn.disabled = false; }, function (e) {
        btn.disabled = false;
        document.getElementById('pdferr').hidden = false;
        if (window.console) console.error(e);
      });
    });
  }

  function mailto() {
    var d = S.details, date = fmtDate(completedAt());
    return 'mailto:' + C.settings.hrEmail +
      '?subject=' + encodeURIComponent(t('emailSubject', { name: d.name, date: date })) +
      '&body=' + encodeURIComponent(t('emailBody', { name: d.name, date: date }));
  }

  /* ------------------------------------------------------------------ the re-induction record (PDF) */

  function loadScript(src) {
    return new Promise(function (ok, fail) {
      if (window.jspdf) return ok();
      var s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = function () { fail(new Error('Could not load ' + src)); };
      document.head.appendChild(s);
    });
  }
  /* Loads the logo at a size that prints sharply on A4 but keeps the PDF small. */
  function loadImage(src, width) {
    return new Promise(function (ok, fail) {
      var img = new Image();
      img.onload = function () {
        var c = document.createElement('canvas');
        c.width = width; c.height = Math.round(width * img.naturalHeight / img.naturalWidth);
        var g = c.getContext('2d');
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        ok({ data: c.toDataURL('image/jpeg', 0.92), ratio: c.height / c.width });
      };
      img.onerror = function () { fail(new Error('Could not load ' + src)); };
      img.src = src;
    });
  }

  /* Made on this device when the person presses Download. Nothing is kept or sent. */
  function makeRecord() {
    return Promise.all([loadScript('assets/vendor/jspdf.umd.min.js'), loadImage('assets/kensite-logo.png', 700)]).then(function (r) {
      var logo = r[1], d = S.details, Rt = function (k, v) { return t(k, v); };
      var doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
      var W = 210, H = 297, M = 18, CW = W - 2 * M, BOTTOM = H - 30, y = 0;
      var GREEN = [13, 130, 59], GREY = [64, 66, 74], LIGHT = [218, 218, 218];
      var col = function (c) { doc.setTextColor(c[0], c[1], c[2]); };
      var font = function (style, size) { doc.setFont('helvetica', style); doc.setFontSize(size); };
      var LH = function (size) { return size * 0.3528 * 1.25; };
      function ensure(h) { if (y + h > BOTTOM) { doc.addPage(); y = 20; } }
      function para(text, style, size, colour, gap, indent) {
        font(style, size); col(colour || GREY);
        var lines = doc.splitTextToSize(String(text), CW - (indent || 0));
        lines.forEach(function (ln) { ensure(LH(size)); doc.text(ln, M + (indent || 0), y + LH(size) * 0.75); y += LH(size); });
        y += gap == null ? 1.5 : gap;
      }
      function heading(text, size) { ensure(LH(size) + 10); para(text, 'bold', size, GREEN, 2); }
      function rule() { doc.setDrawColor(LIGHT[0], LIGHT[1], LIGHT[2]); doc.setLineWidth(0.4); doc.line(M, y, W - M, y); y += 4; }

      /* page 1 */
      doc.addImage(logo.data, 'JPEG', M, 14, 42, 42 * logo.ratio);
      y = 34;
      para(Rt('recordTitle'), 'bold', 22, GREEN, 4);
      [[Rt('recordEmployee'), d.name], [Rt('recordJob'), d.jobTitle], [Rt('recordManager'), d.lineManager], [Rt('recordPassMark'), Rt('recordPassMarkValue')]].forEach(function (row) {
        font('bold', 10.5); col(GREY); doc.text(row[0], M, y + 3.5);
        var lines = doc.splitTextToSize(String(row[1]), CW - 42);
        font('normal', 10.5); doc.text(lines, M + 42, y + 3.5);
        y += Math.max(1, lines.length) * LH(10.5) + 1.5;
      });
      y += 4;

      var cols = [{ k: 'recordColSection', w: 66 }, { k: 'recordColScore', w: 18 }, { k: 'recordColPercent', w: 14 },
        { k: 'recordColAttempts', w: 24 }, { k: 'recordColDate', w: 34 }, { k: 'recordColVersion', w: 18 }];
      function rowCells(cells, style, size, fill) {
        font(style, size);
        var wrapped = cells.map(function (c, i) { return doc.splitTextToSize(String(c), cols[i].w - 3); });
        var h = Math.max.apply(null, wrapped.map(function (w) { return w.length; })) * LH(size) + 3.5;
        ensure(h);
        if (fill) { doc.setFillColor(fill[0], fill[1], fill[2]); doc.rect(M, y, CW, h, 'F'); }
        var x = M;
        wrapped.forEach(function (w, i) { doc.text(w, x + 1.5, y + 2 + LH(size) * 0.75); x += cols[i].w; });
        y += h;
        if (!fill) { doc.setDrawColor(LIGHT[0], LIGHT[1], LIGHT[2]); doc.setLineWidth(0.3); doc.line(M, y, W - M, y); }
      }
      col([255, 255, 255]); rowCells(cols.map(function (c) { return Rt(c.k); }), 'bold', 9, GREEN);
      col(GREY);
      C.order.forEach(function (sid) {
        var a = passedAttempt(sid), sec = C.sections[sid];
        col(GREY);
        rowCells([sec.section + '. ' + sec.title, Rt('resultScore', { score: a.score, total: a.total }), pct(a.score, a.total) + '%', a.n, fmtDate(a.finishedAt), a.quizVersion], 'normal', 9.5);
      });
      y += 6;

      var p = practicalSlide(), tc = S.tryCora, ims = p && passedAttempt(p.sid);
      var askQs = ims ? C.quizzes[p.sid].questions.filter(function (q) { return q.type === 'findIms'; }) : [];
      var askScore = askQs.filter(function (q) { return isCorrect(q, ims.answers[q.n]); }).length;
      var pr = tc.done ? Rt('recordPracticalDone', { date: fmtDate(tc.at) }) : tc.down ? Rt('recordImsDown', { date: fmtDate(tc.downAt) }) : '';
      [[Rt('recordPractical'), pr], [Rt('recordAskCora'), Rt('resultScore', { score: askScore, total: askQs.length })], [Rt('recordCompleted'), fmtDate(completedAt())]].concat(C.ack.items.map(function (it) {
        var a = S.ack[it.id] || {};
        return [it.document, a.ticked ? it.record + ', ' + fmtDate(a.at) : ''];
      })).forEach(function (row) {
        font('bold', 10.5); col(GREY); doc.text(row[0], M, y + 3.5);
        font('normal', 10.5); doc.text(doc.splitTextToSize(String(row[1]), CW - 62), M + 62, y + 3.5);
        y += LH(10.5) + 2;
      });
      y += 6;
      para(Rt('recordStatement'), 'bold', 11.5, GREY, 10);
      [Rt('recordSignEmployee'), Rt('recordSignManager')].forEach(function (label) {
        ensure(18);
        doc.setDrawColor(GREY[0], GREY[1], GREY[2]); doc.setLineWidth(0.3);
        doc.line(M, y + 10, M + 105, y + 10); doc.line(M + 120, y + 10, W - M, y + 10);
        font('normal', 9); col(GREY);
        doc.text(label, M, y + 14); doc.text(Rt('recordSignDate'), M + 120, y + 14);
        y += 22;
      });

      /* page 2 onwards: The Kensite Way answers, as given */
      doc.addPage(); y = 20;
      heading(Rt('recordPage2Title'), 18);
      rule();
      var R = S.reflect;
      function qa(q, a) { ensure(LH(9) + LH(10) + 2); para(q, 'bold', 9, GREY, 0.3); para(a || '', 'normal', 10, GREY, 2); }
      C.reflect.values.forEach(function (v, i) {
        heading(v.value, 12);
        if (v.before) qa(v.before.question, R.before[i]);
        if (v.afterClip) qa(v.afterClip.question, R.afterClip[i]);
        if (v.check) v.check.questions.forEach(function (q, j) { qa(q, (R.check[i] || [])[j]); });
        if (v.lookBack) { var lbr = R.lookBack[i] || {}; qa(v.lookBack.question, lbr.when); qa(v.lookBack.then, lbr.change); }
        y += 1;
      });
      heading(Rt('recordCommitment'), 12);
      qa(C.reflect.commitment.pick, R.commitment.value);
      qa(C.reflect.commitment.text, R.commitment.text);
      if (C.reflect.commitment.pledge) qa(C.reflect.commitment.pledge, R.commitment.pledge ? Rt('pledgeAgreed', { date: fmtDate(R.commitment.pledgeAt) }) : '');
      y += 4; rule();
      heading(C.cora.title, 14);
      C.cora.tasks.forEach(function (task) {
        var rec = S.cora[task.id] || {}, sec = C.sections[task.section];
        var asked = task.type === 'find' ? Rt('recordFound', { find: task.record || task.find }) : task.say ? Rt('recordAsked', { say: task.say }) : task.heading;
        ensure(LH(9) * 2 + LH(10) * 2 + 4);
        var did = rec.ticked && rec.answer && String(rec.answer).trim();
        para(Rt('sectionLabel', { n: sec.section, total: C.order.length }) + ': ' + sec.title + (did ? ', ' + fmtDate(rec.at) : ''), 'bold', 9, GREEN, 0.3);
        para(asked, 'bold', 9, GREY, 0.3);
        if (did) {
          para(task.answer.label, 'normal', 9, GREY, 0.3);
          para(rec.answer, 'normal', 10, GREY, 2.5);
        } else {
          para(Rt(task.type === 'find' ? 'recordImsDown' : 'recordCoraDown', { date: fmtDate(rec.downAt) }), 'normal', 10, GREY, 2.5);
        }
      });

      /* footer on every page */
      var n = doc.getNumberOfPages();
      for (var i = 1; i <= n; i++) {
        doc.setPage(i);
        doc.setDrawColor(GREEN[0], GREEN[1], GREEN[2]); doc.setLineWidth(0.8); doc.line(M, H - 22, W - M, H - 22);
        font('normal', 9); col(GREY);
        doc.text(doc.splitTextToSize(Rt('recordFooter'), CW - 22), M, H - 17);
        doc.text(Rt('recordPageOf', { n: i, total: n }), W - M, H - 17, { align: 'right' });
      }
      var iso = (completedAt() || nowIso()).slice(0, 10);
      doc.save(Rt('recordFileName', { name: d.name.replace(/[\\\/:*?"<>|]+/g, ' ').trim(), date: iso }));
    });
  }

  /* ------------------------------------------------------------------ screen: help */

  function screenHelp() {
    var block = function (h, p) { return '<div class="helpblock"><h2 class="sub">' + T(h) + '</h2><p>' + T(p) + '</p></div>'; };
    var body = '<div class="wrap narrow"><div class="panel">' +
      '<h1 class="screen">' + T('helpHeading') + '</h1>' +
      block('helpAskHeading', 'helpAsk') +
      block('helpImsHeading', 'helpIms') +
      block('helpCoraHeading', 'helpCora') +
      block('helpSavedHeading', 'helpSaved') +
      (S.details ? '<div class="helpblock"><h2 class="sub">' + T('helpDetailsHeading') + '</h2><p><a class="btn secondary" href="#/details">' + T('helpDetails') + '</a></p></div>' +
        '<div class="helpblock"><h2 class="sub">' + T('helpClearHeading') + '</h2><p>' + T('helpClearText') + '</p>' +
        '<p><button class="btn danger" data-act="clear">' + T('helpClear') + '</button></p></div>' : '') +
      '<div class="actions"><button class="btn" data-act="back">' + T('back') + '</button></div>' +
      '</div></div>';
    frame({ where: t('helpHeading'), body: body });
    app.querySelector('[data-act="back"]').addEventListener('click', function () { go(lastHash || '#/home'); });
    var clr = app.querySelector('[data-act="clear"]');
    if (clr) clr.addEventListener('click', function () {
      if (!window.confirm(t('clearConfirm'))) return;
      try { localStorage.removeItem(key()); } catch (e) { /* nothing saved */ }
      S = blankState();
      lastHash = '#/home';
      go('#/details');
    });
  }

  /* ------------------------------------------------------------------ start */

  function showContentError(problems) {
    var intro = C.settings && C.settings.text && C.settings.text.contentError;
    app.innerHTML = '<div class="wrap narrow content-error"><h1 class="screen">Kensite Re-induction</h1>' +
      (intro ? '<p>' + esc(intro) + '</p>' : '') + '<pre>' + esc(problems.join('\n')) + '</pre></div>';
  }

  loadContent().then(function (problems) {
    if (problems.length) return showContentError(problems);
    document.title = t('appTitle');
    loadState();
    window.addEventListener('hashchange', render);
    render();
  }).catch(function (e) { showContentError([e.message]); });
})();
