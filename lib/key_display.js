// Turns Vimium key notation ("yt", "<a-f>", "<c-s-left>", "T") into human-readable keycaps.
//
// A binding is a sequence of strokes ("yt" = y then t). Each stroke is one or more keycaps pressed
// together ("<a-f>" = Alt + F). Letters are shown in upper case like on a keyboard, so an upper case
// letter in the notation (which means Shift + letter) is shown as Shift + letter.
const KeyDisplay = {
  // Modifier names as printed on the keyboard of this platform.
  modifierNames: (() => {
    const ua = globalThis.navigator?.userAgent || "";
    if (/Mac/.test(ua)) return { a: "Option", c: "Ctrl", m: "Cmd", s: "Shift" };
    if (/Linux|X11|CrOS/.test(ua)) return { a: "Alt", c: "Ctrl", m: "Super", s: "Shift" };
    return { a: "Alt", c: "Ctrl", m: "Win", s: "Shift" };
  })(),

  namedKeys: {
    space: "Space",
    enter: "Enter",
    esc: "Esc",
    escape: "Esc",
    backspace: "Backspace",
    tab: "Tab",
    delete: "Del",
    insert: "Ins",
    home: "Home",
    end: "End",
    pageup: "PgUp",
    pagedown: "PgDn",
    left: "\u2190",
    up: "\u2191",
    right: "\u2192",
    down: "\u2193",
  },

  // Same grammar as KeyMappingsParser.parseKeySequence in background_scripts/commands.js.
  strokeRegexp: /^<((?:[a-z][a-z0-9]+)|(?:(?:[a-z]-)+(?:.|[a-z][a-z0-9]+)))>/i,

  // "<a-f>t" -> ["<a-f>", "t"]; "<<" -> ["<", "<"]
  splitStrokes(key) {
    const strokes = [];
    let rest = key;
    while (rest.length > 0) {
      const match = rest.match(this.strokeRegexp);
      const stroke = match ? match[0] : rest[0];
      strokes.push(stroke);
      rest = rest.slice(stroke.length);
    }
    return strokes;
  },

  // "<a-f>" -> ["Alt", "F"]; "T" -> ["Shift", "T"]; "^" -> ["^"]; "<space>" -> ["Space"]
  capsForStroke(stroke) {
    let mods = [];
    let base = stroke;
    const match = stroke.length > 2 && stroke.match(/^<((?:[a-z]-)*)(.+)>$/i);
    if (match) {
      mods = match[1].split("-").filter((m) => m);
      base = match[2];
    }
    const caps = mods.map((m) => this.modifierNames[m.toLowerCase()] || m);
    let label;
    if (base.length === 1) {
      const isUpperLetter = base !== base.toLowerCase();
      if (isUpperLetter && !caps.includes("Shift")) caps.push("Shift");
      label = base.toUpperCase();
    } else {
      label = this.namedKeys[base.toLowerCase()] ||
        (base.charAt(0).toUpperCase() + base.slice(1).toLowerCase());
    }
    caps.push(label);
    return caps;
  },

  // Returns [[caps of stroke 1], [caps of stroke 2], ...].
  toStrokes(key) {
    return this.splitStrokes(key).map((s) => this.capsForStroke(s));
  },

  // Plain text, e.g. "Alt+F" or "Y T".
  toText(key) {
    return this.toStrokes(key).map((caps) => caps.join("+")).join(" ");
  },

  escapeHtml(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  },

  // Markup used by the Vomnibar and the shortcut panel.
  toHtml(key) {
    const strokes = this.toStrokes(key).map((caps) =>
      `<span class="keystroke">${
        caps.map((c) => `<kbd class="keycap">${this.escapeHtml(c)}</kbd>`).join("")
      }</span>`
    );
    return `<span class="keycombo" title="${this.escapeHtml(this.toText(key))}">${
      strokes.join("")
    }</span>`;
  },
};

globalThis.KeyDisplay = KeyDisplay;
