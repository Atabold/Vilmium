import "./all_content_scripts.js";
import "../lib/i18n.js";
import { exportShortcuts, importShortcutsFromFile } from "./shortcuts_file.js";
import { UpdateChecker } from "./update_checker.js";
import { ExclusionRulesEditor } from "./exclusion_rules_editor.js";
import { Commands, KeyMappingsParser } from "../background_scripts/commands.js";
import * as userSearchEngines from "../background_scripts/user_search_engines.js";

const options = {
  filterLinkHints: "boolean",
  grabBackFocus: "boolean",
  hideHud: "boolean",
  hideUpdateNotifications: "boolean",
  hintSize: "option",
  hintStyle: "option",
  hudPosition: "option",
  ignoreKeyboardLayout: "boolean",
  keyMappings: "string",
  linkHintCharacters: "string",
  linkHintNumbers: "string",
  newTabCustomUrl: "string",
  newTabDestination: "option",
  nextPatterns: "string",
  openVomnibarOnNewTabPage: "boolean",
  previousPatterns: "string",
  regexFindMode: "boolean",
  scrollStepSize: "number",
  searchEngines: "string",
  settingsVersion: "string", // This is a hidden field.
  shortcutPanel_trigger: "select",
  smoothScroll: "boolean",
  uiAccent: "string",
  uiCorners: "option",
  uiFont: "option",
  uiLanguage: "select",
  uiScale: "option",
  uiTheme: "option",
  updateCheck_auto: "boolean",
  userDefinedLinkHintCss: "string",
  vomnibarPosition: "option",
  waitForEnterForFilteredHints: "boolean",
};

// The appearance settings shown as segmented controls. All of them feed the live preview.
const appearanceChoices = ["uiTheme", ...Object.keys(VimiumTheme.choices)];

export async function init() {
  VimiumTheme.syncDocument();
  await Settings.onLoaded();
  buildSelects();
  await VimiumI18n.syncDocument(() => {
    buildSelects();
    setFormFromSettings(Settings.getSettings());
    updateFooterText();
    UpdateChecker.renderStatus();
  });
  initAppearanceFields();
  initSectionNav();
  initShortcutsFile();
  UpdateChecker.init();

  const saveButton = document.querySelector("#save");

  const onUpdated = () => {
    maintainNewTabUrlView();
    saveButton.disabled = false;
    saveButton.textContent = VimiumI18n.t("o.save.save");
  };

  document.querySelector("#trigger-reset").addEventListener("click", () => {
    getOptionEl("shortcutPanel_trigger").value = "alt";
    onUpdated();
  });

  for (const el of document.querySelectorAll("input, textarea, select")) {
    // We want to immediately enable the save button when a setting is changed, so we want to use
    // the HTML element's "input" event here rather than the "change" event.
    el.addEventListener("input", () => onUpdated());
    el.addEventListener("blur", () => {
      showValidationErrors();
    });
  }

  saveButton.addEventListener("click", () => saveOptions());

  getOptionEl("filterLinkHints").addEventListener(
    "click",
    () => maintainLinkHintsView(),
  );

  document.querySelector("#download-backup").addEventListener(
    "mousedown",
    () => onDownloadBackupClicked(),
    true,
  );
  document.querySelector("#upload-backup").addEventListener(
    "change",
    () => onUploadBackupClicked(),
  );

  for (const el of document.querySelectorAll(".reset-link a")) {
    el.addEventListener("click", (event) => {
      resetInputValue(event);
      showValidationErrors();
      onUpdated();
    });
  }

  globalThis.onbeforeunload = () => {
    if (!saveButton.disabled) {
      return "You have unsaved changes to options.";
    }
  };

  document.addEventListener("keydown", (event) => {
    // Firefox on Mac doesn't pass ctrl-enter to our page because MacOS Sequoia treats it as a
    // shortcut for right click; typing it shows a context menu. So, we also allow cmd-enter to save
    // all options. Note that ctrl-enter still works on Chrome for some reason.
    const isCtrlEnter = event.ctrlKey && event.keyCode === 13;
    const isCmdEnter = event.metaKey && event.keyCode === 13;
    if (isCtrlEnter || isCmdEnter) {
      saveOptions();
    }
  });

  ExclusionRulesEditor.init();
  ExclusionRulesEditor.addEventListener("input", onUpdated);

  const settings = Settings.getSettings();
  setFormFromSettings(settings);
}

