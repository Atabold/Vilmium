// The shortcut panel. Shows the active key bindings, lets the user search them and change any key
// in place, lists the browser's own shortcuts, turns Vimium on or off for the current site, and
// holds the appearance settings (theme, accent, language, how the panel opens).
//
// Key changes are saved by rewriting the user's "keyMappings" setting as a complete list
// ("unmapAll" followed by one "map" line per binding). The background page re-parses it and
// publishes the result in chrome.storage.session ("keyBindings"), which this page listens to.

import "./all_content_scripts.js";
import "../lib/i18n.js";
import "../lib/browser_shortcuts.js";
import * as UIComponentMessenger from "./ui_component_messenger.js";
import { exportShortcuts, importShortcutsFromFile } from "./shortcuts_file.js";
import { allCommands } from "../background_scripts/all_commands.js";
import { KeyMappingsParser, parseLines } from "../background_scripts/commands.js";

// Display order of command groups. Titles come from the translations (p.group.<id>).
const groupIds = ["navigation", "vomnibar", "history", "tabs", "find", "misc"];

const commandsByName = Object.fromEntries(allCommands.map((c) => [c.name, c]));
const commandOrder = Object.fromEntries(allCommands.map((c, i) => [c.name, i]));

const maxStrokes = 3;
const t = (key, params) => VimiumI18n.t(key, params);

// The ordering we show key bindings is alphanumerical, except that special keys sort to the end.
function compareKeys(a, b) {
  a = a.replace("<", "~");
  b = b.replace("<", "~");
  if (a < b) return -1;
  if (b < a) return 1;
  return 0;
}

// Options as they appear in a "map" line, e.g. "level=2" or "hard".
function optionsToString(options = {}) {
  return Object.entries(options)
    .map(([k, v]) => {
      if (v === true) return k;
      const value = String(v);
      return /\s/.test(value) ? `${k}="${value}"` : `${k}=${value}`;
    })
    .join(" ");
}

function describe(command) {
  return command ? VimiumI18n.commandDesc(command) : "";
}

function sameSequence(a, b) {
  return a.length == b.length && a.every((k, i) => k == b[i]);
}

function isPrefix(shorter, longer) {
  return shorter.length < longer.length && shorter.every((k, i) => k == longer[i]);
}

function sequenceOf(key) {
  return KeyMappingsParser.parseKeySequence(key);
}

function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Same conversion as the background page uses for exclusion rule patterns.
function patternToRegExp(pattern) {
  try {
    return new RegExp("^" + pattern.replace(/\*/g, ".*") + "$");
  } catch {
    return null;
  }
}

// The exclusion pattern for the whole site of `url`, e.g. "https?://en.wikipedia.org/*".
function sitePattern(url) {
  const host = url.split("/", 3).slice(2).join("/").replace("[", "\\[").replace("]", "\\]");
  return "https?://" + host + "/*";
}

// Builds the keyMappings text that replaces the user's current one.
function serializeBindings(bindings, previousText) {
  const sorted = [...bindings].sort((a, b) =>
    (commandOrder[a.command] - commandOrder[b.command]) || compareKeys(a.key, b.key)
  );
  const lines = [
    "# Your shortcuts. The shortcut panel rewrites this list when you change a key there.",
    "# Editing it here works too.",
    "unmapAll",
  ];
  for (const binding of sorted) {
    const options = optionsToString(binding.options);
    lines.push(`map ${binding.key} ${binding.command}${options ? " " + options : ""}`);
  }
  // Keep the user's key translations.
  const mapkeyLines = parseLines(previousText || "").filter((l) => /^mapkey\s/i.test(l));
  if (mapkeyLines.length > 0) lines.push("", ...mapkeyLines);
  return lines.join("\n");
}

