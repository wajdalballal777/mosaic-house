import { initLayout } from '../components/layout.js';
await initLayout();
// Open the policies accordion item that matches a footer link hash (e.g. /about#policies)
if (location.hash === '#policies') document.getElementById('policies')?.scrollIntoView();