// Accent presets, and a live preview of every appearance choice before it's saved: the page
// itself takes the theme, accent, corners and typeface; the small stage next to the fields also
// shows the link hints, the search bar and the status bubble.
function initAppearanceFields() {
  const accentInput = getOptionEl("uiAccent");
  const presets = document.querySelector("#accent-presets");
  for (const preset of VimiumTheme.accentPresets) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "swatch";
    button.title = preset.name;
    button.setAttribute("aria-label", preset.name);
    button.dataset.color = preset.color;
    button.style.setProperty("--swatch", preset.color);
    button.addEventListener("click", () => {
      accentInput.value = preset.color;
      accentInput.dispatchEvent(new Event("input"));
    });
    presets.appendChild(button);
  }

  // A few keycaps, so corners and typeface show on them too.
  document.querySelector("#preview-keys").innerHTML = ["<a-f>", "yt", "<c-s-left>"]
    .map((key) => KeyDisplay.toHtml(key)).join("");

  const formValues = () => {
    const raw = { uiAccent: accentInput.value };
    for (const name of appearanceChoices) {
      raw[name] = document.querySelector(`input[name="${name}"]:checked`)?.value;
    }
    return raw;
  };
  const preview = () => {
    const values = VimiumTheme.resolve(formValues());
    VimiumTheme.apply(document.documentElement, values);
    VimiumTheme.apply(document.querySelector("#preview-stage"), values);
    VimiumTheme.apply(document.querySelector("#preview-hints"), values);
    for (const swatch of presets.querySelectorAll(".swatch")) {
      swatch.setAttribute("aria-pressed", String(swatch.dataset.color == values.accent));
    }
  };
  accentInput.addEventListener("input", preview);
  for (const name of appearanceChoices) {
    for (const radio of document.querySelectorAll(`input[name="${name}"]`)) {
      radio.addEventListener("input", preview);
    }
  }

  // Puts every look-and-feel choice back to its default (not the language or the panel key). Like
  // any other change on this page, it's kept only once saved.
  document.querySelector("#appearance-reset").addEventListener("click", () => {
    for (const name of appearanceChoices) {
      const value = Settings.defaultOptions[name];
      const radio = document.querySelector(`input[name="${name}"][value="${value}"]`);
      if (radio) radio.checked = true;
    }
    accentInput.value = Settings.defaultOptions.uiAccent;
    // One "input" event refreshes the preview and enables the Save button.
    accentInput.dispatchEvent(new Event("input"));
  });

  // Re-run after the form is filled from the saved settings.
  globalThis.vimiumOptionsPreviewAppearance = preview;
}

// The list of sections next to the settings: marks the section being read.
function initSectionNav() {
  const links = Array.from(document.querySelectorAll("#section-nav a"));
  const headers = links.map((a) => document.querySelector(a.getAttribute("href")));
  if (links.length == 0 || headers.some((h) => !h)) return;
  const update = () => {
    // The current section is the last one whose heading has passed the upper third of the window.
    const line = (globalThis.innerHeight || 0) * 0.33;
    let current = 0;
    headers.forEach((header, i) => {
      if (header.getBoundingClientRect().top <= line) current = i;
    });
    const root = document.documentElement;
    const atBottom = (globalThis.innerHeight || 0) + (globalThis.scrollY || 0) >=
      root.scrollHeight - 2;
    if (atBottom && root.scrollHeight > 0) current = headers.length - 1;
    links.forEach((a, i) => a.setAttribute("aria-current", String(i == current)));
  };
  document.addEventListener("scroll", update, { passive: true });
  globalThis.addEventListener?.("resize", update);
  update();
}

export function getOptionEl(optionName) {
  return document.querySelector(`*[name="${optionName}"]`);
}

// Invoked when the user clicks the "reset" button next to an option's text field.
function resetInputValue(event) {
  const parentDiv = event.target.parentNode.parentNode;
  console.assert(parentDiv?.tagName == "DIV", "Expected parent to be a div", event.target);
  const input = parentDiv.querySelector("input") || parentDiv.querySelector("textarea");
  const optionName = input.name;
  const defaultValue = Settings.defaultOptions[optionName];
  input.value = defaultValue;
  event.preventDefault();
}

function setFormFromSettings(settings) {
  for (const [optionName, optionType] of Object.entries(options)) {
    const el = getOptionEl(optionName);
    const value = settings[optionName];
    switch (optionType) {
      case "boolean":
        el.checked = value;
        break;
      case "number":
        el.value = value;
        break;
      case "string":
        el.value = value;
        break;
      case "option": {
        const optionEl = document.querySelector(`input[name="${optionName}"][value="${value}"]`);
        optionEl.checked = true;
        break;
      }
      case "select":
        getOptionEl(optionName).value = value;
        break;
      default:
        throw new Error(`Unrecognized option type ${optionType}`);
    }
  }

  ExclusionRulesEditor.setForm(settings["exclusionRules"]);

  document.querySelector("#upload-backup").value = "";
  maintainLinkHintsView();
  maintainNewTabUrlView();
  globalThis.vimiumOptionsPreviewAppearance?.();
}