const HelpDialogPage = {
  dialogElement: null,
  // [{ key, command, options }]
  bindings: [],
  filter: "active",
  query: "",
  // { command, options, optionString, replacingKey, strokes } while a key is being recorded.
  recording: null,
  // { command, options } of the row to focus after the next render.
  focusAfterRender: null,
  recorderHandlerId: null,
  // Set while the next key press is being captured as a key to leave to the site.
  passKeyHandlerId: null,
  panelHandlerId: null,
  statusTimer: null,
  // URL of the page the panel was opened on.
  pageUrl: null,
  browserEnv: BrowserShortcuts.detect(),

  // False if this page's DOM has been replaced (only happens in unit tests).
  isLive() {
    return this.dialogElement?.isConnected && this.dialogElement.ownerDocument == document;
  },

  init() {
    if (this.isLive()) return;
    this.dialogElement = document.querySelector("#dialog");
    this.listEl = document.querySelector("#commands-list");
    this.searchEl = document.querySelector("#search");
    this.statusEl = document.querySelector("#status");
    this.clearEl = document.querySelector("#search-clear");

    document.querySelector("#close").addEventListener("click", () => this.hide());

    // "auxclick" handles a click with the middle mouse button.
    const optionsLink = document.querySelector("#options-page");
    for (const eventName of ["click", "auxclick"]) {
      optionsLink.addEventListener(eventName, (event) => {
        event.preventDefault();
        chrome.runtime.sendMessage({ handler: "openOptionsPageInNewTab" });
      });
    }

    this.searchEl.addEventListener("input", () => this.setQuery(this.searchEl.value));
    this.clearEl.addEventListener("click", (event) => {
      event.stopPropagation();
      this.setQuery("");
      this.searchEl.focus();
    });

    for (const tab of document.querySelectorAll("#filter-tabs [data-filter]")) {
      tab.addEventListener("click", () => this.setFilter(tab.dataset.filter));
    }

    // The "⋯" menu: export, import, reset.
    const moreButton = document.querySelector("#more-button");
    const moreItems = document.querySelector("#more-items");
    const setMenuOpen = (open) => {
      moreItems.hidden = !open;
      moreButton.setAttribute("aria-expanded", String(open));
    };
    moreButton.addEventListener("click", (event) => {
      event.stopPropagation();
      setMenuOpen(moreItems.hidden);
    });
    document.addEventListener("click", () => setMenuOpen(false));
    document.querySelector("#export-keys").addEventListener("click", () => {
      exportShortcuts();
      this.setStatus(t("s.exported"));
    });
    document.querySelector("#import-keys").addEventListener("click", async () => {
      const result = await importShortcutsFromFile();
      if (!result) return;
      if (result.ok) {
        this.setStatus(t("s.imported"), { undoTo: result.previous });
      } else {
        this.setStatus(t("s.importFailed"), { error: true });
      }
    });
    document.querySelector("#reset-keys").addEventListener("click", () => this.resetToDefaults());

    // Appearance controls.
    for (const button of document.querySelectorAll("[data-theme-choice]")) {
      button.addEventListener("click", () => Settings.set("uiTheme", button.dataset.themeChoice));
    }
    this.buildSwatches();
    this.buildLanguageSelect();
    document.querySelector("#trigger-select").addEventListener("change", (event) => {
      this.setTrigger(event.target.value);
    });
    document.querySelector("#trigger-reset").addEventListener("click", () => {
      this.setTrigger("alt");
      this.setStatus(t("s.triggerReset", { key: KeyDisplay.modifierNames.a }));
    });

    // Site control.
    document.querySelector("#site-toggle").addEventListener("change", (event) => {
      this.setSiteEnabled(event.target.checked);
    });

    // A click outside the panel closes it. The event path is used rather than the target, since a
    // click can re-render the element that was clicked.
    document.documentElement.addEventListener("click", (event) => {
      if (!event.composedPath().includes(this.dialogElement)) this.hide();
    });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area == "session" && changes.keyBindings) {
        this.bindings = changes.keyBindings.newValue || [];
        if (!this.recording) this.render();
      }
    });

    Settings.addEventListener("change", () => {
      this.updateAppearanceControls();
      this.updateSiteControl();
    });
  },

  //
  // Appearance: theme, accent, language, trigger.
  //

  buildSwatches() {
    const container = document.querySelector("#swatches");
    const custom = container.querySelector(".swatch-custom");
    for (const preset of VimiumTheme.accentPresets) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "swatch";
      button.setAttribute("role", "radio");
      const key = `p.accent.${preset.name.toLowerCase()}`;
      button.dataset.i18nAriaLabel = key;
      button.dataset.i18nTitle = key;
      button.dataset.color = preset.color;
      button.style.setProperty("--swatch", preset.color);
      button.addEventListener("click", () => Settings.set("uiAccent", preset.color));
      container.insertBefore(button, custom);
    }
    const input = custom.querySelector("input");
    // Preview while the color picker is open; save when a color is chosen.
    input.addEventListener("input", () => {
      VimiumTheme.apply(document.documentElement, {
        ...VimiumTheme.current(),
        accent: input.value,
        onAccent: VimiumTheme.contrastColor(input.value),
      });
    });
    input.addEventListener("change", () => Settings.set("uiAccent", input.value.toLowerCase()));
  },

  buildLanguageSelect() {
    const select = document.querySelector("#language-select");
    select.textContent = "";
    const auto = document.createElement("option");
    auto.value = "auto";
    auto.textContent = t("lang.auto");
    select.appendChild(auto);
    for (const language of VimiumI18n.languages) {
      const option = document.createElement("option");
      option.value = language.code;
      option.textContent = language.name;
      option.lang = language.code;
      select.appendChild(option);
    }
    if (!select.dataset.wired) {
      select.dataset.wired = "true";
      select.addEventListener("change", () => Settings.set("uiLanguage", select.value));
    }
  },

  buildTriggerSelect() {
    const select = document.querySelector("#trigger-select");
    select.textContent = "";
    const names = KeyDisplay.modifierNames;
    const choices = [
      ["alt", t("p.trigger.double", { key: names.a })],
      ["ctrl", t("p.trigger.double", { key: names.c })],
      ["shift", t("p.trigger.double", { key: names.s })],
      ["key", t("p.trigger.key")],
    ];
    for (const [value, label] of choices) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      select.appendChild(option);
    }
  },

  async setTrigger(value) {
    await Settings.set("shortcutPanel_trigger", value);
    // With "a key of my choice" and no key yet, go straight to recording one.
    if (value == "key" && !this.bindings.some((b) => b.command == "showHelp")) {
      this.setQuery("");
      this.filter = "all";
      this.render();
      const row = this.buildRows().find((r) => r.command.name == "showHelp");
      if (row) {
        this.startRecording(row, null);
        this.listEl.querySelector(".row.recording")?.scrollIntoView({ block: "center" });
      }
    }
  },

  // Called after the language changes: rebuild the parts made in JS.
  retranslate() {
    this.buildLanguageSelect();
    this.buildTriggerSelect();
    VimiumI18n.apply();
    this.updateAppearanceControls();
    this.updateSiteControl();
    this.render();
    if (!this.recording) this.setIdleStatus();
  },

  updateAppearanceControls() {
    if (!this.isLive() || !Settings.isLoaded()) return;
    const { theme, accent } = VimiumTheme.current();
    for (const button of document.querySelectorAll("[data-theme-choice]")) {
      button.setAttribute("aria-checked", String(button.dataset.themeChoice == theme));
    }
    let isPreset = false;
    for (const swatch of document.querySelectorAll(".swatch[data-color]")) {
      const selected = swatch.dataset.color == accent;
      isPreset ||= selected;
      swatch.setAttribute("aria-checked", String(selected));
    }
    const custom = document.querySelector(".swatch-custom");
    custom.classList.toggle("is-current", !isPreset);
    custom.style.setProperty("--swatch", accent);
    custom.querySelector("input").value = accent;

    document.querySelector("#language-select").value = Settings.get("uiLanguage") || "auto";
    // The compact language button shows the code of the language in use ("IT"), also for "auto".
    document.querySelector("#language-code").textContent = VimiumI18n.code.toUpperCase();

    const trigger = Settings.get("shortcutPanel_trigger");
    document.querySelector("#trigger-select").value = trigger;
    document.querySelector("#trigger-reset").hidden = trigger == "alt";
    this.updateTriggerCaption();
  },

  // The two big keycaps and the line under them explain how the panel opens.
  updateTriggerCaption() {
    const trigger = Settings.get("shortcutPanel_trigger");
    const caption = document.querySelector("#trigger-caption");
    const art = document.querySelector("#trigger-art");
    const modifier = { alt: "a", ctrl: "c", shift: "s" }[trigger];
    if (modifier) {
      const name = KeyDisplay.modifierNames[modifier];
      art.hidden = false;
      for (const cap of art.querySelectorAll("kbd")) cap.textContent = name;
      caption.textContent = t("p.trigger.captionDouble", { key: name });
      return;
    }
    art.hidden = true;
    const panelKey = this.bindings.find((b) => b.command == "showHelp")?.key;
    if (panelKey) {
      caption.innerHTML = t("p.trigger.captionKey", { keys: KeyDisplay.toHtml(panelKey) });
    } else {
      caption.textContent = t("p.trigger.captionNoKey", {
        command: describe(commandsByName["showHelp"]),
      });
    }
  },

  //
  // Site control: Vimium on/off for the page's site, and keys left to the site. These write the
  // same exclusion rules as the options page and the toolbar pop-up.
  //

  isWebPage(url) {
    return /^https?:\/\/./.test(url || "");
  },

  siteName(url) {
    try {
      return new URL(url).host;
    } catch {
      return url;
    }
  },

  rulesForPage(rules = Settings.get("exclusionRules")) {
    return rules.filter((r) => patternToRegExp(r.pattern)?.test(this.pageUrl));
  },

  updateSiteControl() {
    const section = document.querySelector("#site-control");
    if (!this.isLive() || !Settings.isLoaded() || !this.isWebPage(this.pageUrl)) {
      section.hidden = true;
      return;
    }
    section.hidden = false;
    const matching = this.rulesForPage();
    const isOff = matching.some((r) => !r.passKeys.trim());
    const passKeys = matching.find((r) => r.passKeys.trim())?.passKeys || "";
    const siteLabel = document.querySelector("#site-label");
    siteLabel.textContent = t("p.site.toggle", { site: this.siteName(this.pageUrl) });
    siteLabel.title = siteLabel.textContent;
    document.querySelector("#site-toggle").checked = !isOff;
    this.sitePassKeys = Utils.parsePassKeys(passKeys);
    this.renderPassKeys();
    section.classList.toggle("is-off", isOff);
  },

  // The keys left to the site, as chips, followed by a button that records another one.
  renderPassKeys() {
    const container = document.querySelector("#site-pass-keys");
    container.textContent = "";
    for (const key of this.sitePassKeys || []) {
      const chip = document.createElement("span");
      chip.className = "pass-key";
      chip.innerHTML = KeyDisplay.toHtml(key);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "pass-key-remove";
      remove.textContent = "\u00d7";
      remove.title = t("p.row.remove");
      remove.setAttribute("aria-label", `${t("p.row.remove")}: ${KeyDisplay.toText(key)}`);
      remove.addEventListener("click", (event) => {
        event.stopPropagation();
        this.setSitePassKeys(this.sitePassKeys.filter((k) => k != key));
      });
      chip.appendChild(remove);
      container.appendChild(chip);
    }
    if (this.passKeyHandlerId != null) {
      const capture = document.createElement("span");
      capture.className = "pass-key-capture";
      capture.textContent = t("p.row.press");
      container.appendChild(capture);
    } else {
      const add = document.createElement("button");
      add.type = "button";
      add.className = "pass-key-add";
      add.textContent = "+";
      add.title = t("p.row.add");
      add.setAttribute("aria-label", `${t("p.row.add")}: ${t("p.site.passKeys")}`);
      add.addEventListener("click", (event) => {
        event.stopPropagation();
        this.startPassKeyCapture();
      });
      container.appendChild(add);
    }
  },

  // The next key press (one stroke, with or without Alt/Ctrl) becomes a key left to the site.
  startPassKeyCapture() {
    this.stopRecording(false);
    this.stopPassKeyCapture(false);
    globalThis.vimiumKeyRecorderActive = true;
    this.passKeyHandlerId = handlerStack.push({
      _name: "shortcut-panel-pass-key-capture",
      keydown: (event) => {
        if (KeyboardUtils.isEscape(event)) {
          this.stopPassKeyCapture();
          return handlerStack.suppressEvent;
        }
        const keyString = KeyboardUtils.getKeyCharString(event);
        // A modifier on its own: wait for the rest of the combination.
        if (!keyString) return handlerStack.suppressEvent;
        this.stopPassKeyCapture(false);
        this.setSitePassKeys([...this.sitePassKeys.filter((k) => k != keyString), keyString]);
        return handlerStack.suppressEvent;
      },
      keypress: () => handlerStack.suppressEvent,
      keyup: () => handlerStack.suppressEvent,
    });
    if (document.activeElement && document.activeElement != document.body) {
      document.activeElement.blur();
    }
    this.renderPassKeys();
    this.setStatus(t("s.passKeyPress", { site: this.siteName(this.pageUrl) }));
  },

  stopPassKeyCapture(shouldRender = true) {
    if (this.passKeyHandlerId == null) return;
    handlerStack.remove(this.passKeyHandlerId);
    this.passKeyHandlerId = null;
    globalThis.vimiumKeyRecorderActive = this.recording != null;
    if (shouldRender) {
      this.renderPassKeys();
      this.setIdleStatus();
    }
  },

  async saveSiteRules(enabled, passKeys) {
    const others = Settings.get("exclusionRules").filter((r) =>
      !patternToRegExp(r.pattern)?.test(this.pageUrl)
    );
    const pattern = sitePattern(this.pageUrl);
    if (!enabled) {
      others.push({ pattern, passKeys: "" });
    } else if (passKeys.trim()) {
      others.push({ pattern, passKeys: passKeys.trim() });
    }
    await Settings.set("exclusionRules", others);
    // Let every frame of the page pick up the change now.
    chrome.runtime.sendMessage({
      handler: "sendMessageToFrames",
      message: { handler: "recheckEnabled" },
    });
    this.updateSiteControl();
  },

  async setSiteEnabled(enabled) {
    this.stopPassKeyCapture(false);
    const passKeys = Utils.serializePassKeys(this.sitePassKeys || []);
    await this.saveSiteRules(enabled, passKeys);
    const site = this.siteName(this.pageUrl);
    this.setStatus(t(enabled ? "s.siteOn" : "s.siteOff", { site }));
  },

  // `keys` is a list such as ["f", "<a-t>"].
  async setSitePassKeys(keys) {
    const enabled = document.querySelector("#site-toggle").checked;
    this.sitePassKeys = keys;
    await this.saveSiteRules(enabled, Utils.serializePassKeys(keys));
    if (keys.length > 0) {
      const html = t("s.passKeysSaved", {
        site: escapeHtml(this.siteName(this.pageUrl)),
        keys: keys.map((k) => KeyDisplay.toHtml(k)).join(" "),
      });
      this.setStatus(html, { html: true });
    } else {
      this.setIdleStatus();
    }
  },

  //
  // The list.
  //

  // Returns the rows to show in the help dialog, grouped by command group.
  // Returns: { group: [[command, args, keys], ...], ... }
  // (Kept for the unit tests.)
  getRowsForDialog(commandToOptionsToKeys) {
    const result = {};
    const byGroup = Object.groupBy(allCommands, (o) => o.group);
    for (const [group, commands] of Object.entries(byGroup)) {
      const list = [];
      for (const command of commands) {
        const variations = commandToOptionsToKeys[command.name] || {};
        for (const [options, keys] of Object.entries(variations)) {
          list.push([command, options, keys]);
        }
      }
      result[group] = list;
    }
    return result;
  },

  // One row per command and option set. Commands without any binding get one empty row.
  buildRows() {
    const variations = new Map();
    for (const binding of this.bindings) {
      const command = commandsByName[binding.command];
      if (!command) continue;
      const optionString = optionsToString(binding.options);
      const id = `${binding.command}\u0000${optionString}`;
      if (!variations.has(id)) {
        variations.set(id, { command, options: binding.options || {}, optionString, keys: [] });
      }
      variations.get(id).keys.push(binding.key);
    }
    const rows = [];
    for (const command of allCommands) {
      const own = [...variations.values()].filter((row) => row.command == command);
      if (own.length == 0) own.push({ command, options: {}, optionString: "", keys: [] });
      for (const row of own) row.keys.sort(compareKeys);
      rows.push(...own);
    }
    return rows;
  },

  // Built-in shortcuts of this browser and OS that are worth listing.
  browserRows() {
    return BrowserShortcuts.list(this.browserEnv).filter((e) => !e.hidden);
  },

  matchesQuery(parts) {
    if (!this.query) return true;
    const haystack = parts.join(" ").toLowerCase();
    return this.query.toLowerCase().split(/\s+/).every((term) => haystack.includes(term));
  },

  rowMatchesQuery(row) {
    return this.matchesQuery([
      describe(row.command),
      row.command.desc || "",
      row.command.name,
      row.optionString,
      ...row.keys.map((k) => KeyDisplay.toText(k)),
      ...row.keys,
    ]);
  },

  isRecordingRow(row) {
    const r = this.recording;
    return r != null && r.command == row.command.name && r.optionString == row.optionString;
  },

  setQuery(query) {
    this.searchEl.value = query;
    this.query = query.trim();
    this.clearEl.hidden = query.length == 0;
    this.render();
    this.listEl.scrollTop = 0;
  },

  setFilter(filter) {
    this.filter = filter;
    this.render();
    this.listEl.scrollTop = 0;
  },

  render() {
    if (!this.isLive()) return;
    const rows = this.buildRows();
    const activeRows = rows.filter((row) => row.keys.length > 0);
    const browserRows = this.browserRows();

    document.querySelector("#panel-count").textContent = t("p.count", { n: activeRows.length });
    const counts = { active: activeRows.length, all: rows.length, browser: browserRows.length };
    for (const tab of document.querySelectorAll("#filter-tabs [data-filter]")) {
      tab.setAttribute("aria-selected", String(tab.dataset.filter == this.filter));
      tab.querySelector(".tab-count").textContent = counts[tab.dataset.filter];
    }

    // Rebuilding the list loses the focus; remember which row had it.
    const active = document.activeElement;
    const focusedRow = active?.closest?.(".row");
    const focusTarget = this.focusAfterRender || (focusedRow && {
      command: focusedRow.dataset.command,
      options: focusedRow.dataset.options,
      focusRow: active == focusedRow,
    });
    if (!this.recording) this.focusAfterRender = null;

    const scrollTop = this.listEl.scrollTop;
    this.listEl.textContent = "";

    if (this.filter == "browser") {
      this.renderBrowserRows(browserRows);
      this.listEl.scrollTop = scrollTop;
      return;
    }

    const pool = this.filter == "active" ? activeRows : rows;
    const visible = pool.filter((row) => this.rowMatchesQuery(row) || this.isRecordingRow(row));

    if (visible.length == 0) {
      this.listEl.appendChild(this.emptyStateEl());
      return;
    }

    const groupTemplate = document.querySelector("#group-template").content;
    for (const groupId of groupIds) {
      const groupRows = visible.filter((row) => row.command.group == groupId);
      if (groupRows.length == 0) continue;
      const groupEl = groupTemplate.cloneNode(true).querySelector(".group");
      groupEl.dataset.group = groupId;
      groupEl.querySelector(".group-title").textContent = t(`p.group.${groupId}`);
      const listEl = groupEl.querySelector(".rows");
      for (const row of groupRows) listEl.appendChild(this.rowEl(row));
      this.listEl.appendChild(groupEl);
    }
    this.listEl.scrollTop = scrollTop;

    if (focusTarget && !this.recording) {
      const rowEl = Array.from(this.listEl.querySelectorAll(".row")).find((el) =>
        el.dataset.command == focusTarget.command && el.dataset.options == focusTarget.options
      );
      if (focusTarget.focusRow && rowEl) {
        rowEl.tabIndex = -1;
        rowEl.focus({ preventScroll: true });
      } else {
        rowEl?.querySelector(".binding, .add-key")?.focus({ preventScroll: true });
      }
    }
  },

  renderBrowserRows(entries) {
    const visible = entries.filter((e) =>
      this.matchesQuery([t(`b.${e.action}`), KeyDisplay.toText(e.key), e.spec])
    );
    const note = document.createElement("p");
    note.className = "browser-note";
    note.textContent = t("p.browser.note", {
      browser: this.browserEnv.name,
      os: this.browserEnv.osName,
    });
    this.listEl.appendChild(note);
    if (visible.length == 0) {
      this.listEl.appendChild(this.emptyStateEl());
      return;
    }
    const list = document.createElement("ul");
    list.className = "rows";
    for (const entry of visible) {
      const li = document.createElement("li");
      li.className = "row browser-row";
      const text = document.createElement("div");
      text.className = "row-text";
      const desc = document.createElement("span");
      desc.className = "desc";
      desc.textContent = t(`b.${entry.action}`);
      text.appendChild(desc);
      const keys = document.createElement("div");
      keys.className = "row-keys";
      if (entry.level != "browser") {
        const badge = document.createElement("span");
        badge.className = `badge badge-${entry.level}`;
        badge.textContent = t(entry.level == "system" ? "p.browser.system" : "p.browser.reserved");
        keys.appendChild(badge);
      }
      keys.insertAdjacentHTML("beforeend", `<span class="static-keys">${KeyDisplay.toHtml(entry.key)}</span>`);
      li.append(text, keys);
      list.appendChild(li);
    }
    this.listEl.appendChild(list);
  },

  emptyStateEl() {
    const el = document.createElement("div");
    el.className = "empty-state";
    const message = document.createElement("p");
    message.textContent = this.query
      ? t("p.empty.noMatches", { query: this.query })
      : t("p.empty.noActive");
    el.appendChild(message);
    if (this.filter == "active") {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = t("p.empty.searchAll");
      button.addEventListener("click", () => this.setFilter("all"));
      el.appendChild(button);
    }
    return el;
  },

  rowEl(row) {
    const template = document.querySelector("#row-template").content;
    const el = template.cloneNode(true).querySelector(".row");
    const desc = describe(row.command);
    el.dataset.command = row.command.name;
    el.dataset.options = row.optionString;
    el.classList.toggle("unbound", row.keys.length == 0);
    el.classList.toggle("recording", this.isRecordingRow(row));
    el.querySelector(".desc").textContent = desc;
    el.querySelector(".desc").title = row.command.name;
    el.querySelector(".options").textContent = row.optionString;

    const keysEl = el.querySelector(".row-keys");
    const recordingHere = this.isRecordingRow(row);

    for (const key of row.keys) {
      if (recordingHere && this.recording.replacingKey == key) {
        keysEl.appendChild(this.recorderEl());
        continue;
      }
      const wrap = document.createElement("span");
      wrap.className = "binding-wrap";

      const button = document.createElement("button");
      button.type = "button";
      button.className = "binding";
      button.innerHTML = KeyDisplay.toHtml(key);
      button.setAttribute("aria-label", `${KeyDisplay.toText(key)}: ${t("p.row.change")}, ${desc}`);
      // Mark keys that take over one of the browser's own shortcuts on web pages.
      const builtIn = BrowserShortcuts.find(key, this.browserEnv);
      if (builtIn) {
        button.classList.add("overrides-browser");
        button.title = t("p.row.alsoBrowser", { action: t(`b.${builtIn.action}`) });
      }
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        this.startRecording(row, key);
      });

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "binding-remove";
      remove.textContent = "\u00d7";
      remove.title = t("p.row.remove");
      remove.setAttribute("aria-label", `${t("p.row.remove")}: ${KeyDisplay.toText(key)}, ${desc}`);
      remove.addEventListener("click", (event) => {
        event.stopPropagation();
        this.removeBinding(row, key);
      });

      wrap.append(button, remove);
      keysEl.appendChild(wrap);
    }

    if (recordingHere && this.recording.replacingKey == null) {
      keysEl.appendChild(this.recorderEl());
    } else if (!recordingHere) {
      const add = document.createElement("button");
      add.type = "button";
      add.className = "add-key";
      add.textContent = row.keys.length == 0 ? t("p.row.add") : "+";
      add.title = row.keys.length == 0 ? "" : t("p.row.addAnother");
      add.setAttribute("aria-label", `${t("p.row.add")}: ${desc}`);
      add.addEventListener("click", (event) => {
        event.stopPropagation();
        this.startRecording(row, null);
      });
      keysEl.appendChild(add);
    }
    return el;
  },

  recorderEl() {
    const el = document.createElement("span");
    el.className = "recorder";
    const strokes = this.recording.strokes;
    if (strokes.length == 0) {
      const placeholder = document.createElement("span");
      placeholder.className = "recorder-placeholder";
      placeholder.textContent = t("p.row.press");
      el.appendChild(placeholder);
    } else {
      el.insertAdjacentHTML("beforeend", KeyDisplay.toHtml(strokes.join("")));
    }
    const caret = document.createElement("span");
    caret.className = "recorder-caret";
    el.appendChild(caret);
    const analysis = this.analyzeRecording();
    el.classList.toggle("invalid", analysis.blocked);
    el.classList.toggle("warning", analysis.state == "browser");

    // The same as Enter and Esc, for the mouse.
    const actions = document.createElement("span");
    actions.className = "recorder-actions";
    const icon = (path) =>
      `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="${path}" ` +
      `fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" ` +
      `stroke-linejoin="round" /></svg>`;
    const save = document.createElement("button");
    save.type = "button";
    save.className = "recorder-save";
    save.innerHTML = icon("M5 12.5 L10 17.5 L19 7");
    save.title = `${t("p.row.save")} (Enter)`;
    save.setAttribute("aria-label", t("p.row.save"));
    save.disabled = analysis.state == "empty" || analysis.blocked;
    save.addEventListener("click", (event) => {
      event.stopPropagation();
      this.commitRecording();
    });
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "recorder-cancel";
    cancel.innerHTML = icon("M7 7 L17 17 M17 7 L7 17");
    cancel.title = `${t("a.cancel")} (Esc)`;
    cancel.setAttribute("aria-label", t("a.cancel"));
    cancel.addEventListener("click", (event) => {
      event.stopPropagation();
      this.stopRecording();
    });
    actions.append(save, cancel);
    el.appendChild(actions);
    return el;
  },

  //
  // Recording a key.
  //

  startRecording(row, replacingKey) {
    this.stopRecording(false);
    this.stopPassKeyCapture();
    this.recording = {
      command: row.command.name,
      options: row.options,
      optionString: row.optionString,
      replacingKey,
      strokes: [],
    };
    // Return the focus to this row once recording ends.
    this.focusAfterRender = { command: row.command.name, options: row.optionString };
    // Stops the double-tap trigger from closing the panel while modifier combinations are typed.
    globalThis.vimiumKeyRecorderActive = true;
    // This handler sits on top of Vimium's own key handling in this page, so typed keys are
    // captured here instead of running commands.
    this.recorderHandlerId = handlerStack.push({
      _name: "shortcut-panel-key-recorder",
      keydown: (event) => this.onRecorderKeydown(event),
      keypress: () => handlerStack.suppressEvent,
      keyup: () => handlerStack.suppressEvent,
    });
    if (document.activeElement && document.activeElement != document.body) {
      document.activeElement.blur();
    }
    this.render();
    this.updateRecordingStatus();
  },

  stopRecording(shouldRender = true) {
    if (this.recorderHandlerId != null) {
      handlerStack.remove(this.recorderHandlerId);
      this.recorderHandlerId = null;
    }
    globalThis.vimiumKeyRecorderActive = this.passKeyHandlerId != null;
    const wasRecording = this.recording != null;
    this.recording = null;
    if (wasRecording && shouldRender) {
      this.render();
      this.setIdleStatus();
    }
  },

  // Every key is fully consumed here (suppressEvent, not suppressPropagation): otherwise the
  // browser's default action for Enter would "click" the key button that gets the focus after
  // saving, and reopen the recorder.
  onRecorderKeydown(event) {
    const r = this.recording;
    if (!r) return handlerStack.continueBubbling;
    const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;

    if (KeyboardUtils.isEscape(event)) {
      this.stopRecording();
    } else if (event.key == "Enter" && plain) {
      this.commitRecording(true);
    } else if (event.key == "Backspace" && plain) {
      r.strokes.pop();
      this.refreshRecording();
    } else {
      const keyString = KeyboardUtils.getKeyCharString(event);
      // A modifier on its own: wait for the rest of the combination.
      if (!keyString) return handlerStack.suppressEvent;
      if (r.strokes.length < maxStrokes) {
        r.strokes.push(keyString);
      }
      this.refreshRecording();
    }
    return handlerStack.suppressEvent;
  },

  refreshRecording() {
    const current = this.listEl.querySelector(".recorder");
    if (current) current.replaceWith(this.recorderEl());
    this.updateRecordingStatus();
  },

  // Checks the recorded keys against the other bindings and the browser's own shortcuts.
  analyzeRecording() {
    const r = this.recording;
    if (!r || r.strokes.length == 0) return { state: "empty", blocked: false };
    const sequence = sequenceOf(r.strokes.join(""));
    const isSameRow = (b) => b.command == r.command && optionsToString(b.options) == r.optionString;
    const others = this.bindings.filter((b) => !(isSameRow(b) && b.key == r.replacingKey));

    // The first key of a sequence is what the browser sees first.
    const builtIn = BrowserShortcuts.find(sequence[0], this.browserEnv);
    if (builtIn && builtIn.level != "browser") {
      return { state: builtIn.level, builtIn, blocked: true };
    }

    const exact = others.filter((b) => sameSequence(sequenceOf(b.key), sequence));
    const rest = others.filter((b) => !exact.includes(b));
    const startsOther = rest.find((b) => isPrefix(sequence, sequenceOf(b.key)));
    if (startsOther) return { state: "prefix-of-other", other: startsOther, blocked: true };
    const otherStarts = rest.find((b) => isPrefix(sequenceOf(b.key), sequence));
    if (otherStarts) return { state: "other-is-prefix", other: otherStarts, blocked: true };
    if (exact.some(isSameRow)) return { state: "duplicate", blocked: false };
    if (exact.length > 0) return { state: "taken", other: exact[0], blocked: false };
    if (builtIn) return { state: "browser", builtIn, blocked: false };
    if (r.strokes.length >= maxStrokes) return { state: "ok-full", blocked: false };
    return { state: "ok", blocked: false };
  },

  updateRecordingStatus() {
    const r = this.recording;
    if (!r) return;
    const analysis = this.analyzeRecording();
    const keys = KeyDisplay.toHtml(r.strokes.join("") || " ");
    const other = analysis.other ? KeyDisplay.toHtml(analysis.other.key) : "";
    const command = analysis.other
      ? escapeHtml(describe(commandsByName[analysis.other.command]))
      : "";
    const action = analysis.builtIn ? escapeHtml(t(`b.${analysis.builtIn.action}`)) : "";
    const messageKey = {
      "empty": "s.empty",
      "ok": "s.ok",
      "ok-full": "s.okFull",
      "duplicate": "s.duplicate",
      "taken": "s.taken",
      "prefix-of-other": "s.prefixOfOther",
      "other-is-prefix": "s.otherIsPrefix",
      "reserved": "s.reserved",
      "system": "s.system",
      "browser": "s.browser",
    }[analysis.state];
    const html = t(messageKey, { keys, other, command, action });
    this.setStatus(html, { error: analysis.blocked, html: true });
  },

  async commitRecording(fromKeyboard = false) {
    const r = this.recording;
    if (!r) return;
    const analysis = this.analyzeRecording();
    if (analysis.state == "empty" || analysis.blocked) return;

    // Start the next Tab at this row without giving another Enter a button to click.
    if (fromKeyboard) this.focusAfterRender.focusRow = true;

    const newKey = r.strokes.join("");
    const sequence = sequenceOf(newKey);
    const isSameRow = (b) => b.command == r.command && optionsToString(b.options) == r.optionString;
    let next = this.bindings.filter((b) => !(isSameRow(b) && b.key == r.replacingKey));
    if (analysis.state == "taken") {
      next = next.filter((b) => !sameSequence(sequenceOf(b.key), sequence));
    }
    if (analysis.state != "duplicate") {
      next.push({ key: newKey, command: r.command, options: r.options });
    }
    const command = escapeHtml(describe(commandsByName[r.command]));
    const keys = KeyDisplay.toHtml(newKey);
    const message = analysis.state == "taken"
      ? t("s.savedMoved", {
        keys,
        command,
        other: escapeHtml(describe(commandsByName[analysis.other.command])),
      })
      : t("s.saved", { keys, command });
    this.stopRecording(false);
    if (analysis.state == "duplicate") {
      this.render();
      this.setIdleStatus();
      return;
    }
    await this.saveBindings(next, message);
  },

  async removeBinding(row, key) {
    this.stopRecording(false);
    const next = this.bindings.filter((b) =>
      !(b.command == row.command.name && optionsToString(b.options) == row.optionString &&
        b.key == key)
    );
    await this.saveBindings(
      next,
      t("s.removed", { keys: KeyDisplay.toHtml(key), command: escapeHtml(describe(row.command)) }),
    );
  },

  async saveBindings(next, messageHtml) {
    await Settings.onLoaded();
    const previous = Settings.get("keyMappings");
    this.bindings = next;
    this.render();
    await Settings.set("keyMappings", serializeBindings(next, previous));
    this.setStatus(messageHtml, { html: true, undoTo: previous });
    this.updateTriggerCaption();
  },

  async resetToDefaults() {
    this.stopRecording(false);
    await Settings.onLoaded();
    const previous = Settings.get("keyMappings");
    const defaults = Settings.defaultOptions.keyMappings;
    if (previous == defaults) {
      this.setStatus(t("s.alreadyDefault"));
      return;
    }
    await Settings.set("keyMappings", defaults);
    this.setStatus(t("s.reset"), { undoTo: previous });
  },

  //
  // Status line in the footer.
  //

  setIdleStatus() {
    this.setStatus(t("s.idle"));
  },

  setStatus(message, { html = false, error = false, undoTo = null } = {}) {
    clearTimeout(this.statusTimer);
    this.statusEl.classList.toggle("error", error);
    if (html) {
      this.statusEl.innerHTML = message;
    } else {
      this.statusEl.textContent = message;
    }
    if (undoTo != null) {
      const undo = document.createElement("button");
      undo.type = "button";
      undo.className = "status-action";
      undo.textContent = t("s.undo");
      undo.addEventListener("click", async () => {
        await Settings.set("keyMappings", undoTo);
        this.setStatus(t("s.undone"));
      });
      this.statusEl.appendChild(undo);
    }
    if (undoTo != null || !html) {
      // Fall back to the idle hint after a while.
      this.statusTimer = setTimeout(() => {
        if (!this.recording && this.passKeyHandlerId == null) this.setIdleStatus();
      }, 10000);
    }
  },

  //
  // Keyboard handling for the panel itself (below the recorder, above Vimium's modes).
  //

  onPanelKeydown(event) {
    if (this.recording || this.passKeyHandlerId != null) return handlerStack.continueBubbling;
    // Enter held down after saving a key keeps firing. Without this, the repeats would "click" the
    // key button that has the focus again and reopen the recorder.
    if (event.key == "Enter" && event.repeat) return handlerStack.suppressEvent;
    if (KeyboardUtils.isEscape(event)) {
      if (this.searchEl.value) {
        this.setQuery("");
      } else {
        this.hide();
      }
      return handlerStack.suppressEvent;
    }
    if (event.key == "ArrowDown" || event.key == "ArrowUp") {
      if (this.moveFocus(event.key == "ArrowDown" ? 1 : -1)) {
        return handlerStack.suppressEvent;
      }
    }
    return handlerStack.continueBubbling;
  },

  // Arrow keys move between rows (focusing each row's first key button) and the search field.
  moveFocus(direction) {
    const targets = Array.from(this.listEl.querySelectorAll(".row"))
      .map((row) => row.querySelector(".binding, .add-key"))
      .filter((el) => el);
    const active = document.activeElement;
    const currentRow = active?.closest?.(".row");
    let index = currentRow
      ? targets.findIndex((el) => el.closest(".row") == currentRow)
      : (active == this.searchEl ? -1 : null);
    if (index == null) return false;
    index += direction;
    if (index < 0) {
      this.searchEl.focus();
      return true;
    }
    if (index >= targets.length) return true;
    targets[index].focus();
    targets[index].scrollIntoView({ block: "nearest" });
    return true;
  },

  async show(data = {}) {
    this.init();
    await Settings.onLoaded();
    if (VimiumI18n.loadedSetting == null) {
      await VimiumI18n.load(Settings.get("uiLanguage"));
      VimiumI18n.apply();
    }
    this.buildTriggerSelect();
    const items = await chrome.storage.session.get("keyBindings");
    this.bindings = items.keyBindings || [];
    this.pageUrl = data.url || null;
    this.stopRecording(false);
    this.stopPassKeyCapture(false);
    this.focusAfterRender = null;
    this.filter = "active";
    this.setQuery("");
    this.listEl.scrollTop = 0;
    this.updateAppearanceControls();
    this.updateSiteControl();
    if (data.intro) {
      this.setStatus(t("s.welcome"));
    } else {
      this.setIdleStatus();
    }

    if (this.panelHandlerId != null) handlerStack.remove(this.panelHandlerId);
    this.panelHandlerId = handlerStack.push({
      _name: "shortcut-panel",
      keydown: (event) => this.onPanelKeydown(event),
    });

    // Replay the opening animation.
    this.dialogElement.classList.remove("opening");
    void this.dialogElement.offsetWidth;
    this.dialogElement.classList.add("opening");

    this.searchEl.focus();
  },

  hide() {
    this.stopRecording(false);
    this.stopPassKeyCapture(false);
    UIComponentMessenger.postMessage({ name: "hide" });
  },

  onHidden() {
    this.stopRecording(false);
    this.stopPassKeyCapture(false);
    if (this.panelHandlerId != null) {
      handlerStack.remove(this.panelHandlerId);
      this.panelHandlerId = null;
    }
  },
};

