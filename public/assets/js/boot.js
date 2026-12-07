// Runs before the page paints: if we arrived through a tile transition, keep the screen covered
// until the tiles fade away (prevents a flash of the new page under the tiles).
try {
  if (sessionStorage.getItem('mh.tt')) {
    document.documentElement.classList.add('tt-pending');
    setTimeout(function () { document.documentElement.classList.remove('tt-pending'); }, 1500); // safety net
  }
  var l = localStorage.getItem('mh.lang');
  if (l === 'ar') { document.documentElement.lang = 'ar'; document.documentElement.dir = 'rtl'; }
} catch (e) { /* storage blocked */ }
