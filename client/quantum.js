// Written by `npm run build` from the Quantum package in vendor/. Do not edit: see docs/brand.md.
/** Quantum's red-600, Revision's accent. */
export const RED = "oklch(0.6578 0.2311 29.37)";
/** The same red in sRGB, for a canvas or a file that takes only hex. */
export const RED_HEX = "#ff3e2f";
export const SHEET = `
:host>*{--primary:oklch(.5054 .1673 249.1);--primary-fill:oklch(.6305 .211 246.7);--default-fill:oklch(.2631 0 6.39);--on-default-fill:oklch(.982 0 0);--surface:#ffffff;--surface-dp01:#ffffff;--surface-dp08:#ffffff;--on-surface:#000000;--text-high:rgba(0, 0, 0, .87);--text-medium:rgba(0, 0, 0, .6);--text-disabled:rgba(0, 0, 0, .38);--divider:rgba(0, 0, 0, .12);--outline:rgba(0, 0, 0, .46);--disabled-fill:rgba(0, 0, 0, .12);--filled-field:rgba(0, 0, 0, .04);--scrim:rgba(0, 0, 0, .32);--shadow-8:0px 5px 5px -3px rgba(0, 0, 0, .2), 0px 8px 10px 1px rgba(0, 0, 0, .14), 0px 3px 14px 2px rgba(0, 0, 0, .12);--shadow-24:0px 11px 15px -7px rgba(0, 0, 0, .2), 0px 24px 38px 3px rgba(0, 0, 0, .14), 0px 9px 46px 8px rgba(0, 0, 0, .12);--shadow-fill-shade:25%;--shadow-fill-key:28%;--shadow-fill-ambient:44%;--space-4:4px;--space-8:8px;--space-12:12px;--space-16:16px;--space-24:24px;--shape-small:6px;--shape-medium:8px;--shape-chip:16px;--shape-full:50%;--shape-squircle:24px;--state-hover:.04;--state-focus:.12;--state-pressed:.12;--squircle-scale:1.24418;--squircle-shape:superellipse(1.39);--font-sans:system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif}
:host([data-feedback-page-theme="light"])>*{--primary:oklch(.8342 .0931 246);--primary-fill:oklch(.6305 .211 246.7);--default-fill:oklch(.982 0 0);--on-default-fill:oklch(.2631 0 6.39);--surface:#121212;--surface-dp01:#1e1e1e;--surface-dp08:#2e2e2e;--on-surface:#ffffff;--text-high:rgba(255, 255, 255, .87);--text-medium:rgba(255, 255, 255, .7);--text-disabled:rgba(255, 255, 255, .38);--divider:rgba(255, 255, 255, .12);--outline:rgba(255, 255, 255, .46);--disabled-fill:rgba(255, 255, 255, .12);--filled-field:rgba(255, 255, 255, .09);--scrim:rgba(0, 0, 0, .32);--shadow-fill-key:14%;--shadow-fill-ambient:22%}
.q-btn--solid{--q-s1:color-mix(in srgb, color-mix(in srgb, var(--q-fill, var(--primary-fill)), black var(--shadow-fill-shade)) var(--shadow-fill-ambient), transparent);--q-s0:color-mix(in srgb, color-mix(in srgb, var(--q-fill, var(--primary-fill)), black var(--shadow-fill-shade)) var(--shadow-fill-key), transparent);--shadow-fill-2:0px 1px 2px 0px var(--q-s0), 0px 3px 6px -1px var(--q-s1);--shadow-fill-4:0px 1px 3px 0px var(--q-s0), 0px 5px 10px -2px var(--q-s1);--shadow-fill-8:0px 2px 5px 0px var(--q-s0), 0px 10px 18px -4px var(--q-s1)}
.q-state{position:relative;overflow:hidden;-webkit-tap-highlight-color:transparent}
.q-state:before{content:"";position:absolute;inset:0;background:currentColor;opacity:0;pointer-events:none;transition:opacity 15ms linear;border-radius:inherit}
.q-state:hover:before{opacity:var(--state-hover)}
.q-state:focus-visible:before{opacity:var(--state-focus)}
.q-state:active:before{opacity:var(--state-pressed)}
.q-state.q-on-fill:hover:before{opacity:.08}
.q-state.q-on-fill:focus-visible:before,.q-state.q-on-fill:active:before{opacity:.24}
.q-focusable:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
.q-text{font-family:var(--font-sans)}
.q-text--sm{font-size:14px;line-height:20px;letter-spacing:.25px}
.q-text--primary{color:var(--text-high)}
.q-text--secondary{color:var(--text-medium)}
.q-title{margin:0;font-family:var(--font-sans);color:var(--text-high)}
.q-title--sm{font-size:20px;line-height:28px;letter-spacing:.15px}
.q-weight--medium{font-weight:500}
.q-btn{font-family:var(--font-sans);font-size:14px;font-weight:500;letter-spacing:.1px;line-height:20px;height:36px;min-width:64px;padding:0 var(--space-12);border:0;border-radius:var(--shape-small);background:transparent;color:var(--text-high);display:inline-flex;align-items:center;justify-content:center;gap:var(--space-8);cursor:pointer;box-sizing:border-box;vertical-align:middle;text-decoration:none;white-space:nowrap;transition:box-shadow .28s cubic-bezier(.4,0,.2,1)}
.q-btn--solid{--q-fill:var(--default-fill);background:var(--q-fill);color:var(--on-default-fill);padding:0 20px;box-shadow:var(--shadow-fill-2)}
.q-btn--solid:hover,.q-btn--solid:focus-visible{box-shadow:var(--shadow-fill-4)}
.q-btn--solid:active{box-shadow:var(--shadow-fill-8)}
.q-btn--outline{border:1px solid var(--divider);padding:0 19px}
:host([data-feedback-page-theme="light"]) .q-btn--solid:not(.q-btn--theme,.q-btn--danger,.q-btn--inverse){--shadow-fill-shade:100%}
.q-btn--lg{height:44px;padding:0 var(--space-16);font-size:16px}
.q-btn--lg.q-btn--solid{padding:0 var(--space-24)}
.q-btn--lg.q-btn--outline{padding:0 23px}
.q-btn:disabled{cursor:default;pointer-events:none}
.q-btn:disabled:not(.q-btn--loading){color:var(--text-disabled)}
.q-btn--solid:disabled:not(.q-btn--loading){background:var(--disabled-fill);box-shadow:none}
.q-icon-btn{--q-ink:var(--text-medium);--q-fill:var(--default-fill);--q-on-fill:var(--on-default-fill);width:40px;height:40px;flex:none;padding:0;border:0;border-radius:var(--shape-full);background:transparent;color:var(--q-ink);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;box-sizing:border-box;vertical-align:middle;overflow:visible;transition:box-shadow .28s cubic-bezier(.4,0,.2,1)}
.q-icon-btn:after{content:"";position:absolute;inset:min(0px,(100% - 48px) / 2)}
.q-icon-btn:disabled{cursor:default;pointer-events:none}
.q-icon-btn:disabled:not([aria-busy]){color:var(--text-disabled)}
.q-field{position:relative;display:inline-flex;flex-direction:column;width:280px;font-family:var(--font-sans)}
.q-field__box{position:relative;height:56px;border-radius:var(--shape-small);background:var(--filled-field)}
.q-field__box:before{content:"";position:absolute;inset:0;border:1px solid var(--outline);border-radius:inherit;pointer-events:none}
.q-field__box:hover{background:#00000014}
:host([data-feedback-page-theme="light"]) .q-field__box:hover{background:#ffffff21}
.q-field__box:hover:before{border-color:var(--text-high)}
.q-field__box:focus-within:before{border:2px solid var(--primary)}
.q-field__input{all:unset;box-sizing:border-box;width:100%;height:100%;padding:20px var(--space-16) 6px;font-size:16px;letter-spacing:.15px;color:var(--text-high);caret-color:var(--primary)}
.q-field--outline .q-field__box{background:transparent}
:host([data-feedback-page-theme="light"]) .q-field--outline .q-field__box{background:transparent}
.q-field--outline .q-field__input{padding:0 var(--space-16)}
@media(forced-colors:active){.q-btn--solid{border:1px solid ButtonText}}
.q-menu{--q-menu-ground:color-mix(in srgb, var(--surface-dp08) 88%, transparent);box-sizing:border-box;min-width:max(200px,var(--anchor-width));max-width:min(320px,var(--available-width));max-height:var(--available-height);overflow-y:auto;overscroll-behavior:contain;padding:var(--space-8);font-family:var(--font-sans);color:var(--text-high);background:var(--q-menu-ground);-webkit-backdrop-filter:blur(24px) saturate(1.8);backdrop-filter:blur(24px) saturate(1.8);box-shadow:0 0 0 1px var(--divider),var(--shadow-8);outline:0;transform-origin:var(--transform-origin);transition:opacity .15s cubic-bezier(.4,0,.2,1),transform .15s cubic-bezier(0,0,.2,1)}
.q-menu__item{position:relative;display:flex;align-items:center;gap:var(--space-16);box-sizing:border-box;min-height:44px;padding:var(--space-8) var(--space-16);border-radius:var(--shape-chip);color:inherit;text-decoration:none;cursor:pointer;user-select:none;outline:0;-webkit-tap-highlight-color:transparent;transition:opacity .15s linear}
.q-menu__item:is(:hover,:focus-visible){background:color-mix(in srgb,currentColor 8%,transparent)}
.q-menu__item:active{background:color-mix(in srgb,currentColor 14%,transparent)}
.q-menu__item:disabled{color:var(--text-disabled);background:none;cursor:default}
.q-menu>*,.q-menu [role=group]>*{transition:opacity .15s linear}
@media(prefers-reduced-transparency:reduce){.q-menu{background:var(--surface-dp08);-webkit-backdrop-filter:none;backdrop-filter:none}}
@media(prefers-reduced-motion:reduce){.q-menu{transition:none}}
@media(forced-colors:active){.q-menu{border:1px solid}.q-menu__item:is(:hover,:focus-visible){outline:2px solid Highlight;outline-offset:-2px}}
.q-btn,.q-field__box{--squircle-radius:var(--shape-small)}
.q-menu{--squircle-radius:24px}
.q-btn,.q-menu,.q-field__box{border-radius:var(--squircle-radius, var(--shape-squircle))}
@supports (corner-shape:superellipse(1)){.q-btn,.q-menu,.q-field__box{border-radius:calc(var(--squircle-radius, var(--shape-squircle)) * var(--squircle-scale));corner-shape:var(--squircle-shape)}.q-state:before,.q-field__box:before{corner-shape:inherit}}
`;
export const BUTTON = `
.q-fab{--q-s1:color-mix(in srgb, color-mix(in srgb, var(--q-fill, oklch(.6305 .211 246.7)), black 25%) 44%, transparent);--q-s0:color-mix(in srgb, color-mix(in srgb, var(--q-fill, oklch(.6305 .211 246.7)), black 25%) 28%, transparent);--shadow-fill-6:0px 2px 4px 0px var(--q-s0), 0px 8px 14px -3px var(--q-s1);--shadow-fill-8:0px 2px 5px 0px var(--q-s0), 0px 10px 18px -4px var(--q-s1);--shadow-fill-12:0px 3px 6px 0px var(--q-s0), 0px 14px 26px -6px var(--q-s1)}
.q-state{position:relative;overflow:hidden;-webkit-tap-highlight-color:transparent}
.q-state:before{content:"";position:absolute;inset:0;background:currentColor;opacity:0;pointer-events:none;transition:opacity 15ms linear;border-radius:inherit}
.q-state:hover:before{opacity:.04}
.q-state:focus-visible:before{opacity:.12}
.q-state:active:before{opacity:.12}
.q-state.q-on-fill:hover:before{opacity:.08}
.q-state.q-on-fill:focus-visible:before,.q-state.q-on-fill:active:before{opacity:.24}
.q-fab{--q-fill:oklch(.6578 .2311 29.37);width:56px;height:56px;border:0;border-radius:50%;background:var(--q-fill);color:#fff;box-shadow:var(--shadow-fill-6);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:box-shadow .28s cubic-bezier(.4,0,.2,1)}
.q-fab:hover,.q-fab:focus-visible{box-shadow:var(--shadow-fill-8)}
.q-fab:active{box-shadow:var(--shadow-fill-12)}
.q-fab--extended{width:auto;height:48px;border-radius:24px;padding:0 20px 0 12px;gap:12px;font-family:system-ui,Segoe UI,Roboto,Helvetica Neue,Arial,sans-serif;font-size:14px;font-weight:500;letter-spacing:.1px}
.q-fab--extended.q-fab--no-icon{padding:0 20px}
@supports (corner-shape:superellipse(1)){.q-state:before{corner-shape:inherit}}
`;
export const STUDIO = `
:host>*{--primary:oklch(.5054 .1673 249.1);--primary-fill:oklch(.6305 .211 246.7);--on-primary-fill:#ffffff;--default-fill:oklch(.2631 0 6.39);--on-default-fill:oklch(.982 0 0);--surface:#ffffff;--surface-dp01:#ffffff;--surface-dp24:#ffffff;--on-surface:#000000;--text-high:rgba(0, 0, 0, .87);--text-medium:rgba(0, 0, 0, .6);--text-disabled:rgba(0, 0, 0, .38);--divider:rgba(0, 0, 0, .12);--outline:rgba(0, 0, 0, .46);--disabled-fill:rgba(0, 0, 0, .12);--filled-field:rgba(0, 0, 0, .04);--scrim:rgba(0, 0, 0, .32);--red-600:oklch(.6578 .2311 29.37);--shadow-24:0px 11px 15px -7px rgba(0, 0, 0, .2), 0px 24px 38px 3px rgba(0, 0, 0, .14), 0px 9px 46px 8px rgba(0, 0, 0, .12);--shadow-fill-shade:25%;--shadow-fill-key:28%;--shadow-fill-ambient:44%;--space-8:8px;--space-12:12px;--space-16:16px;--space-24:24px;--shape-small:6px;--shape-medium:8px;--shape-squircle:24px;--state-hover:.04;--state-focus:.12;--state-pressed:.12;--squircle-scale:1.24418;--squircle-shape:superellipse(1.39);--font-sans:system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif}
:host(:not([data-site-theme="dark"]))>*{--primary:oklch(.8342 .0931 246);--primary-fill:oklch(.6305 .211 246.7);--on-primary-fill:#ffffff;--default-fill:oklch(.982 0 0);--on-default-fill:oklch(.2631 0 6.39);--surface:#121212;--surface-dp01:#1e1e1e;--surface-dp24:#383838;--on-surface:#ffffff;--text-high:rgba(255, 255, 255, .87);--text-medium:rgba(255, 255, 255, .7);--text-disabled:rgba(255, 255, 255, .38);--divider:rgba(255, 255, 255, .12);--outline:rgba(255, 255, 255, .46);--disabled-fill:rgba(255, 255, 255, .12);--filled-field:rgba(255, 255, 255, .09);--scrim:rgba(0, 0, 0, .32);--shadow-fill-key:14%;--shadow-fill-ambient:22%}
.q-btn--solid{--q-s1:color-mix(in srgb, color-mix(in srgb, var(--q-fill, var(--primary-fill)), black var(--shadow-fill-shade)) var(--shadow-fill-ambient), transparent);--q-s0:color-mix(in srgb, color-mix(in srgb, var(--q-fill, var(--primary-fill)), black var(--shadow-fill-shade)) var(--shadow-fill-key), transparent);--shadow-fill-2:0px 1px 2px 0px var(--q-s0), 0px 3px 6px -1px var(--q-s1);--shadow-fill-4:0px 1px 3px 0px var(--q-s0), 0px 5px 10px -2px var(--q-s1);--shadow-fill-8:0px 2px 5px 0px var(--q-s0), 0px 10px 18px -4px var(--q-s1)}
.q-state{position:relative;overflow:hidden;-webkit-tap-highlight-color:transparent}
.q-state:before{content:"";position:absolute;inset:0;background:currentColor;opacity:0;pointer-events:none;transition:opacity 15ms linear;border-radius:inherit}
.q-state:hover:before{opacity:var(--state-hover)}
.q-state:focus-visible:before{opacity:var(--state-focus)}
.q-state:active:before{opacity:var(--state-pressed)}
.q-state.q-on-fill:hover:before{opacity:.08}
.q-state.q-on-fill:focus-visible:before,.q-state.q-on-fill:active:before{opacity:.24}
.q-focusable:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
.q-text{font-family:var(--font-sans)}
.q-text--sm{font-size:14px;line-height:20px;letter-spacing:.25px}
.q-text--primary{color:var(--text-high)}
.q-title{margin:0;font-family:var(--font-sans);color:var(--text-high)}
.q-title--sm{font-size:20px;line-height:28px;letter-spacing:.15px}
.q-weight--medium{font-weight:500}
.q-btn{font-family:var(--font-sans);font-size:14px;font-weight:500;letter-spacing:.1px;line-height:20px;height:36px;min-width:64px;padding:0 var(--space-12);border:0;border-radius:var(--shape-small);background:transparent;color:var(--text-high);display:inline-flex;align-items:center;justify-content:center;gap:var(--space-8);cursor:pointer;box-sizing:border-box;vertical-align:middle;text-decoration:none;white-space:nowrap;transition:box-shadow .28s cubic-bezier(.4,0,.2,1)}
.q-btn--solid{--q-fill:var(--default-fill);background:var(--q-fill);color:var(--on-default-fill);padding:0 20px;box-shadow:var(--shadow-fill-2)}
.q-btn--solid:hover,.q-btn--solid:focus-visible{box-shadow:var(--shadow-fill-4)}
.q-btn--solid:active{box-shadow:var(--shadow-fill-8)}
.q-btn--outline{border:1px solid var(--divider);padding:0 19px}
.q-btn--theme{color:var(--primary)}
.q-btn--theme.q-btn--solid{--q-fill:var(--primary-fill);color:var(--on-primary-fill)}
:host(:not([data-site-theme="dark"])) .q-btn--solid:not(.q-btn--theme,.q-btn--danger,.q-btn--inverse){--shadow-fill-shade:100%}
.q-btn:disabled{cursor:default;pointer-events:none}
.q-btn:disabled:not(.q-btn--loading){color:var(--text-disabled)}
.q-btn--solid:disabled:not(.q-btn--loading){background:var(--disabled-fill);box-shadow:none}
.q-field{position:relative;display:inline-flex;flex-direction:column;width:280px;font-family:var(--font-sans)}
.q-field__box{position:relative;height:56px;border-radius:var(--shape-small);background:var(--filled-field)}
.q-field__box:before{content:"";position:absolute;inset:0;border:1px solid var(--outline);border-radius:inherit;pointer-events:none}
.q-field__box:hover{background:#00000014}
:host(:not([data-site-theme="dark"])) .q-field__box:hover{background:#ffffff21}
.q-field__box:hover:before{border-color:var(--text-high)}
.q-field__box:focus-within:before{border:2px solid var(--primary)}
.q-field__input{all:unset;box-sizing:border-box;width:100%;height:100%;padding:20px var(--space-16) 6px;font-size:16px;letter-spacing:.15px;color:var(--text-high);caret-color:var(--primary)}
.q-field--outline .q-field__box{background:transparent}
:host(:not([data-site-theme="dark"])) .q-field--outline .q-field__box{background:transparent}
.q-field--outline .q-field__input{padding:0 var(--space-16)}
@media(forced-colors:active){.q-btn--solid{border:1px solid ButtonText}}
.q-btn,.q-field__box{--squircle-radius:var(--shape-small)}
.q-btn,.q-field__box{border-radius:var(--squircle-radius, var(--shape-squircle))}
@supports (corner-shape:superellipse(1)){.q-btn,.q-field__box{border-radius:calc(var(--squircle-radius, var(--shape-squircle)) * var(--squircle-scale));corner-shape:var(--squircle-shape)}.q-state:before,.q-field__box:before{corner-shape:inherit}}
`;
export const OVERLAY = `
:host>*{--primary:oklch(.5054 .1673 249.1);--primary-fill:oklch(.6305 .211 246.7);--default-fill:oklch(.2631 0 6.39);--on-default-fill:oklch(.982 0 0);--surface:#ffffff;--surface-dp01:#ffffff;--surface-dp06:#ffffff;--error:#b00020;--on-surface:#000000;--text-high:rgba(0, 0, 0, .87);--text-medium:rgba(0, 0, 0, .6);--text-disabled:rgba(0, 0, 0, .38);--divider:rgba(0, 0, 0, .12);--outline:rgba(0, 0, 0, .46);--disabled-fill:rgba(0, 0, 0, .12);--filled-field:rgba(0, 0, 0, .04);--shadow-4:0px 2px 4px -1px rgba(0, 0, 0, .2), 0px 4px 5px 0px rgba(0, 0, 0, .14), 0px 1px 10px 0px rgba(0, 0, 0, .12);--shadow-6:0px 3px 5px -1px rgba(0, 0, 0, .2), 0px 6px 10px 0px rgba(0, 0, 0, .14), 0px 1px 18px 0px rgba(0, 0, 0, .12);--shadow-fill-shade:25%;--shadow-fill-key:28%;--shadow-fill-ambient:44%;--space-4:4px;--space-8:8px;--space-12:12px;--space-16:16px;--space-24:24px;--shape-small:6px;--shape-medium:8px;--shape-full:50%;--shape-squircle:24px;--state-hover:.04;--state-focus:.12;--state-pressed:.12;--squircle-scale:1.24418;--squircle-shape:superellipse(1.39);--font-sans:system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif}
:host([data-theme="dark"])>*{--primary:oklch(.8342 .0931 246);--primary-fill:oklch(.6305 .211 246.7);--default-fill:oklch(.982 0 0);--on-default-fill:oklch(.2631 0 6.39);--surface:#121212;--surface-dp01:#1e1e1e;--surface-dp06:#2c2c2c;--error:oklch(.8458 .0835 29.53);--on-surface:#ffffff;--text-high:rgba(255, 255, 255, .87);--text-medium:rgba(255, 255, 255, .7);--text-disabled:rgba(255, 255, 255, .38);--divider:rgba(255, 255, 255, .12);--outline:rgba(255, 255, 255, .46);--disabled-fill:rgba(255, 255, 255, .12);--filled-field:rgba(255, 255, 255, .09);--shadow-fill-key:14%;--shadow-fill-ambient:22%}
.q-btn--solid{--q-s1:color-mix(in srgb, color-mix(in srgb, var(--q-fill, var(--primary-fill)), black var(--shadow-fill-shade)) var(--shadow-fill-ambient), transparent);--q-s0:color-mix(in srgb, color-mix(in srgb, var(--q-fill, var(--primary-fill)), black var(--shadow-fill-shade)) var(--shadow-fill-key), transparent);--shadow-fill-2:0px 1px 2px 0px var(--q-s0), 0px 3px 6px -1px var(--q-s1);--shadow-fill-4:0px 1px 3px 0px var(--q-s0), 0px 5px 10px -2px var(--q-s1);--shadow-fill-8:0px 2px 5px 0px var(--q-s0), 0px 10px 18px -4px var(--q-s1)}
.q-state{position:relative;overflow:hidden;-webkit-tap-highlight-color:transparent}
.q-state:before{content:"";position:absolute;inset:0;background:currentColor;opacity:0;pointer-events:none;transition:opacity 15ms linear;border-radius:inherit}
.q-state:hover:before{opacity:var(--state-hover)}
.q-state:focus-visible:before{opacity:var(--state-focus)}
.q-state:active:before{opacity:var(--state-pressed)}
.q-state.q-on-fill:hover:before{opacity:.08}
.q-state.q-on-fill:focus-visible:before,.q-state.q-on-fill:active:before{opacity:.24}
.q-focusable:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
.q-text{font-family:var(--font-sans)}
.q-text--xs{font-size:12px;line-height:16px;letter-spacing:.4px}
.q-text--sm{font-size:14px;line-height:20px;letter-spacing:.25px}
.q-text--primary{color:var(--text-high)}
.q-text--secondary{color:var(--text-medium)}
.q-title{margin:0;font-family:var(--font-sans);color:var(--text-high)}
.q-title--sm{font-size:20px;line-height:28px;letter-spacing:.15px}
.q-weight--medium{font-weight:500}
.q-btn{font-family:var(--font-sans);font-size:14px;font-weight:500;letter-spacing:.1px;line-height:20px;height:36px;min-width:64px;padding:0 var(--space-12);border:0;border-radius:var(--shape-small);background:transparent;color:var(--text-high);display:inline-flex;align-items:center;justify-content:center;gap:var(--space-8);cursor:pointer;box-sizing:border-box;vertical-align:middle;text-decoration:none;white-space:nowrap;transition:box-shadow .28s cubic-bezier(.4,0,.2,1)}
.q-btn--solid{--q-fill:var(--default-fill);background:var(--q-fill);color:var(--on-default-fill);padding:0 20px;box-shadow:var(--shadow-fill-2)}
.q-btn--solid:hover,.q-btn--solid:focus-visible{box-shadow:var(--shadow-fill-4)}
.q-btn--solid:active{box-shadow:var(--shadow-fill-8)}
.q-btn--outline{border:1px solid var(--divider);padding:0 19px}
:host([data-theme="dark"]) .q-btn--solid:not(.q-btn--theme,.q-btn--danger,.q-btn--inverse){--shadow-fill-shade:100%}
.q-btn--lg{height:44px;padding:0 var(--space-16);font-size:16px}
.q-btn--lg.q-btn--solid{padding:0 var(--space-24)}
.q-btn--lg.q-btn--outline{padding:0 23px}
.q-btn:disabled{cursor:default;pointer-events:none}
.q-btn:disabled:not(.q-btn--loading){color:var(--text-disabled)}
.q-btn--solid:disabled:not(.q-btn--loading){background:var(--disabled-fill);box-shadow:none}
.q-icon-btn{--q-ink:var(--text-medium);--q-fill:var(--default-fill);--q-on-fill:var(--on-default-fill);width:40px;height:40px;flex:none;padding:0;border:0;border-radius:var(--shape-full);background:transparent;color:var(--q-ink);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;box-sizing:border-box;vertical-align:middle;overflow:visible;transition:box-shadow .28s cubic-bezier(.4,0,.2,1)}
.q-icon-btn:after{content:"";position:absolute;inset:min(0px,(100% - 48px) / 2)}
.q-icon-btn:disabled{cursor:default;pointer-events:none}
.q-icon-btn:disabled:not([aria-busy]){color:var(--text-disabled)}
.q-field{position:relative;display:inline-flex;flex-direction:column;width:280px;font-family:var(--font-sans)}
.q-field__box{position:relative;height:56px;border-radius:var(--shape-small);background:var(--filled-field)}
.q-field__box:before{content:"";position:absolute;inset:0;border:1px solid var(--outline);border-radius:inherit;pointer-events:none}
.q-field__box:hover{background:#00000014}
:host([data-theme="dark"]) .q-field__box:hover{background:#ffffff21}
.q-field__box:hover:before{border-color:var(--text-high)}
.q-field__box:focus-within:before{border:2px solid var(--primary)}
.q-field__input{all:unset;box-sizing:border-box;width:100%;height:100%;padding:20px var(--space-16) 6px;font-size:16px;letter-spacing:.15px;color:var(--text-high);caret-color:var(--primary)}
.q-field--outline .q-field__box{background:transparent}
:host([data-theme="dark"]) .q-field--outline .q-field__box{background:transparent}
.q-field--outline .q-field__input{padding:0 var(--space-16)}
.q-select{display:inline-flex;align-items:center;gap:var(--space-8);box-sizing:border-box;height:36px;min-width:144px;max-width:100%;padding:0 var(--space-16) 0 var(--space-12);border:0;border-radius:var(--shape-small);background:transparent;color:var(--text-high);font-family:var(--font-sans);font-size:14px;font-weight:400;letter-spacing:.25px;text-align:start;cursor:pointer}
.q-select--outline{border:1px solid var(--outline);padding:0 15px 0 11px}
.q-select--outline:hover{border-color:var(--text-high)}
.q-select:disabled{color:var(--text-disabled);cursor:default;pointer-events:none}
@media(forced-colors:active){.q-btn--solid{border:1px solid ButtonText}}
.q-btn,.q-field__box,.q-select{--squircle-radius:var(--shape-small)}
.q-btn,.q-field__box,.q-select{border-radius:var(--squircle-radius, var(--shape-squircle))}
@supports (corner-shape:superellipse(1)){.q-btn,.q-field__box,.q-select{border-radius:calc(var(--squircle-radius, var(--shape-squircle)) * var(--squircle-scale));corner-shape:var(--squircle-shape)}.q-state:before,.q-field__box:before{corner-shape:inherit}}
`;
