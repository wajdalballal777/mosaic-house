// Runs before the page paints. If we arrived through a page transition, a pale veil (pure CSS)
// fades away immediately — the page is never hidden while scripts load.
try {
  if (sessionStorage.getItem('mh.tt')) {
    sessionStorage.removeItem('mh.tt');
    document.documentElement.classList.add('tt-arrive');
    setTimeout(function () { document.documentElement.classList.remove('tt-arrive'); }, 700);
  }
  var l = localStorage.getItem('mh.lang');
  if (l === 'ar') { document.documentElement.lang = 'ar'; document.documentElement.dir = 'rtl'; }
} catch (e) { /* storage blocked */ }
