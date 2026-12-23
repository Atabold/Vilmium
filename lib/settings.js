// The possible destinations for new tabs opened using Vimium's `createTab` command.
const newTabDestinations = {
  browserNewTabPage: "browserNewTabPage",
  vimiumNewTabPage: "vimiumNewTabPage",
  customUrl: "customUrl",
};

// HARDENED: the upstream default opened https://vimium.github.io/new-tab/ (a remote page) for the
// "create new tab" command. This build never loads it; it falls back to the browser's new tab.
const vimiumNewTabPageUrl = "about:newtab";

// The link hint CSS that Vimium shipped as the default before the UI redesign. If a user's stored
// value is exactly this, it's dropped so the new theme applies (see migrateLegacyHintCss).
const legacyDefaultLinkHintCss = `\
div > .vimiumHintMarker {
/* linkhint boxes */
background: -webkit-gradient(linear, left top, left bottom, color-stop(0%,#FFF785),
  color-stop(100%,#FFC542));
border: 1px solid #E3BE23;
}

div > .vimiumHintMarker span {
/* linkhint text */
color: black;
font-weight: bold;
font-size: 12px;
}

div > .vimiumHintMarker > .matchingCharacter {
}\
`;

// Keys stored alongside the settings which aren't in defaultOptions.
const legacySettingsKeys = ["settingsVersion", "newTabUrl", "passNextKeyKeys"];

const defaultOptions = {
  scrollStepSize: 60,
  smoothScroll: true,
  // The shortcut panel (double-tap Alt) rewrites this setting when you change a key there.
  keyMappings: "# Insert your preferred key mappings here.",
  linkHintCharacters: "sadfjklewcmpgh",
  linkHintNumbers: "0123456789",
  filterLinkHints: false,
  hideHud: false,
  hideUpdateNotifications: false,
  // Link hints are styled by Vimium's theme (see content_scripts/vimium.css). This setting is for
  // your own overrides on top of it.
  userDefinedLinkHintCss: `\
/* Your own CSS for link hints and the rest of Vimium's UI.
   Example: bigger link hints.

div > .vimiumHintMarker span {
  font-size: 14px;
}
*/\
`,
  // Appearance: "system" follows the OS; "light" and "dark" force a theme.
  uiTheme: "system",
  // Accent color used by link hints, the Vomnibar, the HUD and the shortcut panel.
  uiAccent: "#7c5cff",
  // More appearance choices (see lib/theme.js for the allowed values).
  // Size of the panel, the Vomnibar and the HUD: "small", "medium" or "large".
  uiScale: "medium",
  // Corner shape of every piece of UI: "sharp", "soft" or "round".
  uiCorners: "round",
  // Typeface of the UI: "system", "mono" or "serif". Only fonts already on the computer are used.
  uiFont: "system",
  // Link hints: "keycap" (accent key with an edge), "solid" (flat accent), "outline" (light with an
  // accent border) or "classic" (upstream Vimium's yellow).
  hintStyle: "keycap",
  // Link hint size: "small", "medium" or "large".
  hintSize: "medium",
  // Where the Vomnibar opens: "top" or "center".
  vomnibarPosition: "top",
  // Which bottom corner the HUD and the find bar use: "right", "center" or "left".
  hudPosition: "right",
  // How the shortcut panel opens: "alt", "ctrl" or "shift" (double-tap of that key), or "key" (no
  // double-tap; the panel opens with whatever key is bound to the showHelp command).
  shortcutPanel_trigger: "alt",
  // Language of Vimium's UI: "auto" follows the browser, otherwise a code from lib/i18n.js.
  uiLanguage: "auto",
  // Look for a newer release on GitHub once a week (see lib/updates.js). Off: nothing is contacted.
  updateCheck_auto: false,
  // Default exclusion rules.
  exclusionRules: [
    // Disable Vimium on Gmail.
    {
      passKeys: "",
      pattern: "https?://mail.google.com/*",
    },
  ],

  // NOTE: If a page contains both a single angle-bracket link and a double angle-bracket link,
  // then in most cases the single bracket link will be "prev/next page" and the double bracket
  // link will be "first/last page", so we put the single bracket first in the pattern string so
  // that it gets searched for first.

  // "\bprev\b,\bprevious\b,\bback\b,<,‹,←,«,≪,<<"
  previousPatterns: "prev,previous,back,older,<,\u2039,\u2190,\xab,\u226a,<<",
  // "\bnext\b,\bmore\b,>,›,→,»,≫,>>"
  nextPatterns: "next,more,newer,>,\u203a,\u2192,\xbb,\u226b,>>",
  // default/fall back search engine
  searchUrl: "https://www.google.com/search?q=",
  // put in an example search engine
  searchEngines: `\
w: https://www.wikipedia.org/w/index.php?title=Special:Search&search=%s Wikipedia

# More examples.
#
# Online suggestions are disabled.
#
# g: https://www.google.com/search?q=%s Google
# l: https://www.google.com/search?q=%s&btnI I'm feeling lucky...
# y: https://www.youtube.com/results?search_query=%s Youtube
# gm: https://www.google.com/maps?q=%s Google maps
# b: https://www.bing.com/search?q=%s Bing
# d: https://duckduckgo.com/?q=%s DuckDuckGo
# az: https://www.amazon.com/s/?field-keywords=%s
# qw: https://www.qwant.com/?q=%s Qwant\
`,
  newTabDestination: newTabDestinations.browserNewTabPage,
  newTabCustomUrl: "",
  openVomnibarOnNewTabPage: true,
  grabBackFocus: false,
  regexFindMode: false,
  waitForEnterForFilteredHints: true,
  helpDialog_showAdvancedCommands: false,
  ignoreKeyboardLayout: false,
};