function init() {
  UIComponentMessenger.init();
  UIComponentMessenger.registerHandler(async function (event) {
    await Settings.onLoaded();
    await Utils.populateBrowserInfo();
    switch (event.data.name) {
      case "hide":
        HelpDialogPage.hide();
        break;
      case "show":
        await HelpDialogPage.show(event.data);
        // If we abandoned (see below) in a mode with a HUD indicator, then we have to reinstate it.
        Mode.setIndicator();
        break;
      case "hidden":
        HelpDialogPage.onHidden();
        // Abandon any HUD which might be showing within the help dialog.
        HUD.abandon();
        break;
      default:
        Utils.assert(false, "Unrecognized message type.", event.data);
    }
  });
}

globalThis.HelpDialogPage = HelpDialogPage;
globalThis.isVimiumHelpDialogPage = true;

const testEnv = globalThis.window == null;
if (!testEnv) {
  VimiumTheme.syncDocument();
  VimiumI18n.syncDocument(() => {
    if (HelpDialogPage.isLive()) HelpDialogPage.retranslate();
  });
  document.addEventListener("DOMContentLoaded", async () => {
    await Settings.onLoaded();
    DomUtils.injectUserCss(); // Manually inject custom user styles.
  });
  init();
}

export { HelpDialogPage, serializeBindings };
