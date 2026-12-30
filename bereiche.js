/* Bereiche: die Seite hinter den vier Punkten. Je Bereich eine Kachel mit Symbol, Name und dem, was dort gerade ansteht.
   Die Symbole sind einfarbig und im Strich der Tableiste gezeichnet. */
import { el } from "./ui.js";

const s = (i) => `<svg class="ti" viewBox="0 0 24 24" aria-hidden="true">${i}</svg>`;
const SYMBOL = {
  projekte: "<svg class=\"ti\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path class=\"l lid1\" d=\"M7.85 3H16.15\"/><path class=\"l lid2\" d=\"M5.55 6.713H18.55\"/><path class=\"bodyo\" d=\"M5.4 10.363H18.6A1.5 1.5 0 0 1 20.1 11.963L19.2 19A2.4 2.4 0 0 1 16.8 21.2H7.2A2.4 2.4 0 0 1 4.8 19L3.9 11.963A1.5 1.5 0 0 1 5.4 10.363Z\"/></svg>",
  artefakte: "<svg class=\"ti\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><g class=\"back\"><rect class=\"s\" x=\"10.575\" y=\"3.8\" width=\"9.675\" height=\"12.825\" rx=\"2.4\" transform=\"rotate(6 15.413 10.213)\"/></g><g class=\"front\"><rect class=\"cut\" x=\"3.8\" y=\"7.725\" width=\"9.85\" height=\"12.825\" rx=\"2.4\" transform=\"rotate(-6 8.725 14.138)\"/><rect class=\"bg\" x=\"3.8\" y=\"7.725\" width=\"9.85\" height=\"12.825\" rx=\"2.4\" transform=\"rotate(-6 8.725 14.138)\"/><rect class=\"s\" x=\"3.8\" y=\"7.725\" width=\"9.85\" height=\"12.825\" rx=\"2.4\" transform=\"rotate(-6 8.725 14.138)\"/></g></svg>",
  tag: "<svg class=\"ti\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path class=\"bodyo star\" d=\"M11.23 4.94Q12.00 3.40 12.77 4.94L14.30 7.97Q14.76 8.90 15.78 9.05L19.14 9.57Q20.84 9.83 19.62 11.04L17.20 13.43Q16.47 14.15 16.64 15.17L17.19 18.52Q17.47 20.22 15.94 19.43L12.92 17.87Q12.00 17.40 11.08 17.87L8.06 19.43Q6.53 20.22 6.81 18.52L7.36 15.17Q7.53 14.15 6.80 13.43L4.38 11.04Q3.16 9.83 4.86 9.57L8.22 9.05Q9.24 8.90 9.70 7.97z\"/></svg>",
  kartei: s('<path class="l" d="M7.2 4.4H16.8"/><rect class="s" x="3.6" y="7.6" width="16.8" height="12.4" rx="2.8"/><path class="l" d="M8 13.8H16"/>'),
  kalender: s('<rect class="s" x="3.8" y="5" width="16.4" height="15.2" rx="3.2"/><path class="l" d="M3.8 10H20.2M8.2 3V6.4M15.8 3V6.4"/>'),
  skills: s('<path class="s" d="M12 3.4L13.9 9.2A1.6 1.6 0 0 0 14.8 10.1L20.6 12L14.8 13.9A1.6 1.6 0 0 0 13.9 14.8L12 20.6L10.1 14.8A1.6 1.6 0 0 0 9.2 13.9L3.4 12L9.2 10.1A1.6 1.6 0 0 0 10.1 9.2Z"/>'),
  gedaechtnis: s('<path class="s" d="M12 6.2C10.4 4.8 7.6 4.3 4 4.5V18.2C7.6 18 10.4 18.5 12 19.9C13.6 18.5 16.4 18 20 18.2V4.5C16.4 4.3 13.6 4.8 12 6.2ZM12 6.2V19.9"/>'),
};
/* liste(): [{ k, name, stand, run }] · stand ist kurz, z. B. „14 fällig“ */
export const createBereiche = (liste) => ({
  nodes: async () => [el("div.kacheln", {}, ...(await liste()).map((b) => el("button.kachel", { type: "button", "data-go": b.k, onclick: b.run },
    el("span", { html: SYMBOL[b.k] }), el("b", { text: b.name }), el("small", { text: b.stand || "" }))))],
});