function getSettingsFromForm() {
  const settings = {};
  for (const [optionName, optionType] of Object.entries(options)) {
    const el = getOptionEl(optionName);
    let value;
    switch (optionType) {
      case "boolean":
        value = el.checked;
        break;
      case "number":
        value = parseFloat(el.value);
        break;
      case "string":
        value = el.value.trim();
        break;
      case "option": {
        const optionEl = document.querySelector(`input[name="${optionName}"]:checked`);
        value = optionEl.value;
        break;
      }
      case "select":
        value = getOptionEl(optionName).value;
        break;
      default:
        throw new Error(`Unrecognized option type ${optionType}`);
    }
    if (value !== null) {
      settings[optionName] = value;
    }
  }
  if (settings["linkHintCharacters"] != null) {
    settings["linkHintCharacters"] = settings["linkHintCharacters"].toLowerCase();
  }
  settings["exclusionRules"] = ExclusionRulesEditor.getRules();
  return settings;
}

function getValidationErrors() {
  const results = {};
  let text, parsed;

  // keyMappings field.
  text = getOptionEl("keyMappings").value.trim();
  parsed = KeyMappingsParser.parse(text);
  if (parsed.validationErrors.length > 0) {
    results["keyMappings"] = parsed.validationErrors.join("\n");
  }

  // searchEngines field.
  text = getOptionEl("searchEngines").value.trim();
  parsed = userSearchEngines.parseConfig(text);
  if (parsed.validationErrors.length > 0) {
    results["searchEngines"] = parsed.validationErrors.join("\n");
  }

  // linkHintCharacters field.
  text = getOptionEl("linkHintCharacters").value.trim();
  if (text != removeDuplicateChars(text)) {
    results["linkHintCharacters"] = "This cannot contain duplicate characters.";
  } else if (text.length <= 1) {
    results["linkHintCharacters"] = "This must be at least two characters long.";
  }

  // linkHintNumbers field.
  text = getOptionEl("linkHintNumbers").value.trim();
  if (text != removeDuplicateChars(text)) {
    results["linkHintNumbers"] = "This cannot contain duplicate characters.";
  } else if (text.length <= 1) {
    results["linkHintNumbers"] = "This must be at least two characters long.";
  }

  return results;
}

function addValidationMessage(el, message) {
  el.classList.add("validation-error");
  const exampleEl = el.nextElementSibling;
  const messageEl = document.createElement("div");
  messageEl.classList.add("validation-message");
  messageEl.textContent = message;
  exampleEl.after(messageEl);
}

// Returns true if there are errors, false otherwise.
function showValidationErrors() {
  // Remove all previous validation errors.
  let els = document.querySelectorAll(".validation-error");
  for (const el of els) {
    el.classList.remove("validation-error");
  }
  els = document.querySelectorAll(".validation-message");
  for (const el of els) {
    el.remove();
  }

  const errors = getValidationErrors();
  for (const [optionName, message] of Object.entries(errors)) {
    const el = getOptionEl(optionName);
    addValidationMessage(el, message);
  }
  // Some options can be hidden in the UI. If they have validation errors, force them to be shown.
  if (errors["linkHintCharacters"]) {
    showElement(document.querySelector("#link-hint-characters-container"), true);
  }
  if (errors["linkHintNumbers"]) {
    showElement(document.querySelector("#link-hint-numbers-container"), true);
  }
  const hasErrors = Object.keys(errors).length > 0;
  return hasErrors;
}

function removeDuplicateChars(str) {
  const seen = new Set();
  let result = "";
  for (const char of str) {
    if (!seen.has(char)) {
      result += char;
      seen.add(char);
    }
  }
  return result;
}

export async function saveOptions() {
  const hasErrors = showValidationErrors();
  if (hasErrors) {
    // TODO(philc): If no fields with validation errors are in view, scroll one of them into view
    // so it's clear what the issue is.
    return;
  }

  await Settings.setSettings(getSettingsFromForm());
  const el = document.querySelector("#save");
  el.disabled = true;
  el.textContent = VimiumI18n.t("o.save.saved");
  updateFooterText();
}

function makeOption(label, value) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  return option;
}

// Language and panel-trigger menus. Rebuilt when the language changes.
function buildSelects() {
  const language = getOptionEl("uiLanguage");
  const languageValue = language.value || Settings.get("uiLanguage");
  language.textContent = "";
  language.append(makeOption(VimiumI18n.t("lang.auto"), "auto"));
  for (const l of VimiumI18n.languages) {
    const option = makeOption(l.name, l.code);
    option.lang = l.code;
    language.append(option);
  }
  language.value = languageValue;

  const trigger = getOptionEl("shortcutPanel_trigger");
  const triggerValue = trigger.value || Settings.get("shortcutPanel_trigger");
  trigger.textContent = "";
  const names = KeyDisplay.modifierNames;
  for (const [value, mod] of [["alt", "a"], ["ctrl", "c"], ["shift", "s"]]) {
    trigger.append(makeOption(VimiumI18n.t("p.trigger.double", { key: names[mod] }), value));
  }
  trigger.append(makeOption(VimiumI18n.t("p.trigger.key"), "key"));
  trigger.value = triggerValue;
}

