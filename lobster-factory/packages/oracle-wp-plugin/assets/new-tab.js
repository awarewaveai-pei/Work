/* Setting links_new_tab (Frontend\NewTabLinks): a plain click on a link to another page opens it in a new tab.
 * Left alone: links within this page (#…), mailto/tel/javascript, downloads, links that already name a target,
 * modified clicks (the browser already decides), and the WordPress admin bar. */
(function () {
  'use strict';
  document.addEventListener('click', function (event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var link = event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if (!link || link.hasAttribute('download') || link.getAttribute('target') || link.closest('#wpadminbar')) return;
    var url;
    try { url = new URL(link.getAttribute('href'), document.baseURI); } catch (e) { return; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
    var here = window.location;
    if (url.origin === here.origin && url.pathname === here.pathname && url.search === here.search) return; // same page
    event.preventDefault();
    window.open(url.href, '_blank', 'noopener');
  });
})();
