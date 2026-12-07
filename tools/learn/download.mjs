// The download page, public/download/index.html (/calcs/download/): the desktop installers of the latest GitHub release,
// with the visitor's operating system picked out. The page is static; a small script asks the GitHub releases API for the
// latest release and fills in the links, so it never needs regenerating for a new version. Without script (or if the API
// is unreachable) it links to the releases page and to the web app. Written by make_learn_pages.mjs (and so checked by
// its --check); web/e2e/seo-check.mjs checks its head, breadcrumb and links.
import { SITE, BASE, esc, head, header, crumbs, footer, breadcrumbs, SOFTWARE } from './render.mjs';

export const DOWNLOAD = `${SITE}/calcs/download/`;
export const DOWNLOAD_TITLE = 'Download CivilKit Calcs for Windows, macOS and Linux';
export const DOWNLOAD_DESCRIPTION = 'Download the free CivilKit Calcs desktop app for Windows, macOS or Linux, or run the same engineering calculation sheet in your browser. Open source, no account.';
const RELEASES = 'https://github.com/civilkit/civilkit-calcs/releases';
const API = 'https://api.github.com/repos/civilkit/civilkit-calcs/releases/latest';

/** The platforms, in display order: [id, heading, what the installer is]. */
const PLATFORMS = [
    ['mac', 'macOS', 'A disk image (.dmg) for Apple silicon and Intel Macs.'],
    ['win', 'Windows', 'An installer (.exe or .msi) for 64-bit Windows.'],
    ['linux', 'Linux', 'An AppImage, or a .deb or .rpm package, for 64-bit Intel/AMD and ARM.'],
];

const SCRIPT = `<script>
(function () {
  var API = ${JSON.stringify(API)};
  var RELEASES = ${JSON.stringify(RELEASES)};
  // Which platform is this? userAgentData where there is one, the user agent string otherwise. iPhone and iPad have no desktop app.
  var ua = navigator.userAgent || '';
  var plat = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '';
  var os = /iPhone|iPad|iPod/.test(ua) ? 'ios' : /Android/.test(ua) ? 'android' : /Mac/i.test(plat + ua) ? 'mac' : /Win/i.test(plat + ua) ? 'win' : /Linux|X11|CrOS/i.test(plat + ua) ? 'linux' : '';
  // What an asset file is: [platform, label, rank within the platform] (lower rank is recommended first).
  function classify(name) {
    var n = name.toLowerCase();
    if (/\\.dmg$/.test(n)) return ['mac', 'macOS disk image (.dmg)', 0];
    if (/\\.exe$/.test(n)) return ['win', 'Windows installer (.exe)', 0];
    if (/\\.msi$/.test(n)) return ['win', 'Windows installer (.msi)', 1];
    if (/\\.appimage$/.test(n)) return ['linux', /aarch64|arm64/.test(n) ? 'Linux ARM64 (AppImage)' : 'Linux x86-64 (AppImage)', 0];
    if (/\\.deb$/.test(n)) return ['linux', /aarch64|arm64/.test(n) ? 'Linux ARM64 (.deb)' : 'Linux x86-64 (.deb)', 1];
    if (/\\.rpm$/.test(n)) return ['linux', /aarch64|arm64/.test(n) ? 'Linux ARM64 (.rpm)' : 'Linux x86-64 (.rpm)', 2];
    return null;
  }
  function size(b) { return b > 1048576 ? (b / 1048576).toFixed(0) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
  function link(a, text) {
    var el = document.createElement('a');
    el.href = a.browser_download_url; el.textContent = text || a.name; el.rel = 'noopener';
    return el;
  }
  var names = { mac: 'macOS', win: 'Windows', linux: 'Linux', ios: 'iPhone or iPad', android: 'Android' };
  var hero = document.getElementById('dl-hero');
  var note = document.getElementById('dl-os');
  if (os && names[os]) note.textContent = 'This looks like ' + names[os] + '.';
  if (os === 'ios' || os === 'android') {
    hero.textContent = '';
    var p = document.createElement('p');
    p.textContent = 'There is no desktop app for ' + names[os] + '. Open Calcs in your browser and use Add to Home Screen to install it as an app.';
    hero.appendChild(p);
  }
  fetch(API, { headers: { Accept: 'application/vnd.github+json' } }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (rel) {
    var by = { mac: [], win: [], linux: [] };
    (rel.assets || []).forEach(function (a) { var c = classify(a.name); if (c) by[c[0]].push({ a: a, label: c[1], rank: c[2] }); });
    Object.keys(by).forEach(function (k) { by[k].sort(function (x, y) { return x.rank - y.rank || (x.label < y.label ? -1 : 1); }); });
    var ver = (rel.tag_name || '').replace(/^v/, '');
    document.getElementById('dl-version').textContent = ver ? 'Latest version: ' + ver + (rel.published_at ? ' (' + rel.published_at.slice(0, 10) + ')' : '') + '.' : '';
    // The recommended download for the visitor's platform.
    if (by[os] && by[os].length) {
      var top = by[os][0];
      var btn = link(top.a, 'Download for ' + names[os]);
      btn.className = 'button';
      hero.textContent = '';
      hero.appendChild(btn);
      var small = document.createElement('span');
      small.className = 'dl-small';
      small.textContent = ' ' + top.label + ', ' + size(top.a.size);
      hero.appendChild(small);
    }
    // The full list, by platform.
    ['mac', 'win', 'linux'].forEach(function (k) {
      var ul = document.getElementById('dl-' + k);
      if (!ul || !by[k].length) return;
      ul.textContent = '';
      by[k].forEach(function (x) { var li = document.createElement('li'); li.appendChild(link(x.a, x.label)); li.appendChild(document.createTextNode(' (' + size(x.a.size) + ')')); ul.appendChild(li); });
    });
    // Put the visitor's own platform first.
    var sect = document.getElementById('dl-' + os + '-section');
    if (sect && sect.parentNode) sect.parentNode.insertBefore(sect, sect.parentNode.firstChild);
  }).catch(function () {
    document.getElementById('dl-version').innerHTML = 'The list of downloads could not be loaded. Use the <a href="' + RELEASES + '/latest">latest release page</a>.';
  });
})();
</script>`;

