// Bookings page: Workshops, Book a Table, and Events & Parties — all on one page.
import { initLayout } from '../components/layout.js?v=20261208b';
import { t, L, getLang } from '../core/i18n.js?v=20261208b';
import { api, getSite } from '../core/api.js?v=20261208b';
import { cart } from '../core/cart.js?v=20261208b';
import { money, dayParts, dateLong, time, duration } from '../core/format.js?v=20261208b';
import { esc, icon, media, toast, tileIcon, setLoading, showFieldErrors, validateForm, errorMessage } from '../core/ui.js?v=20261208b';

await initLayout();
const $ = (s, r = document) => r.querySelector(s);
const params = new URLSearchParams(location.search);
const editKey = params.get('edit');
const editing = editKey ? cart.find(editKey) : null;
let site;
try { site = await getSite(); } catch { site = null; }
const policy = () => (site ? L(site.cancellationPolicy) : t('bookings.policyFallback'));
document.querySelectorAll('[data-cancel-policy]').forEach((el) => { el.textContent = policy(); });

// ------------------------------------------------------------------ tabs
const TYPES = ['workshops', 'table', 'events'];
const loaded = {};
function selectType(type, { scroll = true } = {}) {
  if (!TYPES.includes(type)) return;
  document.querySelectorAll('[data-type]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.type === type)));
  document.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== type; });
  if (location.hash !== `#${type}`) history.replaceState(null, '', `${location.pathname}${location.search}#${type}`);
  if (!loaded[type]) { loaded[type] = true; ({ workshops: initWorkshops, table: initTable, events: initEvents })[type](); }
  if (scroll) document.getElementById(`panel-${type}`).scrollIntoView({ behavior: 'smooth', block: 'start' });
}
document.querySelectorAll('[data-type]').forEach((b) => b.addEventListener('click', () => selectType(b.dataset.type)));
document.querySelectorAll('[data-goto]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); selectType(a.dataset.goto); }));
window.addEventListener('hashchange', () => selectType(location.hash.slice(1)));
// keyboard arrows on tablist
$('.booking-types').addEventListener('keydown', (e) => {
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const tabs = [...document.querySelectorAll('[data-type]')];
  const i = tabs.indexOf(document.activeElement);
  const dir = (e.key === 'ArrowRight') !== (getLang() === 'ar') ? 1 : -1;
  const next = tabs[(i + dir + tabs.length) % tabs.length];
  next.focus(); selectType(next.dataset.type, { scroll: false });
});

async function placeHold(body) {
  return api('/api/holds', { method: 'POST', body });
}

function holdError(err) {
  if (err.code === 'not_enough_seats') return t('errors.not_enough_seats_n', { n: err.details?.remaining ?? 0 });
  return errorMessage(err);
}

function afterAdd(goToCheckout) {
  if (goToCheckout) { location.href = '/cart?step=checkout'; return; }
  toast(t(editing ? 'bookings.updated' : 'bookings.added'), { action: { href: '/cart', label: t('cart.view') } });
  if (editing) setTimeout(() => { location.href = '/cart'; }, 600);
}

// ================================================================== WORKSHOPS
function initWorkshops() {
  const W = { workshops: [], sessions: [], filter: 'all', date: null, sessionId: null, guests: 1 };
  if (editing?.type === 'workshop') { W.sessionId = editing.sessionId; W.guests = editing.guests; }
  else if (params.get('session')) W.sessionId = params.get('session');
  const bar = $('[data-date-bar]');
  const cards = $('[data-session-cards]');
  const summary = $('[data-ws-summary]');

  const visible = () => W.sessions.filter((s) => W.filter === 'all' || s.workshopId === W.filter);
  const wsOf = (s) => W.workshops.find((w) => w.id === s.workshopId);

  function renderFilter() {
    $('[data-workshop-filter]').innerHTML = [{ id: 'all', name: { en: t('workshops.all'), ar: t('workshops.all') } }, ...W.workshops]
      .map((w) => `<button type="button" class="chip" data-wf="${w.id}" aria-pressed="${W.filter === w.id}">${esc(L(w.name))}</button>`).join('');
  }

  function renderDates() {
    const dates = [...new Set(visible().map((s) => s.date))];
    if (!dates.includes(W.date)) W.date = dates.find((d) => visible().some((s) => s.date === d && s.bookable)) || dates[0] || null;
    bar.innerHTML = dates.length ? dates.map((d) => {
      const p = dayParts(d);
      const n = visible().filter((s) => s.date === d && s.bookable).length;
      return `<button type="button" class="date-chip" role="option" data-date="${d}" aria-selected="${d === W.date}" ${n ? '' : 'data-full'}>
        <small>${esc(p.weekday)}</small><b>${p.day}</b><small>${esc(p.month)}</small><i>${n ? esc(t('workshops.sessionsN', { n })) : esc(t('workshops.full'))}</i></button>`;
    }).join('') : `<p class="muted">${esc(t('workshops.noDates'))}</p>`;
    bar.querySelector('[aria-selected="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }

  function renderCards() {
    const list = visible().filter((s) => s.date === W.date);
    if (!list.length) {
      cards.innerHTML = `<div class="empty">${tileIcon('calendar', 'terracotta')}<h3>${esc(t('workshops.noneTitle'))}</h3><p class="muted">${esc(t('workshops.noneText'))}</p></div>`;
      return;
    }
    cards.innerHTML = list.map((s) => {
      const w = wsOf(s);
      const selected = s.id === W.sessionId;
      const low = s.remaining <= 3;
      return `<article class="session-card ${selected ? 'is-selected' : ''}" data-session="${s.id}">
        <div class="session-card__media">${media(w.image, { ratio: '4 / 3', accent: 'terracotta', label: t('ph.project') })}</div>
        <div class="session-card__body">
          <div class="session-card__tags"><span class="badge badge--terracotta">${esc(t(`levels.${w.difficulty}`))}</span>
            <span class="badge ${w.experienceRequired ? 'badge--navy' : 'badge--turquoise'}">${esc(t(w.experienceRequired ? 'workshops.expRequired' : 'workshops.noExp'))}</span>
            <span class="badge">${esc(t('workshops.minAge', { n: w.minAge }))}</span></div>
          <h3>${esc(L(w.name))}</h3>
          <p class="muted">${esc(L(w.description))}</p>
          <dl class="meta-grid">
            <div><dt>${icon('calendar')}${esc(t('workshops.date'))}</dt><dd>${esc(dateLong(s.date))}</dd></div>
            <div><dt>${icon('clock')}${esc(t('workshops.time'))}</dt><dd>${esc(time(s.time))} · ${esc(duration(w.durationMinutes))}</dd></div>
            <div><dt>${icon('users')}${esc(t('workshops.groupSize'))}</dt><dd>${esc(t('workshops.maxN', { n: s.capacity }))}</dd></div>
            <div><dt>${icon('gift')}${esc(t('workshops.youMake'))}</dt><dd>${esc(L(w.makes))}</dd></div>
          </dl>
          <p class="small muted">${icon('check')} ${esc(t('workshops.included'))}: ${esc(L(w.includes))}</p>
        </div>
        <div class="session-card__aside">
          <span class="price">${money(s.priceFils)}<small>${esc(t('workshops.perPerson'))}</small></span>
          <span class="badge ${s.bookable ? (low ? 'badge--terracotta' : 'badge--turquoise') : 'badge--navy'}">${esc(s.bookable ? t('workshops.seatsLeft', { n: s.remaining }) : t('workshops.full'))}</span>
          <button class="btn ${selected ? 'btn--ghost' : 'btn--book'} btn--sm" type="button" data-pick="${s.id}" ${s.bookable ? '' : 'disabled'}>${esc(selected ? t('workshops.selected') : t('workshops.select'))}</button>
        </div>
      </article>`;
    }).join('');
  }

  function renderSummary() {
    const s = W.sessions.find((x) => x.id === W.sessionId);
    if (!s) {
      summary.innerHTML = `<h3>${esc(t('summary.title'))}</h3><p class="muted">${esc(t('workshops.pickPrompt'))}</p><p class="policy small">${icon('info')}<span>${esc(policy())}</span></p>`;
      return;
    }
    const w = wsOf(s);
    // When editing, the customer's own held seats count as available
    const ownSeats = editing?.sessionId === s.id ? editing.guests : 0;
    const max = Math.max(1, Math.min(20, s.remaining + ownSeats));
    W.guests = Math.min(Math.max(1, W.guests), max);
    summary.innerHTML = `
      <h3>${esc(t('summary.title'))}</h3>
      <p class="summary-name">${esc(L(w.name))}</p>
      <dl class="summary-rows">
        <div><dt>${esc(t('workshops.date'))}</dt><dd>${esc(dateLong(s.date))}</dd></div>
        <div><dt>${esc(t('workshops.time'))}</dt><dd>${esc(time(s.time))}</dd></div>
        <div><dt>${esc(t('workshops.duration'))}</dt><dd>${esc(duration(w.durationMinutes))}</dd></div>
        <div><dt>${esc(t('workshops.pricePP'))}</dt><dd>${money(s.priceFils)}</dd></div>
      </dl>
      <div class="summary-guests"><span>${esc(t('workshops.participants'))}</span>
        <div class="stepper"><button type="button" data-g="-1" ${W.guests <= 1 ? 'disabled' : ''} aria-label="${esc(t('cart.decrease'))}">−</button><output>${W.guests}</output><button type="button" data-g="1" ${W.guests >= max ? 'disabled' : ''} aria-label="${esc(t('cart.increase'))}">+</button></div></div>
      <p class="small muted">${esc(t('workshops.seatsLeft', { n: s.remaining }))}</p>
      <div class="summary-total"><span>${esc(t('summary.total'))}</span><strong>${money(s.priceFils * W.guests)}</strong></div>
      <div class="summary-actions">
        <button class="btn btn--book btn--block" type="button" data-ws-pay>${esc(t(editing ? 'bookings.saveChanges' : 'bookings.payNow'))}</button>
        ${editing ? '' : `<button class="btn btn--ghost btn--block" type="button" data-ws-add>${esc(t('bookings.addToCart'))}</button>`}
      </div>
      <p class="policy small">${icon('info')}<span><b>${esc(t('bookings.cancellation'))}:</b> ${esc(policy())}</span></p>`;
  }

  async function load() {
    cards.innerHTML = '<div class="skeleton" style="height:220px"></div><div class="skeleton" style="height:220px"></div>';
    try {
      const data = await api('/api/workshops?days=42');
      W.workshops = data.workshops; W.sessions = data.sessions;
      const pre = W.sessions.find((s) => s.id === W.sessionId);
      if (pre) W.date = pre.date; else W.sessionId = null;
      renderFilter(); renderDates(); renderCards(); renderSummary();
    } catch {
      cards.innerHTML = `<div class="notice notice--error">${esc(t('errors.loadFailed'))}</div>`;
    }
  }

  async function add(goToCheckout, btn) {
    const s = W.sessions.find((x) => x.id === W.sessionId);
    if (!s) return;
    setLoading(btn, true);
    try {
      const hold = await placeHold({ kind: 'workshop', sessionId: s.id, guests: W.guests, replaceHoldId: editing?.holdId });
      cart.addBooking({ type: 'workshop', holdId: hold.holdId, sessionId: s.id, guests: W.guests }, editing?.key);
      afterAdd(goToCheckout);
    } catch (err) {
      toast(holdError(err), { type: 'error' });
      await load();
    } finally { setLoading(btn, false); }
  }

  $('[data-workshop-filter]').addEventListener('click', (e) => { const b = e.target.closest('[data-wf]'); if (!b) return; W.filter = b.dataset.wf; renderFilter(); renderDates(); renderCards(); });
  bar.addEventListener('click', (e) => { const b = e.target.closest('[data-date]'); if (!b) return; W.date = b.dataset.date; renderDates(); renderCards(); });
  cards.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pick]'); if (!b) return;
    W.sessionId = b.dataset.pick; renderCards(); renderSummary();
    if (matchMedia('(max-width: 900px)').matches) summary.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  summary.addEventListener('click', (e) => {
    const g = e.target.closest('[data-g]'); if (g) { W.guests += Number(g.dataset.g); renderSummary(); }
    const pay = e.target.closest('[data-ws-pay]'); if (pay) add(!editing, pay);
    const a = e.target.closest('[data-ws-add]'); if (a) add(false, a);
  });
  document.addEventListener('langchange', () => { if (W.workshops.length) { renderFilter(); renderDates(); renderCards(); renderSummary(); } });
  load();
}

// ================================================================== BOOK A TABLE
function initTable() {
  const T = { projects: [], maxGuests: 8, mode: 'solo', guests: 1, projectId: null, date: null, time: null, days: [], slots: [] };
  if (editing?.type === 'table') Object.assign(T, { mode: editing.guests > 1 ? 'group' : 'solo', guests: editing.guests, projectId: editing.projectId, date: editing.date, time: editing.time });
  const summary = $('[data-table-summary]');

  function progress() {
    const done = [true, !!T.projectId, !!T.date, !!T.time];
    document.querySelectorAll('[data-step-ind]').forEach((li, i) => {
      li.classList.toggle('is-done', done[i] && (i === 0 || done[i]));
      li.classList.toggle('is-current', done.indexOf(false) === i);
    });
  }

  function renderGuests() {
    document.querySelectorAll('input[name="mode"]').forEach((r) => { r.checked = r.value === T.mode; });
    $('[data-guest-count]').hidden = T.mode !== 'group';
    $('[data-guests-out]').textContent = T.guests;
    $('[data-guests="-1"]').disabled = T.guests <= 2;
    $('[data-guests="1"]').disabled = T.guests >= T.maxGuests;
    $('[data-max-guests-note]').innerHTML = `${esc(t('table.s1.maxNote', { n: T.maxGuests }))} <a href="#events" data-goto-events>${esc(t('table.s1.bigger'))}</a>`;
  }

  function renderProjects() {
    $('[data-projects]').innerHTML = T.projects.map((p) => `
      <label class="project-card choice">
        <input type="radio" name="project" value="${p.id}" ${T.projectId === p.id ? 'checked' : ''}>
        <span class="choice__body">
          ${media(p.image, { ratio: '4 / 3', accent: 'saffron', label: t('ph.project') })}
          <span class="project-card__text"><b>${esc(L(p.name))}</b><small class="muted">${esc(L(p.description))}</small>
            <span class="project-card__meta"><span class="price">${money(Math.round(p.price * 1000))}<small> ${esc(t('table.perGuest'))}</small></span><span>${icon('clock')}${esc(duration(p.minutes))}</span></span></span>
          <span class="choice__radio"></span>
        </span>
      </label>`).join('');
  }

  function renderDates() {
    $('[data-table-dates]').innerHTML = T.days.map((d) => {
      const p = dayParts(d.date);
      const disabled = !d.available;
      return `<button type="button" class="date-chip" role="option" data-tdate="${d.date}" aria-selected="${T.date === d.date}" ${disabled ? 'disabled' : ''}>
        <small>${esc(p.weekday)}</small><b>${p.day}</b><small>${esc(p.month)}</small><i>${esc(!d.open ? t('table.closed') : disabled ? t('workshops.full') : t('table.open'))}</i></button>`;
    }).join('');
  }

  function renderSlots() {
    const el = $('[data-table-slots]');
    if (!T.date) { el.innerHTML = `<p class="muted">${esc(t('table.s4.pickDate'))}</p>`; return; }
    if (!T.slots.length) { el.innerHTML = `<p class="muted">${esc(t('table.s4.none'))}</p>`; return; }
    el.innerHTML = T.slots.map((s) => `<button type="button" class="slot" data-slot="${s.time}" aria-pressed="${T.time === s.time}" ${s.bookable || (editing && editing.date === T.date && editing.time === s.time) ? '' : 'disabled'}>
      <b>${esc(time(s.time))}</b><small>${esc(s.bookable ? t('table.seatsFree', { n: s.remaining }) : t('workshops.full'))}</small></button>`).join('');
  }

  function renderSummary() {
    const p = T.projects.find((x) => x.id === T.projectId);
    const unit = p ? Math.round(p.price * 1000) : 0;
    const ready = p && T.date && T.time;
    summary.innerHTML = `
      <h3>${esc(t('summary.title'))}</h3>
      <dl class="summary-rows">
        <div><dt>${esc(t('table.steps.guests'))}</dt><dd>${esc(t(T.guests === 1 ? 'table.guestOne' : 'table.guestsN', { n: T.guests }))}</dd></div>
        <div><dt>${esc(t('table.steps.project'))}</dt><dd>${p ? esc(L(p.name)) : `<span class="muted">${esc(t('table.notChosen'))}</span>`}</dd></div>
        <div><dt>${esc(t('table.steps.date'))}</dt><dd>${T.date ? esc(dateLong(T.date)) : `<span class="muted">${esc(t('table.notChosen'))}</span>`}</dd></div>
        <div><dt>${esc(t('table.steps.time'))}</dt><dd>${T.time ? esc(time(T.time)) : `<span class="muted">${esc(t('table.notChosen'))}</span>`}</dd></div>
        ${p ? `<div><dt>${esc(t('table.estTime'))}</dt><dd>${esc(duration(p.minutes))}</dd></div>
        <div><dt>${esc(t('table.pricePerGuest'))}</dt><dd>${money(unit)}</dd></div>` : ''}
      </dl>
      <div class="summary-total"><span>${esc(t('summary.total'))}</span><strong>${money(unit * T.guests)}</strong></div>
      <div class="summary-actions">
        <button class="btn btn--book btn--block" type="button" data-t-pay ${ready ? '' : 'disabled'}>${esc(t(editing ? 'bookings.saveChanges' : 'bookings.payNow'))}</button>
        ${editing ? '' : `<button class="btn btn--ghost btn--block" type="button" data-t-add ${ready ? '' : 'disabled'}>${esc(t('bookings.addToCart'))}</button>`}
      </div>
      ${ready ? '' : `<p class="small muted">${esc(t('table.completeSteps'))}</p>`}
      <p class="policy small">${icon('info')}<span><b>${esc(t('bookings.cancellation'))}:</b> ${esc(policy())}</span></p>`;
    progress();
  }

  async function loadDays() {
    try {
      T.days = (await api(`/api/table/calendar?guests=${T.guests}`)).days;
      if (T.date && !T.days.find((d) => d.date === T.date && d.available) && !editing) { T.date = null; T.time = null; }
      renderDates();
      if (T.date) await loadSlots();
    } catch { $('[data-table-dates]').innerHTML = `<p class="notice notice--error">${esc(t('errors.loadFailed'))}</p>`; }
  }
  async function loadSlots() {
    $('[data-table-slots]').innerHTML = '<div class="skeleton" style="height:64px"></div>';
    try {
      T.slots = (await api(`/api/table/slots?date=${T.date}&guests=${T.guests}`)).slots;
      if (T.time && !T.slots.find((s) => s.time === T.time && (s.bookable || editing))) T.time = null;
    } catch { T.slots = []; }
    renderSlots(); renderSummary();
  }

  async function add(goToCheckout, btn) {
    setLoading(btn, true);
    try {
      const hold = await placeHold({ kind: 'table', projectId: T.projectId, date: T.date, time: T.time, guests: T.guests, replaceHoldId: editing?.holdId });
      cart.addBooking({ type: 'table', holdId: hold.holdId, projectId: T.projectId, date: T.date, time: T.time, guests: T.guests }, editing?.key);
      afterAdd(goToCheckout);
    } catch (err) {
      toast(holdError(err), { type: 'error' });
      T.time = null; await loadSlots();
    } finally { setLoading(btn, false); }
  }

  const panel = $('[data-panel="table"]');
  panel.addEventListener('change', (e) => {
    if (e.target.name === 'mode') {
      T.mode = e.target.value; T.guests = T.mode === 'solo' ? 1 : Math.max(2, T.guests);
      renderGuests(); renderSummary(); loadDays();
    }
    if (e.target.name === 'project') { T.projectId = e.target.value; renderSummary(); }
  });
  panel.addEventListener('click', (e) => {
    const g = e.target.closest('[data-guests]');
    if (g) { T.guests = Math.max(2, Math.min(T.maxGuests, T.guests + Number(g.dataset.guests))); renderGuests(); renderSummary(); clearTimeout(T.timer); T.timer = setTimeout(loadDays, 250); }
    const d = e.target.closest('[data-tdate]');
    if (d) { T.date = d.dataset.tdate; T.time = null; renderDates(); loadSlots(); }
    const s = e.target.closest('[data-slot]');
    if (s) { T.time = s.dataset.slot; renderSlots(); renderSummary(); if (matchMedia('(max-width: 900px)').matches) summary.scrollIntoView({ behavior: 'smooth' }); }
    if (e.target.closest('[data-goto-events]')) { e.preventDefault(); selectType('events'); }
  });
  summary.addEventListener('click', (e) => {
    const pay = e.target.closest('[data-t-pay]'); if (pay) add(!editing, pay);
    const a = e.target.closest('[data-t-add]'); if (a) add(false, a);
  });
  document.addEventListener('langchange', () => { if (T.projects.length) { renderGuests(); renderProjects(); renderDates(); renderSlots(); renderSummary(); } });

  (async () => {
    try {
      const data = await api('/api/table/projects');
      T.projects = data.projects; T.maxGuests = data.maxGuests;
      renderGuests(); renderProjects(); renderSummary();
      await loadDays();
    } catch { $('[data-projects]').innerHTML = `<p class="notice notice--error">${esc(t('errors.loadFailed'))}</p>`; }
  })();
}

// ================================================================== EVENTS
function initEvents() {
  const form = $('[data-enquiry-form]');
  const ICONS = { birthday: 'cake', bridal: 'sparkle', corporate: 'briefcase', school: 'school' };
  const ACC = ['pink', 'saffron', 'turquoise', 'terracotta'];
  let ev;

  function render() {
    $('[data-occasions]').innerHTML = ev.occasions.map((o, i) => `
      <button type="button" class="occasion" data-occasion="${o.id}" style="--accent:var(--${ACC[i]})">
        ${tileIcon(ICONS[o.id] || 'sparkle', ACC[i])}<b>${esc(L(o.name))}</b><span>${esc(L(o.text))}</span></button>`).join('');
    $('[data-packages]').innerHTML = ev.packages.map((p, i) => `
      <article class="package ${p.popular ? 'package--popular' : ''}" style="--accent:var(--${['turquoise', 'saffron', 'terracotta'][i]})">
        ${p.popular ? `<span class="package__flag">${esc(t('events.popular'))}</span>` : ''}
        ${media(`event.${p.id}`, { ratio: '16 / 10', accent: ['turquoise', 'saffron', 'terracotta'][i], label: t('ph.event') })}
        <div class="package__body">
          <h3>${esc(L(p.name))}</h3>
          <p class="package__price"><small>${esc(t('events.from'))}</small> ${money(Math.round(p.fromPrice * 1000))}</p>
          <dl class="package__facts">
            <div><dt>${icon('users')}</dt><dd>${esc(t('events.guestsRange', { min: p.guests.min, max: p.guests.max }))}</dd></div>
            <div><dt>${icon('clock')}</dt><dd>${esc(duration(p.durationMinutes))}</dd></div>
            <div><dt>${icon('palette')}</dt><dd>${esc(L(p.activities))}</dd></div>
            <div><dt>${icon('pin')}</dt><dd>${esc(p.locations.map((l) => t(`events.location.${l}`)).join(' · '))}</dd></div>
          </dl>
          <ul class="package__list">${(p.includes[getLang()] || p.includes.en).map((x) => `<li>${icon('check')}<span>${esc(x)}</span></li>`).join('')}</ul>
          <button class="btn ${p.popular ? 'btn--book' : 'btn--ghost'} btn--block" type="button" data-enquire="${p.id}">${esc(t('events.enquire'))}</button>
        </div>
      </article>`).join('');
    const typeSel = $('#ev-type');
    const curType = typeSel.value;
    typeSel.innerHTML = `<option value="">${esc(t('form.choose'))}</option>` + ev.occasions.map((o) => `<option value="${o.id}">${esc(L(o.name))}</option>`).join('');
    typeSel.value = curType;
    const pkgSel = $('#ev-package');
    const curPkg = pkgSel.value;
    pkgSel.innerHTML = `<option value="">${esc(t('events.form.notSure'))}</option>` + ev.packages.map((p) => `<option value="${p.id}">${esc(L(p.name))}, ${esc(t('events.from'))} ${money(Math.round(p.fromPrice * 1000))}</option>`).join('');
    pkgSel.value = curPkg;
  }

  const tomorrow = new Date(Date.now() + 3 * 3600_000 + 86400_000).toISOString().slice(0, 10);
  $('#ev-date').min = tomorrow;
  form.addEventListener('change', (e) => {
    if (e.target.name === 'location') {
      const ext = form.querySelector('input[name=location]:checked').value === 'external';
      form.querySelector('[data-field="locationDetails"]').hidden = !ext;
    }
  });
  $('[data-panel="events"]').addEventListener('click', (e) => {
    const p = e.target.closest('[data-enquire]');
    const o = e.target.closest('[data-occasion]');
    if (p) $('#ev-package').value = p.dataset.enquire;
    if (o) $('#ev-type').value = o.dataset.occasion;
    if (p || o) { document.getElementById('event-enquiry').scrollIntoView({ behavior: 'smooth' }); setTimeout(() => $('#ev-name').focus({ preventScroll: true }), 500); }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errors = validateForm(form);
    const date = $('#ev-date').value;
    if (date && date < tomorrow) errors.preferredDate = 'date_in_past';
    const g = Number($('#ev-guests').value);
    if ($('#ev-guests').value && (g < 2 || g > 200)) errors.guests = 'guests_range';
    if (showFieldErrors(form, errors)) return;
    const fd = Object.fromEntries(new FormData(form));
    const body = { ...fd, guests: g, lang: getLang() };
    if (body.location !== 'external') delete body.locationDetails;
    const btn = form.querySelector('[type=submit]');
    setLoading(btn, true);
    try {
      const res = await api('/api/enquiries', { method: 'POST', body });
      form.hidden = true;
      const ok = $('[data-enquiry-success]');
      ok.hidden = false;
      ok.innerHTML = `${tileIcon('check', 'turquoise')}<h3>${esc(t('events.success.title'))}</h3><p>${esc(t('events.success.text', { ref: res.reference }))}</p>
        <button class="btn btn--ghost btn--sm" type="button" data-new-enquiry>${esc(t('events.success.another'))}</button>`;
      ok.querySelector('[data-new-enquiry]').addEventListener('click', () => { form.reset(); form.hidden = false; ok.hidden = true; form.querySelector('[data-field="locationDetails"]').hidden = true; });
      ok.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (err) {
      if (err.details?.fields) showFieldErrors(form, err.details.fields);
      else toast(errorMessage(err), { type: 'error' });
    } finally { setLoading(btn, false); }
  });

  document.addEventListener('langchange', () => { if (ev) render(); });
  (async () => {
    try { ev = await api('/api/events'); render(); }
    catch { $('[data-packages]').innerHTML = `<p class="notice notice--error">${esc(t('errors.loadFailed'))}</p>`; }
  })();
}

// ------------------------------------------------------------------ boot
const initial = location.hash.slice(1);
const editType = editing ? (editing.type === 'workshop' ? 'workshops' : 'table') : null;
if (editType) selectType(editType);
else if (TYPES.includes(initial)) selectType(initial, { scroll: true });
else if (params.get('session')) selectType('workshops');
else {
  // No type chosen yet: show the three choices and preload workshops below them without jumping.
  selectType('workshops', { scroll: false });
}
if (editing) toast(t('bookings.editing'));