// The footer explains how to open the panel and how to save.
function updateFooterText() {
  const trigger = Settings.get("shortcutPanel_trigger");
  const mod = { alt: "a", ctrl: "c", shift: "s" }[trigger];
  document.querySelector("#footer-trigger").textContent = mod
    ? VimiumI18n.t("p.trigger.captionDouble", { key: KeyDisplay.modifierNames[mod] })
    : "";
  const shortcut = KeyboardUtils.platform == "Mac" ? "Cmd+Enter" : "Ctrl+Enter";
  document.querySelector("#footer-save").textContent = VimiumI18n.t("o.footer.save", { shortcut });
  const saveButton = document.querySelector("#save");
  if (saveButton.disabled) saveButton.textContent = VimiumI18n.t("o.save.none");
}

function initShortcutsFile() {
  const status = document.querySelector("#shortcuts-file-status");
  document.querySelector("#export-shortcuts").addEventListener("click", () => {
    exportShortcuts();
    status.textContent = VimiumI18n.t("s.exported");
  });
  document.querySelector("#import-shortcuts").addEventListener("click", async () => {
    const result = await importShortcutsFromFile();
    if (!result) return;
    status.textContent = VimiumI18n.t(result.ok ? "s.imported" : "s.importFailed");
    if (result.ok) {
      setFormFromSettings(Settings.getSettings());
      updateFooterText();
    }
  });
}

function showElement(el, visible) {
  el.style.display = visible ? null : "none";
}

// Hide or show extra form elements depending on which radio button is selected for
// newTabDestination.
function maintainNewTabUrlView() {
  const destination = document.querySelector("[name=newTabDestination]:checked").value;
  showElement(
    document.querySelector("#openVomnibarContainer"),
    destination == Settings.newTabDestinations.vimiumNewTabPage,
  );
  showElement(
    document.querySelector("[name=newTabCustomUrl]"),
    destination == Settings.newTabDestinations.customUrl,
  );
}

// Display the UI for link hint numbers vs. characters, depending upon the value of
// "filterLinkHints".
function maintainLinkHintsView() {
  const errors = getValidationErrors();
  const isFilteredLinkhints = getOptionEl("filterLinkHints").checked;
  showElement(
    document.querySelector("#link-hint-characters-container"),
    !isFilteredLinkhints || errors["linkHintCharacters"],
  );
  showElement(
    document.querySelector("#link-hint-numbers-container"),
    isFilteredLinkhints || errors["linkHintNumbers"],
  );
  showElement(
    document.querySelector("#wait-for-enter"),
    isFilteredLinkhints,
  );
}

export function prepareBackupSettings() {
  const settings = Settings.pruneOutDefaultValues(getSettingsFromForm());
  // Serialize the JSON keys in order, so that they're stable across backups. See #4764.
  const keys = Object.keys(settings).sort();
  const sortedSettings = Object.fromEntries(keys.map((k) => [k, settings[k]]));
  // Don't use an array replacer in JSON.stringify; it filters nested object keys too, which would
  // drop nested fields inside exclusionRules (e.g. `pattern`, `passKeys`). See #4853.
  return JSON.stringify(sortedSettings, null, 2) + "\n";
}

function onDownloadBackupClicked() {
  const settings = prepareBackupSettings();
  const blob = new Blob([settings]);
  document.querySelector("#download-backup").href = URL.createObjectURL(blob);
}

function onUploadBackupClicked() {
  if (document.activeElement) {
    document.activeElement.blur();
  }

  const files = event.target.files;
  if (files.length === 1) {
    const file = files[0];
    const reader = new FileReader();
    reader.readAsText(file);
    reader.onload = async () => {
      let backup;
      try {
        backup = JSON.parse(reader.result);
      } catch (error) {
        console.log("parsing error:", error);
        alert(VimiumI18n.t("o.restore.failed", { error }));
        return;
      }

      await Settings.setSettings(backup);
      setFormFromSettings(Settings.getSettings());
      const saveButton = document.querySelector("#save");
      saveButton.disabled = true;
      saveButton.textContent = VimiumI18n.t("o.save.saved");
      alert(VimiumI18n.t("o.restore.done"));
    };
  }
}

const testEnv = globalThis.window == null ||
  globalThis.window.location.search.includes("dom_tests=true");
if (!testEnv) {
  document.addEventListener("DOMContentLoaded", async () => {
    await Settings.onLoaded();
    DomUtils.injectUserCss();
    await Commands.init();
    await init();
  });
}
