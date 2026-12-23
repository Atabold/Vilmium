// Appearance settings shared by every piece of Vimium UI: the Vomnibar, the HUD, the shortcut
// panel, link hints, the options page and the toolbar popup.
//
// - uiTheme: "system" (follow the OS), "light" or "dark".
// - uiAccent: a #rrggbb color.
// - uiScale, uiCorners, uiFont: size, corner shape and typeface of the UI.
// - hintStyle, hintSize: how link hints are drawn.
// - vomnibarPosition, hudPosition: where the Vomnibar and the HUD sit on the page.
//
// The UI's colors are written with CSS light-dark(), so switching theme only means setting
// `color-scheme` on the right element. Iframes (Vomnibar, HUD, panel) must use the same
// color-scheme as their <iframe> element in the page, or the browser paints them with an opaque
// background. applyToFrame() keeps the iframe element in sync for that reason.
//
// Every other choice becomes a data-vimium-* attribute; the stylesheets (pages/ui_tokens.css,
// content_scripts/vimium.css) hold the values for each one.
const VimiumTheme = {
  themes: ["system", "light", "dark"],

  // Preset accents offered in the shortcut panel and on the options page.
  accentPresets: [
    { name: "Violet", color: "#7c5cff" },
    { name: "Blue", color: "#3b82f6" },
    { name: "Teal", color: "#0f9f95" },
    { name: "Green", color: "#2f9e5b" },
    { name: "Amber", color: "#d99021" },
    { name: "Rose", color: "#e0517a" },
    { name: "Graphite", color: "#6b6b7b" },
  ],

  defaultTheme: "system",
  defaultAccent: "#7c5cff",

  // Setting name -> { key in current(), allowed values (the first is the default) }.
  choices: {
    uiScale: { key: "scale", values: ["medium", "small", "large"] },
    uiCorners: { key: "corners", values: ["round", "soft", "sharp"] },
    uiFont: { key: "font", values: ["system", "mono", "serif"] },
    hintStyle: { key: "hintStyle", values: ["keycap", "solid", "outline", "classic"] },
    hintSize: { key: "hintSize", values: ["medium", "small", "large"] },
    vomnibarPosition: { key: "vomnibar", values: ["top", "center"] },
    hudPosition: { key: "hud", values: ["right", "center", "left"] },
  },

  isValidAccent(value) {
    return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
  },

  // Turns a set of raw setting values into the values the UI uses, replacing anything missing or
  // invalid with its default. `raw` defaults to the saved settings.
  resolve(raw = null) {
    const loaded = globalThis.Settings?.isLoaded?.();
    const get = (name) => raw ? raw[name] : (loaded ? Settings.get(name) : undefined);
    let theme = get("uiTheme");
    let accent = get("uiAccent");
    if (!this.themes.includes(theme)) theme = this.defaultTheme;
    if (!this.isValidAccent(accent)) accent = this.defaultAccent;
    const values = {
      theme,
      accent: accent.toLowerCase(),
      onAccent: this.contrastColor(accent),
      colorScheme: theme === "system" ? "light dark" : theme,
    };
    for (const [name, choice] of Object.entries(this.choices)) {
      const value = get(name);
      values[choice.key] = choice.values.includes(value) ? value : choice.values[0];
    }
    return values;
  },

  // Returns the current appearance values, falling back to defaults if settings aren't loaded.
  current() {
    return this.resolve();
  },

  // White or near-black text, whichever reads better on the given background color.
  contrastColor(hex) {
    const channel = (i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
    // Contrast against white vs. against #16151c.
    const vsWhite = 1.05 / (luminance + 0.05);
    const vsDark = (luminance + 0.05) / (0.0087 + 0.05);
    return vsWhite >= vsDark * 0.82 ? "#ffffff" : "#16151c";
  },

  // Applies the appearance to an element whose subtree is Vimium UI (an extension page's root, or
  // the link hints container inside a web page).
  apply(el, values = this.current()) {
    if (!el) return;
    values = { ...this.resolve({}), ...values };
    el.dataset.vimiumTheme = values.theme;
    el.style.colorScheme = values.colorScheme;
    el.style.setProperty("--vimium-accent", values.accent);
    el.style.setProperty("--vimium-on-accent", values.onAccent);
    el.dataset.vimiumScale = values.scale;
    el.dataset.vimiumCorners = values.corners;
    el.dataset.vimiumFont = values.font;
    el.dataset.vimiumHintStyle = values.hintStyle;
    el.dataset.vimiumHintSize = values.hintSize;
    el.dataset.vimiumHud = values.hud;
    el.dataset.vimiumVomnibar = values.vomnibar;
  },

  // Keeps an <iframe> element in the page matched with the page loaded inside it: its
  // color-scheme, and where it sits (Vomnibar and HUD positions; see content_scripts/vimium.css).
  applyToFrame(iframeEl, values = this.current()) {
    if (!iframeEl) return;
    values = { ...this.resolve({}), ...values };
    iframeEl.style.colorScheme = values.colorScheme;
    iframeEl.dataset.vimiumHud = values.hud;
    iframeEl.dataset.vimiumVomnibar = values.vomnibar;
    iframeEl.dataset.vimiumScale = values.scale;
  },

  // For extension pages: style the document now and whenever the settings change.
  async syncDocument(el = document.documentElement) {
    this.apply(el);
    await Settings.onLoaded();
    this.apply(el);
    Settings.addEventListener("change", () => this.apply(el));
  },
};

globalThis.VimiumTheme = VimiumTheme;
