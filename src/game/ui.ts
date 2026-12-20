// DOM helpers, modal and toast.


export const $ = (id: string): any => document.getElementById(id);
export const modal = { acts: {} as Record<string, () => void> };
export function openModal(html, acts, cls = '') { const box = $('modalBox'); box.className = 'box panel' + (cls ? ' ' + cls : ''); box.innerHTML = html; modal.acts = acts || {}; $('modal').classList.remove('hidden'); }
export function closeModal() { $('modal').classList.add('hidden'); modal.acts = {}; }
$('modal').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && modal.acts[b.dataset.act]) modal.acts[b.dataset.act](); else if (e.target === $('modal') && modal.acts.cancel) modal.acts.cancel(); });
export let toastT = 0;
export function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 1800); }
