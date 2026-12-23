// Built-in browser and operating-system shortcuts, so the shortcut panel can list them and warn
// before a Vimium key collides with one.
//
// level:
//   "reserved": the browser handles the key itself; web pages (and Vimium) never receive it.
//   "system":   the operating system takes the key first.
//   "browser":  a browser shortcut that a web page can override. Vimium's key wins on web pages,
//               but the browser's action is lost there.
//
// Keys are written like "Mod+Shift+T": Mod is Ctrl on Windows/Linux and Cmd on macOS.
// `browsers` / `os` limit an entry; leaving them out means all.
const BrowserShortcuts = {
  entries: [
    // Tabs and windows
    { spec: "Mod+T", action: "newTab", level: "reserved" },
    { spec: "Mod+N", action: "newWindow", level: "reserved" },
    { spec: "Mod+Shift+N", action: "newPrivateWindow", level: "reserved", browsers: ["chromium"] },
    { spec: "Mod+Shift+P", action: "newPrivateWindow", level: "reserved", browsers: ["firefox"] },
    { spec: "Mod+W", action: "closeTab", level: "reserved" },
    { spec: "Ctrl+F4", action: "closeTab", level: "reserved", os: ["windows", "linux"] },
    { spec: "Mod+Shift+W", action: "closeWindow", level: "reserved" },
    { spec: "Mod+Shift+T", action: "reopenTab", level: "reserved" },
    { spec: "Ctrl+Tab", action: "nextTab", level: "reserved" },
    { spec: "Ctrl+Shift+Tab", action: "prevTab", level: "reserved" },
    { spec: "Ctrl+PageDown", action: "nextTab", level: "reserved", os: ["windows", "linux"] },
    { spec: "Ctrl+PageUp", action: "prevTab", level: "reserved", os: ["windows", "linux"] },
    { spec: "Mod+1", action: "goToTab", level: "browser" },
    ...["2", "3", "4", "5", "6", "7", "8"].map((n) => ({
      spec: `Mod+${n}`,
      action: "goToTab",
      level: "browser",
      hidden: true,
    })),
    { spec: "Mod+9", action: "lastTab", level: "browser" },
    { spec: "Mod+Q", action: "quit", level: "reserved", os: ["mac"] },
    { spec: "Ctrl+Shift+Q", action: "quit", level: "reserved", os: ["linux"], browsers: ["chromium"] },
    { spec: "Ctrl+Q", action: "quit", level: "reserved", os: ["linux"], browsers: ["firefox"] },

    // Address bar and search
    { spec: "Mod+L", action: "addressBar", level: "browser" },
    { spec: "Alt+D", action: "addressBar", level: "browser", os: ["windows", "linux"] },
    { spec: "F6", action: "addressBar", level: "browser" },
    { spec: "Mod+K", action: "searchWeb", level: "browser" },
    { spec: "Ctrl+E", action: "searchWeb", level: "browser", os: ["windows", "linux"] },
    { spec: "Mod+F", action: "find", level: "browser" },
    { spec: "F3", action: "findNext", level: "browser" },
    { spec: "Mod+G", action: "findNext", level: "browser" },

    // Page
    { spec: "Mod+R", action: "reload", level: "browser" },
    { spec: "F5", action: "reload", level: "browser", os: ["windows", "linux"] },
    { spec: "Mod+Shift+R", action: "hardReload", level: "browser" },
    { spec: "Ctrl+F5", action: "hardReload", level: "browser", os: ["windows", "linux"] },
    { spec: "Mod+=", action: "zoomIn", level: "browser" },
    { spec: "Mod++", action: "zoomIn", level: "browser", hidden: true },
    { spec: "Mod+-", action: "zoomOut", level: "browser" },
    { spec: "Mod+0", action: "zoomReset", level: "browser" },
    { spec: "Esc", action: "stop", level: "browser" },
    { spec: "Mod+P", action: "print", level: "browser" },
    { spec: "Mod+S", action: "save", level: "browser" },
    { spec: "Mod+O", action: "openFile", level: "browser" },
    { spec: "Ctrl+U", action: "viewSource", level: "browser", os: ["windows", "linux"] },
    { spec: "Cmd+Alt+U", action: "viewSource", level: "browser", os: ["mac"] },
    { spec: "F11", action: "fullscreen", level: "browser", os: ["windows", "linux"] },
    { spec: "Cmd+Ctrl+F", action: "fullscreen", level: "browser", os: ["mac"] },

    // History navigation
    { spec: "Alt+Left", action: "back", level: "browser", os: ["windows", "linux"] },
    { spec: "Alt+Right", action: "forward", level: "browser", os: ["windows", "linux"] },
    { spec: "Cmd+[", action: "back", level: "browser", os: ["mac"] },
    { spec: "Cmd+]", action: "forward", level: "browser", os: ["mac"] },
    { spec: "Cmd+Left", action: "back", level: "browser", os: ["mac"] },
    { spec: "Cmd+Right", action: "forward", level: "browser", os: ["mac"] },
    { spec: "Alt+Home", action: "home", level: "browser", os: ["windows", "linux"] },
    { spec: "Cmd+Shift+H", action: "home", level: "browser", os: ["mac"] },

    // Bookmarks, history, downloads
    { spec: "Mod+D", action: "bookmark", level: "browser" },
    { spec: "Mod+Shift+D", action: "bookmarkAll", level: "browser" },
    { spec: "Ctrl+H", action: "history", level: "browser", os: ["windows", "linux"] },
    { spec: "Cmd+Y", action: "history", level: "browser", os: ["mac"], browsers: ["chromium"] },
    { spec: "Ctrl+J", action: "downloads", level: "browser", os: ["windows", "linux"], browsers: ["chromium"] },
    { spec: "Cmd+Shift+J", action: "downloads", level: "browser", os: ["mac"], browsers: ["chromium"] },
    { spec: "Ctrl+Shift+Y", action: "downloads", level: "browser", os: ["windows", "linux"], browsers: ["firefox"] },
    { spec: "Mod+Shift+B", action: "bookmarksBar", level: "browser" },
    { spec: "Mod+Shift+O", action: "bookmarksManager", level: "browser" },
    { spec: "Ctrl+Shift+Delete", action: "clearData", level: "browser", os: ["windows", "linux"] },
    { spec: "Cmd+Shift+Backspace", action: "clearData", level: "browser", os: ["mac"] },

    // Developer tools
    { spec: "F12", action: "devTools", level: "browser", os: ["windows", "linux"] },
    { spec: "Ctrl+Shift+I", action: "devTools", level: "browser", os: ["windows", "linux"] },
    { spec: "Ctrl+Shift+J", action: "console", level: "browser", os: ["windows", "linux"] },
    { spec: "Ctrl+Shift+C", action: "inspect", level: "browser", os: ["windows", "linux"] },
    { spec: "Cmd+Alt+I", action: "devTools", level: "browser", os: ["mac"] },
    { spec: "Cmd+Alt+J", action: "console", level: "browser", os: ["mac"] },
    { spec: "Cmd+Alt+C", action: "inspect", level: "browser", os: ["mac"] },

    // Menus
    { spec: "Alt+F", action: "menu", level: "browser", os: ["windows", "linux"], browsers: ["chromium"] },
    { spec: "Alt+E", action: "menu", level: "browser", os: ["windows", "linux"], browsers: ["chromium"] },
    { spec: "F10", action: "menu", level: "browser", os: ["windows", "linux"] },
    { spec: "Shift+Esc", action: "taskManager", level: "browser", os: ["windows", "linux"], browsers: ["chromium"] },
    ...["F", "E", "V", "S", "B", "T", "H"].map((letter) => ({
      spec: `Alt+${letter}`,
      action: "menuBar",
      level: "browser",
      os: ["windows", "linux"],
      browsers: ["firefox"],
    })),
    { spec: "Cmd+,", action: "settings", level: "browser", os: ["mac"] },

    // Operating system
    { spec: "Alt+F4", action: "closeApp", level: "system", os: ["windows", "linux"] },
    { spec: "Alt+Tab", action: "switchApps", level: "system", os: ["windows", "linux"] },
    { spec: "Alt+Space", action: "windowMenu", level: "system", os: ["windows"] },
    { spec: "Cmd+Tab", action: "switchApps", level: "system", os: ["mac"] },
    { spec: "Cmd+`", action: "switchWindows", level: "system", os: ["mac"] },
    { spec: "Cmd+Space", action: "spotlight", level: "system", os: ["mac"] },
    { spec: "Cmd+H", action: "hideApp", level: "system", os: ["mac"] },
    { spec: "Cmd+M", action: "minimize", level: "system", os: ["mac"] },
  ],

  namedKeys: {
    left: "left",
    right: "right",
    up: "up",
    down: "down",
    tab: "tab",
    pageup: "pageup",
    pagedown: "pagedown",
    home: "home",
    end: "end",
    esc: "escape",
    delete: "delete",
    backspace: "backspace",
    space: "space",
    enter: "enter",
  },

  // Which browser and OS this is. Brave, Edge, Opera and Vivaldi count as "chromium" for the
  // shortcut list; `name` is for display.
  detect() {
    const ua = globalThis.navigator?.userAgent || "";
    let name = "Chrome";
    let family = "chromium";
    if (/Firefox\//.test(ua)) {
      name = "Firefox";
      family = "firefox";
    } else if (globalThis.navigator?.brave) {
      name = "Brave";
    } else if (/Edg\//.test(ua)) {
      name = "Edge";
    } else if (/OPR\//.test(ua)) {
      name = "Opera";
    } else if (/Vivaldi/.test(ua)) {
      name = "Vivaldi";
    }
    let os = "windows";
    let osName = "Windows";
    if (/Mac/.test(ua)) {
      os = "mac";
      osName = "macOS";
    } else if (/CrOS/.test(ua)) {
      os = "linux";
      osName = "ChromeOS";
    } else if (/Linux|X11/.test(ua)) {
      os = "linux";
      osName = "Linux";
    }
    return { name, family, os, osName };
  },

  // "Mod+Shift+T" -> "<c-T>" (Windows/Linux) or "<m-T>" (macOS), using the same notation as
  // KeyboardUtils.getKeyCharString: modifiers in the order a, c, m, s; Shift is only written for
  // named keys, since a capital letter already implies it.
  specToKey(spec, os) {
    const parts = spec.split("+");
    // "Mod++" splits into ["Mod", "", ""]: the key is "+".
    let key = parts.pop();
    if (key == "" && parts[parts.length - 1] == "") {
      parts.pop();
      key = "+";
    }
    const mods = new Set();
    let shift = false;
    for (const p of parts) {
      if (p == "Mod") mods.add(os == "mac" ? "m" : "c");
      else if (p == "Ctrl") mods.add("c");
      else if (p == "Alt" || p == "Option") mods.add("a");
      else if (p == "Cmd" || p == "Win") mods.add("m");
      else if (p == "Shift") shift = true;
    }
    const named = this.namedKeys[key.toLowerCase()] || (/^F\d{1,2}$/.test(key) ? key.toLowerCase() : null);
    let keyChar;
    if (named) {
      keyChar = named;
      if (shift) mods.add("s");
    } else {
      keyChar = shift ? key.toUpperCase() : key.toLowerCase();
    }
    const ordered = ["a", "c", "m", "s"].filter((m) => mods.has(m));
    const full = [...ordered, keyChar].join("-");
    return full.length > 1 ? `<${full}>` : full;
  },

  // The entries for this browser and OS, each with its key in Vimium notation.
  list(env = this.detect()) {
    return this.entries
      .filter((e) => !e.browsers || e.browsers.includes(env.family))
      .filter((e) => !e.os || e.os.includes(env.os))
      .map((e) => ({ ...e, key: this.specToKey(e.spec, env.os) }));
  },

  // The built-in shortcut that a single-stroke Vimium key collides with, if any.
  find(key, env = this.detect()) {
    const normalized = this.normalize(key);
    return this.list(env).find((e) => this.normalize(e.key) == normalized) || null;
  },

  // Lower-cases modifier letters and sorts them, so "<C-A-x>" and "<a-c-x>" compare equal.
  normalize(key) {
    const m = key.match(/^<((?:[a-zA-Z]-)+)(.+)>$/);
    if (!m) return key;
    const mods = m[1].split("-").filter((x) => x).map((x) => x.toLowerCase()).sort();
    return `<${[...mods, m[2]].join("-")}>`;
  },
};

globalThis.BrowserShortcuts = BrowserShortcuts;