/*
 * This class fetches and exposes the view over Vimium's settings data, which is stored in
 * chrome.storage. It merges the user's customizations into the default setting values.
 * It dispatches the "change" event when the settings have been changed.
 */
const Settings = {
  _settings: null,
  _chromeStorageListenerInstalled: false,

  defaultOptions,
  newTabDestinations,
  vimiumNewTabPageUrl,

  async onLoaded() {
    if (!this.isLoaded()) {
      await this.load();
    }
  },

  // HARDENED: settings are kept in chrome.storage.local (never synced to a browser account).
  // Local storage also holds other data (e.g. global marks), so only keys that are settings count.
  isSettingsKey(key) {
    return Object.hasOwn(defaultOptions, key) || legacySettingsKeys.includes(key);
  },

  pickSettings(items) {
    const result = {};
    for (const [k, v] of Object.entries(items)) {
      if (this.isSettingsKey(k)) result[k] = v;
    }
    return result;
  },

  async chromeStorageOnChanged(changes, area) {
    if (area == "local" && Object.keys(changes).some((k) => this.isSettingsKey(k))) {
      await this.load();
      this.dispatchEvent("change");
    }
  },

  async load() {
    // NOTE(philc): If we change the schema of the settings object in a backwards-incompatible way,
    // then we can fetch the whole storage object here and migrate any old settings the user has to
    // the new schema.
    if (!this._chromeStorageListenerInstalled) {
      this._chromeStorageListenerInstalled = true;
      chrome.storage.onChanged.addListener((changes, area) =>
        this.chromeStorageOnChanged(changes, area)
      );
    }

    let result = this.pickSettings(await chrome.storage.local.get(null));
    result = this.migrateSettingsIfNecessary(result);
    result["settingsVersion"] = Utils.getCurrentVersion();
    this._settings = Object.assign(globalThis.structuredClone(defaultOptions), result);
  },

  isLoaded() {
    return this._settings != null;
  },

  get(key) {
    if (!this.isLoaded()) {
      throw new Error(`Getting the setting ${key} before settings have been loaded.`);
    }
    return globalThis.structuredClone(this._settings[key]);
  },

  async set(key, value) {
    if (!this.isLoaded()) {
      throw new Error(`Writing the setting ${key} before settings have been loaded.`);
    }
    this._settings[key] = value;
    await this.setSettings(this._settings);
  },

  getSettings() {
    return globalThis.structuredClone(this._settings);
  },

  migratePre2_0(settings) {
    // Prior to Vimium version 2.0.0:
    // - In chrome.storages.sync, the value of each setting was encoded as a JSON string using
    //   JSON.stringify. This was probably an artifact of originally using localStorage, but is no
    //   longer necessary now that chrome.storage exists and can store objects. Note that when
    //   exporting a backup of settings on the options page, the values were not encoded as JSON
    //   strings.
    // - We only stored the settingsVersion key in the JSON payload when a user exported a backup of
    //   their settings. It wasn't set when writing the settings to chrome.storage.sync.

    // NOTE(philc): We want to migrate settings which have JSON-encoded values. Based on the notes
    // above, that should mean we only need to migrate if the settings object is missing a
    // "settingsVersion" key.
    const shouldMigrate = settings["settingsVersion"] == null;
    if (!shouldMigrate) return settings;

    // Migration for v2.0.0: decode all values so that they're not JSON string encoded.
    const newSettings = {};
    for (const [k, v] of Object.entries(settings)) {
      // Most pre-2.0 settings were strings, but the global marks were stored as native values. See
      // #4323. So check the setting value's type before migrating.
      if (typeof v === "string") {
        newSettings[k] = JSON.parse(v);
      } else {
        newSettings[k] = v;
      }
    }
    // This key is no longer stored in our settings, but rather chrome.storage.session.
    delete newSettings.passNextKeyKeys;
    return newSettings;
  },

  migratePre2_4(settings) {
    const version = settings["settingsVersion"];
    // In 2.4 we added some new settings which control the URL that new tabs are opened in.
    const shouldMigrate = version && (Utils.compareVersions(version, "2.4") < 0);
    if (!shouldMigrate) return settings;
    const previousDefaultNewTabUrl = "about:newtab";
    if (!settings.newTabUrl || settings.newTabUrl == previousDefaultNewTabUrl) {
      // newTabUrl was absent (user never changed from the default, so it was pruned from storage)
      // or was explicitly set to the browser's default new tab URL.
      settings.newTabDestination = newTabDestinations.browserNewTabPage;
    } else if (settings.newTabUrl == "pages/blank.html") {
      // This was meant to be used as a blank page, but we no longer include this page in Vimium.
      // We use "vimium.github.io/new-tab/" instead.
      settings.newTabDestination = newTabDestinations.vimiumNewTabPage;
    } else if (settings.newTabUrl) {
      // It's some other custom URL the user has set.
      settings.newTabDestination = newTabDestinations.customUrl;
      settings.newTabCustomUrl = settings.newTabUrl;
    }
    delete settings.newTabUrl;
    return settings;
  },

  migratePre2_4_1(settings) {
    // In migratePre2_4, there was a bug: pre-2.4 users who had never changed their newTabUrl (which
    // defaulted to "about:newtab") were incorrectly given newTabDestination = "vimiumNewTabPage".
    // Fix this by setting newTabDestination = "browserNewTabPage" for any 2.4.0 user who hasn't set
    // their newTabDestination to something other than "vimiumNewTabPage" (the default value).
    const version = settings["settingsVersion"];
    // Only run this for users that went through the buggy 2.4.0 migration (version >= "2.4" but <
    // "2.4.1"). Users upgrading directly from pre-2.4 are handled correctly by the (since
    // corrected) migratePre2_4 and should not have this fixup applied.
    const shouldMigrate = version &&
      (Utils.compareVersions(version, "2.4") >= 0) &&
      (Utils.compareVersions(version, "2.4.1") < 0);
    if (!shouldMigrate) return settings;
    const dest = settings.newTabDestination;
    if (!dest || dest == newTabDestinations.vimiumNewTabPage) {
      settings.newTabDestination = newTabDestinations.browserNewTabPage;
    }
    return settings;
  },

  // The old yellow link hint CSS would override the new themed hints. Drop it if the user never
  // changed it.
  migrateLegacyHintCss(settings) {
    const css = settings.userDefinedLinkHintCss;
    if (typeof css === "string" && css.trim() == legacyDefaultLinkHintCss.trim()) {
      delete settings.userDefinedLinkHintCss;
    }
    return settings;
  },

  // An earlier version of this build had an on/off switch for double-tapping Alt.
  migrateDoubleAltSetting(settings) {
    if ("shortcutPanel_doubleAlt" in settings) {
      if (settings.shortcutPanel_doubleAlt === false && settings.shortcutPanel_trigger == null) {
        settings.shortcutPanel_trigger = "key";
      }
      delete settings.shortcutPanel_doubleAlt;
    }
    return settings;
  },

  // Returns a settings object and performs any migrations required if the settings object is from
  // an older version of Vimium.
  migrateSettingsIfNecessary(settings) {
    settings = this.migratePre2_0(settings);
    settings = this.migratePre2_4(settings);
    settings = this.migratePre2_4_1(settings);
    settings = this.migrateLegacyHintCss(settings);
    settings = this.migrateDoubleAltSetting(settings);
    return settings;
  },

  async setSettings(settings) {
    settings = this.migrateSettingsIfNecessary(settings);
    settings["settingsVersion"] = Utils.getCurrentVersion();
    const result = this.pruneOutDefaultValues(settings);
    // If, after pruning, some keys were removed because their values are now equal to the default
    // values, then explicitly clear those from storage. Otherwise they will remain.
    // NOTE(philc): This kind of sharp edge is a reason to switch to storing the settings object as
    // one big object, rather than as top-level keys in chrome.storage. The tradeoff is that each
    // value in chrome-storage has a maximum size.
    const resultKeys = Object.keys(result);
    const removedKeys = Object.keys(settings).filter((key) => !resultKeys.includes(key));
    await chrome.storage.local.remove(removedKeys);
    await chrome.storage.local.set(result);
    await this.load();
  },

  // Returns a new object, removing the keys from `settings` which are equal to the default values
  // for those keys.
  pruneOutDefaultValues(settings) {
    const clonedSettings = globalThis.structuredClone(settings);
    for (const [k, v] of Object.entries(settings)) {
      if (JSON.stringify(v) == JSON.stringify(defaultOptions[k])) {
        delete clonedSettings[k];
      }
    }
    return clonedSettings;
  },

  // Used only by tests.
  async clear() {
    this._settings = null;
    await chrome.storage.local.remove(Object.keys(defaultOptions).concat(legacySettingsKeys));
  },
};

Object.assign(Settings, EventDispatcher);

globalThis.Settings = Settings;
