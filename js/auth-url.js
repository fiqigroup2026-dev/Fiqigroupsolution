/*
 * Fiqi Group — keep the one-time sign-in link's details before the auth
 * library reads and clears them (akoon.html, furaha.html). A classic script,
 * loaded in <head> before the page's module, so it runs first; a file rather
 * than an inline <script>, so the Content Security Policy needs no exceptions.
 */
window.__authHash = location.hash;
window.__authQuery = location.search;
