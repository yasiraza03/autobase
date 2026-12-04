export type ThemePref = "light" | "dark" | "system";
export const THEME_COOKIE = "ab_theme";

/**
 * Runs synchronously in <head> before first paint: resolves the saved
 * preference (cookie) or the OS setting and sets data-theme on <html>.
 * Also follows OS changes while the preference is "system".
 */
export const THEME_SCRIPT = `(function(){try{var d=document.documentElement;var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=([^;]*)/);var p=m?decodeURIComponent(m[1]):"system";var q=window.matchMedia("(prefers-color-scheme: dark)");var apply=function(){var pref=d.getAttribute("data-theme-pref")||"system";d.setAttribute("data-theme",pref==="system"?(q.matches?"dark":"light"):pref)};d.setAttribute("data-theme-pref",p);apply();q.addEventListener("change",apply)}catch(e){}})()`;
