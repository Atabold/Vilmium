// Translations for Vimium's UI. Strings live in i18n/<code>.json, one flat object per language.
// English (en.json) is the source and the fallback for any missing string.
//
// The browser's chrome.i18n API can't be used: it only follows the browser's language, while
// Vimium lets the user pick one ("uiLanguage" setting, "auto" = follow the browser).
//
// Extension pages (panel, Vomnibar, HUD, options, popup) and the background page load the JSON
// files directly. Content scripts don't need translations: everything they show goes through the
// HUD page, which translates it (see translateHud).
const VimiumI18n = {
  // The most spoken languages worldwide, plus Italian. `name` is the language's own name.
  languages: [
    { code: "en", name: "English" },
    { code: "zh", name: "中文" },
    { code: "hi", name: "हिन्दी" },
    { code: "es", name: "Español" },
    { code: "fr", name: "Français" },
    { code: "ar", name: "العربية", rtl: true },
    { code: "bn", name: "বাংলা" },
    { code: "pt", name: "Português" },
    { code: "ru", name: "Русский" },
    { code: "ur", name: "اردو", rtl: true },
    { code: "id", name: "Bahasa Indonesia" },
    { code: "de", name: "Deutsch" },
    { code: "ja", name: "日本語" },
    { code: "it", name: "Italiano" },
  ],

  code: "en",
  strings: {},
  fallback: {},
  loadedSetting: null,
  cache: {},

  isRtl(code = this.code) {
    return !!this.languages.find((l) => l.code == code)?.rtl;
  },

  // "auto" (or an unknown value) follows the browser's preferred languages.
  resolveCode(setting) {
    const known = (code) => this.languages.some((l) => l.code == code);
    if (setting && setting != "auto" && known(setting)) return setting;
    const preferred = (globalThis.navigator?.languages?.length
      ? navigator.languages
      : [globalThis.navigator?.language || "en"]);
    for (const tag of preferred) {
      const primary = String(tag).toLowerCase().split("-")[0];
      if (known(primary)) return primary;
    }
    return "en";
  },

  async fetchStrings(code) {
    if (this.cache[code]) return this.cache[code];
    try {
      const response = await fetch(chrome.runtime.getURL(`i18n/${code}.json`));
      this.cache[code] = await response.json();
    } catch (error) {
      console.error(`Vimium: couldn't load the ${code} translation.`, error);
      this.cache[code] = {};
    }
    return this.cache[code];
  },

  // Resolves once a language has been loaded (see load()).
  ready() {
    return this.loadPromise || Promise.resolve();
  },

  load(setting = "auto") {
    this.loadPromise = this.loadNow(setting);
    return this.loadPromise;
  },

  async loadNow(setting) {
    const code = this.resolveCode(setting);
    this.fallback = await this.fetchStrings("en");
    this.strings = code == "en" ? this.fallback : await this.fetchStrings(code);
    this.code = code;
    this.loadedSetting = setting;
    this.hudPatterns = null;
  },

  // Returns the string for `key` with {placeholders} filled in. Values are inserted as given; when
  // the result is used as HTML, the caller escapes them first.
  t(key, params = {}) {
    let s = this.strings[key] ?? this.fallback[key] ?? key;
    for (const [name, value] of Object.entries(params)) {
      s = s.split(`{${name}}`).join(String(value));
    }
    return s;
  },

  has(key) {
    return key in this.strings || key in this.fallback;
  },

  // The short description of a command, e.g. "Open a link in a new tab".
  commandDesc(command) {
    const key = `cmd.${command.name}`;
    const s = this.strings[key] ?? this.fallback[key] ?? command.desc ?? command.name;
    return s.replace(/\.$/, "");
  },

  // Translates elements marked with data-i18n (text), data-i18n-html (trusted markup from our own
  // translation files), data-i18n-placeholder, data-i18n-title and data-i18n-aria-label.
  apply(root = document) {
    for (const el of root.querySelectorAll("[data-i18n]")) {
      el.textContent = this.t(el.dataset.i18n);
    }
    for (const el of root.querySelectorAll("[data-i18n-html]")) {
      el.innerHTML = this.t(el.dataset.i18nHtml);
    }
    for (const attr of ["placeholder", "title", "aria-label"]) {
      const dataName = "i18n" + attr.split("-").map((p) => p[0].toUpperCase() + p.slice(1)).join("");
      for (const el of root.querySelectorAll(`[data-i18n-${attr}]`)) {
        el.setAttribute(attr, this.t(el.dataset[dataName]));
      }
    }
    if (root == document) {
      document.documentElement.lang = this.code;
      document.documentElement.dir = this.isRtl() ? "rtl" : "ltr";
    }
  },

  // For extension pages: load the chosen language, translate the page, and do it again when the
  // setting changes. `onChange` is called after each (re)translation.
  async syncDocument(onChange) {
    // Set before the first await, so ready() covers loading the settings too.
    this.loadPromise = Settings.onLoaded().then(() => this.loadNow(Settings.get("uiLanguage")));
    await this.loadPromise;
    this.apply();
    onChange?.();
    Settings.addEventListener("change", async () => {
      const setting = Settings.get("uiLanguage");
      if (setting == this.loadedSetting) return;
      await this.load(setting);
      this.apply();
      onChange?.();
    });
  },

  // Messages that content scripts show in the HUD, in English. The HUD page matches incoming text
  // against these and shows the translation. {x} matches any text, which is carried over.
  hudMessages: {
    "hud.openCurrent": "Open link in current tab",
    "hud.openNew": "Open link in new tab",
    "hud.openNewSwitch": "Open link in new tab and switch to it",
    "hud.openMultiple": "Open multiple links in new tabs",
    "hud.copyUrl": "Copy link URL to Clipboard",
    "hud.openIncognito": "Open link in incognito window",
    "hud.download": "Download link URL",
    "hud.copyText": "Copy link text",
    "hud.hover": "Hover link",
    "hud.focus": "Focus link",
    "hud.collecting": "Collecting hints...",
    "hud.noLinkToYank": "No link to yank",
    "hud.noTextToYank": "No text to yank",
    "hud.noLinks": "No links to select",
    "hud.hitEnter": "Hit <Enter> to proceed...",
    "hud.createMark": "Create mark...",
    "hud.goToMark": "Go to mark...",
    "hud.createdGlobalMark": "Created global mark {x}",
    "hud.createdLocalMark": "Created local mark {x}",
    "hud.jumpedLocalMark": "Jumped to local mark {x}",
    "hud.localMarkNotSet": "Local mark not set {x}",
    "hud.jumpedGlobalMark": "Jumped to global mark {x}",
    "hud.globalMarkNotSet": "Global mark not set {x}",
    "hud.noQuery": "No query to find",
    "hud.noMatchesFor": "No matches for {x}",
    "hud.insertMode": "Insert mode",
    "hud.passNextKey": "Pass next key",
    "hud.normalPassKeysOff": "Normal mode (pass keys disabled)",
    "hud.noInputs": "There are no inputs to focus",
    "hud.visualMode": "Visual mode",
    "hud.visualLineMode": "Visual mode (line)",
    "hud.caretMode": "Caret mode",
    "hud.noSelection": "No usable selection, entering caret mode...",
    "hud.createSelection": "Create a selection before entering visual mode",
    "hud.yankedChars": "Yanked {n} character{s}",
    "hud.yanked": "Yanked {x}",
    "hud.muting": "Muting {n} tab(s)",
    "hud.unmutingAll": "Unmuting all muted tabs",
    "hud.unmuted": "Unmuted tab",
    "hud.muted": "Muted tab",
  },

  compileHudPatterns() {
    const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    this.hudPatterns = Object.entries(this.hudMessages).map(([key, english]) => {
      const names = [];
      const source = english.split(/(\{[a-z]+\})/).map((part) => {
        const m = part.match(/^\{([a-z]+)\}$/);
        if (m) {
          names.push(m[1]);
          return "(.*?)";
        }
        return escape(part);
      }).join("");
      return { key, regexp: new RegExp(`^${source}$`), names };
    });
  },

  // Translates one HUD message. Link-hint indicators may end with the typed text (`: "ab"`) and a
  // period; both are kept around the translated part.
  translateHud(text) {
    if (typeof text != "string" || !text) return text;
    if (!this.hudPatterns) this.compileHudPatterns();
    let body = text;
    let tail = "";
    const typed = body.match(/^(.*?)(: ".*")(\.?)$/s);
    if (typed) {
      body = typed[1];
      tail = typed[2] + typed[3];
    } else if (body.endsWith(".") && !body.endsWith("...")) {
      body = body.slice(0, -1);
      tail = ".";
    }
    for (const pattern of this.hudPatterns) {
      const m = body.match(pattern.regexp);
      if (!m) continue;
      // Not loaded yet, or missing: keep the English text rather than showing a key.
      if (!this.has(pattern.key)) return text;
      const params = {};
      pattern.names.forEach((name, i) => params[name] = m[i + 1]);
      return this.t(pattern.key, params) + tail;
    }
    return text;
  },
};

globalThis.VimiumI18n = VimiumI18n;