const STYLE = `<style>
.dl-hero { margin: 1rem 0 0.25rem; min-height: 3rem; }
.dl-small, #dl-version, #dl-os { color: var(--dim); font-size: 0.9rem; }
.dl-grid { display: grid; gap: 1rem; }
.dl-grid section ul { margin: 0.25rem 0; padding-left: 1.2rem; }
</style>`;

const FAQ = [
    ['Is the desktop app different from the web app?', 'It runs the same calculation engine and the same sheets. The desktop app adds opening and saving files in place, opening worksheets by double-click, and use with no browser. Calculations are not sent to a server in either.'],
    ['Why does my computer warn me when I open it?', 'The installers are not code-signed yet, so macOS Gatekeeper and Windows SmartScreen show a warning for software they do not recognise. On macOS, right-click the app and choose Open the first time. On Windows, choose More info, then Run anyway. The source and the build are public, so you can check what you run or build it yourself.'],
    ['How do I know the download is the real one?', 'The files come straight from the GitHub release of the open source repository, built by the public workflow in that repository.'],
    ['Does it update itself?', 'Not yet. This page always lists the latest release; download and install over the old version.'],
    ['Is there a phone or tablet app?', 'Not from this page. Open Calcs in the browser on a phone or tablet and use Add to Home Screen to install it as an app.'],
];

export function renderDownloadPage() {
    const ld = {
        '@context': 'https://schema.org',
        '@graph': [
            breadcrumbs([['Download', DOWNLOAD]], []),
            { '@type': 'WebPage', name: DOWNLOAD_TITLE, url: DOWNLOAD, description: DOWNLOAD_DESCRIPTION, isPartOf: { '@type': 'WebSite', name: 'CivilKit', url: `${SITE}/` }, about: SOFTWARE },
            { '@type': 'FAQPage', mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
        ],
    };
    return `${head({ title: DOWNLOAD_TITLE, description: DOWNLOAD_DESCRIPTION, url: DOWNLOAD, ld }).replace('</head>', `${STYLE}\n</head>`)}
<body>
${header()}
<main id="main">
${crumbs([['Download']])}
<h1>Download CivilKit Calcs</h1>
<div class="lead">
<p>CivilKit Calcs is a free engineering calculation sheet with real units, plots, input forms and MATLAB-language blocks. It runs in your browser with nothing to install; the desktop app below is the same engine in its own window, for working with files on your computer.</p>
</div>
<div class="dl-hero" id="dl-hero"><a class="button" href="${RELEASES}/latest">Download the latest release</a></div>
<p><span id="dl-os"></span> <span id="dl-version"></span></p>
<p>No download needed: <a href="/calcs/">open Calcs in your browser</a>.</p>
<div class="dl-grid">
${PLATFORMS.map(([id, name, what]) => `<section id="dl-${id}-section">
<h2>${esc(name)}</h2>
<p>${esc(what)}</p>
<ul id="dl-${id}"><li><a href="${RELEASES}/latest">All files on the release page</a></li></ul>
</section>`).join('\n')}
</div>
<section>
<h2>Before you install</h2>
<ul>
<li>The installers are not code-signed yet, so your system will warn you the first time. The questions below say how to continue.</li>
<li>Free and open source (MIT licence). Older versions and the source are on the <a href="${RELEASES}">releases page</a>.</li>
<li>Your worksheets stay on your computer. Nothing is uploaded.</li>
</ul>
</section>
<section>
<h2>Questions</h2>
${FAQ.map(([q, a]) => `<h3>${esc(q)}</h3>\n<p>${esc(a)}</p>`).join('\n')}
</section>
<section>
<h2>More</h2>
<ul>
<li><a href="${BASE}">Calculators and guides</a>: ready-made templates that open as forms.</li>
<li><a href="/calcs/guide/">The user guide</a> and <a href="/calcs/whats-new/">what's new</a>.</li>
</ul>
</section>
</main>
${footer()}
${SCRIPT}
</body>
</html>
`;
}
