// Mark the page as scripted. If script.js never starts (for example when index.html is opened
// straight from disk, where browsers block module scripts), fall back to the plain page.
document.documentElement.classList.add('js');
setTimeout(() => { if (!window.__vgBooted) document.documentElement.classList.remove('js'); }, 6000);
