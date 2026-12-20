// Device detection: touch input (phones/tablets) gets on-screen fine-tune buttons and lighter graphics defaults.
// Add ?touch to the URL to try the touch controls on a desktop browser.
export const TOUCH = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch');
/** Phones and tablets: lower render scale, smaller shadow map, ambient occlusion off by default. */
export const LOW_POWER = TOUCH;
/** Small screens (phones, either orientation): the compact HUD layout in style.css uses the same query. */
export const COMPACT = matchMedia('(max-width: 760px), (max-height: 520px)');
document.documentElement.classList.toggle('touch', TOUCH);
