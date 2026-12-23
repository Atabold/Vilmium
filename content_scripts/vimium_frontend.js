//
// This content script must be run prior to domReady so that we perform some operations very early.
//

let isEnabledForUrl = true;
let normalMode = null;

// This is set by initializeFrame. We can only get this frame's ID from the background page.
globalThis.frameId = null;

// We track whther the current window has the focus or not.
let windowHasFocus = null;
function windowIsFocused() {
  return windowHasFocus;
}

function initWindowIsFocused() {
  DomUtils.documentReady().then(() => windowHasFocus = document.hasFocus());
  globalThis.addEventListener(
    "focus",
    forTrusted(function (event) {
      if (event.target === window) {
        windowHasFocus = true;
      }
      return true;
    }),
    true,
  );
  globalThis.addEventListener(
    "blur",
    forTrusted(function (event) {
      if (event.target === window) {
        windowHasFocus = false;
      }
      return true;
    }),
    true,
  );
}

// True if this window should be focusable by various Vim commands (e.g. "nextFrame").
function isWindowFocusable() {
  // Avoid focusing tiny frames. See #1317.
  return !DomUtils.windowIsTooSmall() && (document.body?.tagName.toLowerCase() != "frameset");
}

// If an input grabs the focus before the user has interacted with the page, then grab it back (if
// the grabBackFocus option is set).
class GrabBackFocus extends Mode {
  constructor() {
    super();
    let listener;
    const exitEventHandler = () => {
      return this.alwaysContinueBubbling(() => {
        this.exit();
        chrome.runtime.sendMessage({
          handler: "sendMessageToFrames",
          message: { handler: "userIsInteractingWithThePage" },
        });
      });
    };

    super.init({
      name: "grab-back-focus",
      keydown: exitEventHandler,
    });

    // True after we've grabbed back focus to the page and logged it via console.log , so web devs
    // using Vimium don't get confused.
    this.logged = false;

    this.push({
      _name: "grab-back-focus-mousedown",
      mousedown: exitEventHandler,
    });

    if (this.modeIsActive) {
      if (Settings.get("grabBackFocus")) {
        this.push({
          _name: "grab-back-focus-focus",
          focus: (event) => this.grabBackFocus(event.target),
        });
        // An input may already be focused. If so, grab back the focus.
        if (document.activeElement) {
          this.grabBackFocus(document.activeElement);
        }
      } else {
        this.exit();
      }
    }

    // This mode is active in all frames. A user might have begun interacting with one frame without
    // other frames detecting this. When one GrabBackFocus mode exits, we broadcast a message to
    // inform all GrabBackFocus modes that they should exit; see #2296.
    chrome.runtime.onMessage.addListener(
      listener = ({ name }) => {
        if (name === "userIsInteractingWithThePage") {
          chrome.runtime.onMessage.removeListener(listener);
          if (this.modeIsActive) {
            this.exit();
          }
        }
        // We will not be calling sendResponse.
        return false;
      },
    );
  }

  grabBackFocus(element) {
    if (!DomUtils.isFocusable(element)) {
      return this.continueBubbling;
    }

    if (!this.logged && (element !== document.body)) {
      this.logged = true;
      if (!globalThis.vimiumDomTestsAreRunning) {
        console.log("An auto-focusing action on this page was blocked by Vilmium.");
      }
    }
    element.blur();
    return this.suppressEvent;
  }
}

// Pages can load new content dynamically and change the displayed URL using history.pushState.
// Since this can often be indistinguishable from an actual new page load for the user, we should
// also re-start GrabBackFocus for these as well. This fixes issue #1622.
handlerStack.push({
  _name: "GrabBackFocus-pushState-monitor",
  click(event) {
    // If a focusable element is focused, the user must have clicked on it. Retain focus and bail.
    if (DomUtils.isFocusable(document.activeElement)) {
      return true;
    }

    let target = event.target;

    while (target) {
      // Often, a link which triggers a content load and url change with javascript will also have
      // the new url as it's href attribute.
      if (
        (target.tagName === "A") &&
        (target.origin === document.location.origin) &&
        // Clicking the link will change the url of this frame.
        ((target.pathName !== document.location.pathName) ||
          (target.search !== document.location.search)) &&
        (["", "_self"].includes(target.target) ||
          ((target.target === "_parent") && (globalThis.parent === window)) ||
          ((target.target === "_top") && (globalThis.top === window)))
      ) {
        return new GrabBackFocus();
      } else {
        target = target.parentElement;
      }
    }
    return true;
  },
});

function installModes() {
  // Install the permanent modes. The permanently-installed insert mode tracks focus/blur events,
  // and activates/deactivates itself accordingly.
  normalMode = new NormalMode();
  normalMode.init();
  // Initialize components upon which normal mode depends.
  Scroller.init();
  FindModeHistory.init();
  new InsertMode({ permanent: true });
  if (isEnabledForUrl) {
    new GrabBackFocus();
  }
  // Return the normalMode object (for the tests).
  return normalMode;
}

// document is null in our tests.
let previousUrl = globalThis.document?.location.href;

// When we're informed by the background page that a URL in this tab has changed, we check if we
// have the correct enabled state (but only if this frame has the focus).
const checkEnabledAfterURLChange = forTrusted(function (_request) {
  // The background page can't tell if the URL has actually changed after a client-side
  // history.pushState call. To limit log spam, ignore spurious URL change events where the URL
  // didn't actually change.
  if (previousUrl == document.location.href) {
    return;
  } else {
    previousUrl = document.location.href;
  }
  // The URL changing feels like navigation to the user, so reset the scroller (see #3119).
  Scroller.reset();
  if (windowIsFocused()) {
    checkIfEnabledForUrl();
  }
});

// If our extension gets uninstalled, reloaded, or updated, the content scripts for the old version
// become orphaned: they remain running but cannot communicate with the background page or invoke
// most extension APIs. There is no Chrome API to be notified of this event, so we test for it every
// time a keystroke is pressed before we act on that keystroke. https://stackoverflow.com/a/64407849
const extensionHasBeenUnloaded = () => chrome.runtime?.id == null;

// Wrapper to install event listeners.  Syntactic sugar.
function installListener(element, event, callback) {
  element.addEventListener(
    event,
    forTrusted(function () {
      if (extensionHasBeenUnloaded()) {
        console.log("Vilmium extension has been unloaded. Unloading content script.");
        onUnload();
        return;
      }
      if (isEnabledForUrl) {
        return callback.apply(this, arguments);
      } else {
        return true;
      }
    }),
    true,
  );
}

// Installing or uninstalling listeners is error prone. Instead we elect to check isEnabledForUrl
// each time so we know whether the listener should run or not.
// Note: We install the listeners even if Vimium is disabled. See comment in commit
// 6446cf04c7b44c3d419dc450a73b60bcaf5cdf02.
const installListeners = Utils.makeIdempotent(function () {
  // Key event handlers fire on window before they do on document. Prefer window for key events so
  // the page can't set handlers to grab the keys before us.
  const events = ["keydown", "keypress", "keyup", "click", "focus", "blur", "mousedown", "scroll"];
  for (const type of events) {
    installListener(globalThis, type, (event) => handlerStack.bubbleEvent(type, event));
  }
  installListener(
    document,
    "DOMActivate",
    (event) => handlerStack.bubbleEvent("DOMActivate", event),
  );
});

// Whenever we get the focus, check if we should be enabled.
const onFocus = forTrusted(function (event) {
  if (event.target === window) {
    checkIfEnabledForUrl();
  }
});

// We install these listeners directly (that is, we don't use installListener) because we still need
// to receive events when Vimium is not enabled.
globalThis.addEventListener("focus", onFocus, true);
globalThis.addEventListener("hashchange", checkEnabledAfterURLChange, true);

async function initializeOnDomReady() {
  // Tell the background page we're in the domReady state.
  await chrome.runtime.sendMessage({ handler: "domReady" });
  showPanelIntroIfPending();

  const isVimiumNewTabPage = document.location.href == Settings.vimiumNewTabPageUrl;
  if (!isVimiumNewTabPage) return;

  // Show the Vomnibar.
  await Settings.onLoaded();
  if (Settings.get("openVomnibarOnNewTabPage")) {
    await Utils.populateBrowserInfo();
    DomUtils.injectUserCss();
    Vomnibar.activate(0, {});
  }
}

const onUnload = Utils.makeIdempotent(() => {
  HintCoordinator.exit({ isSuccess: false });
  handlerStack.reset();
  isEnabledForUrl = false;
  globalThis.removeEventListener("focus", onFocus, true);
  globalThis.removeEventListener("hashchange", checkEnabledAfterURLChange, true);
});

function setScrollPosition({ scrollX, scrollY }) {
  DomUtils.documentReady().then(() => {
    if (!DomUtils.isTopFrame()) return;
    Utils.nextTick(function () {
      globalThis.focus();
      document.body.focus();
      if ((scrollX > 0) || (scrollY > 0)) {
        Marks.setPreviousPosition();
        globalThis.scrollTo(scrollX, scrollY);
      }
    });
  });
}

const flashFrame = (() => {
  let highlightedFrameElement = null;
  return () => {
    if (highlightedFrameElement == null) {
      highlightedFrameElement = DomUtils.createElement("div");

      // Create a shadow DOM wrapping the frame so the page's styles don't interfere with ours.
      const shadowDOM = highlightedFrameElement.attachShadow({ mode: "open" });

      // Inject stylesheet.
      const styleEl = DomUtils.createElement("style");
      const vimiumCssUrl = chrome.runtime.getURL("content_scripts/vimium.css");
      styleEl.textContent = `@import url("${vimiumCssUrl}");`;
      shadowDOM.appendChild(styleEl);

      const frameEl = DomUtils.createElement("div");
      frameEl.className = "vimium-reset vimium-highlighted-frame";
      shadowDOM.appendChild(frameEl);
    }

    document.documentElement.appendChild(highlightedFrameElement);
    Utils.setTimeout(200, () => highlightedFrameElement.remove());
  };
})();

//
// Called from the backend in order to change frame focus.
//
function focusThisFrame(request) {
  // It should never be the case that we get a forceFocusThisFrame request on a window that isn't
  // focusable, because the background script checks that the window is focusable before sending the
  // focusFrame message.
  if (!request.forceFocusThisFrame && !isWindowFocusable()) return;

  Utils.nextTick(function () {
    globalThis.focus();
    // On Firefox, window.focus doesn't always draw focus back from a child frame (bug 554039). We
    // blur the active element if it is an iframe, which gives the window back focus as intended.
    if (document.activeElement.tagName.toLowerCase() === "iframe") {
      document.activeElement.blur();
    }
    if (request.highlight) {
      flashFrame();
    }
  });
}

// Used by the focusInput command.
globalThis.lastFocusedInput = (function () {
  // Track the most recently focused input element.
  let recentlyFocusedElement = null;
  globalThis.addEventListener(
    "focus",
    forTrusted(function (event) {
      if (DomUtils.isEditable(event.target)) {
        recentlyFocusedElement = event.target;
      }
    }),
    true,
  );
  return () => recentlyFocusedElement;
})();

const messageHandlers = {
  getFocusStatus(_request, _sender) {
    return {
      focused: windowIsFocused(),
      focusable: isWindowFocusable(),
    };
  },
  focusFrame(request) {
    focusThisFrame(request);
  },
  getScrollPosition(_ignoredA, _ignoredB) {
    if (DomUtils.isTopFrame()) {
      return { scrollX: globalThis.scrollX, scrollY: globalThis.scrollY };
    }
  },
  setScrollPosition,
  checkEnabledAfterURLChange,
  // Sent by the shortcut panel after the user turns Vimium on or off for the site.
  recheckEnabled: () => checkIfEnabledForUrl(),
  runInTopFrame({ sourceFrameId, registryEntry }) {
    // TODO(philc): it seems to me that we should be able to get rid of this runInTopFrame
    // command, and instead use chrome.tabs.sendMessage with a frameId 0 from the background page.
    if (DomUtils.isTopFrame()) {
      return NormalModeCommands[registryEntry.command](sourceFrameId, registryEntry);
    }
  },
  linkHintsMessage(request, sender) {
    if (HintCoordinator.willHandleMessage(request.messageType)) {
      return HintCoordinator[request.messageType](request, sender);
    }
  },
  showMessage(request) {
    HUD.show(request.message, 2000);
  },
};

async function handleMessage(request, sender) {
  // Some requests are so frequent and noisy (like checkEnabledAfterURLChange on
  // docs.google.com) that we silence debug logging for just those requests so the rest remain
  // useful.
  if (!request.silenceLogging) {
    Utils.debugLog(
      "frontend.js: onMessage:%otype:%o",
      request.handler,
      request.messageType,
      // request // Often useful for debugging.
    );
  }
  request.isTrusted = true;
  // Some request are handled elsewhere in the code base; ignore them here.
  const shouldHandleMessage = request.handler !== "userIsInteractingWithThePage" &&
    (isEnabledForUrl ||
      ["checkEnabledAfterURLChange", "runInTopFrame", "recheckEnabled"].includes(request.handler));
  if (shouldHandleMessage) {
    const result = await messageHandlers[request.handler](request, sender);
    return result;
  }
}

//
// Complete initialization work that should be done prior to DOMReady.
//
async function initializePreDomReady() {
  // Run this as early as possible, so the page can't register any event handlers before us.
  // The double-tap listeners go first so they see every key, including keys Vimium consumes.
  DoubleTapTrigger.install();
  installListeners();
  // NOTE(philc): I'm blocking further Vimium initialization on this, for simplicity. If necessary
  // we could allow other tasks to run concurrently.
  await checkIfEnabledForUrl();

  Utils.addChromeRuntimeOnMessageListener(
    Object.keys(messageHandlers),
    handleMessage,
  );
}

// Check if Vimium should be enabled or not based on the top frame's URL.
async function checkIfEnabledForUrl() {
  const promises = [];
  promises.push(chrome.runtime.sendMessage({ handler: "initializeFrame" }));
  if (!Settings.isLoaded()) {
    promises.push(Settings.onLoaded());
  }
  const [response] = await Promise.all(promises);

  // The shortcut panel must keep working on sites where Vimium is off: that's where the user turns
  // it back on. The site's pass keys don't apply inside the panel either.
  const isPanel = globalThis.isVimiumHelpDialogPage;
  isEnabledForUrl = isPanel ? true : response.isEnabledForUrl;

  // This browser info is used by other content scripts, but can only be determinted by the
  // background page.
  Utils._isFirefox = response.isFirefox;
  Utils._firefoxVersion = response.firefoxVersion;
  Utils._browserInfoLoaded = true;
  // This is the first time we learn what this frame's ID is.
  globalThis.frameId = response.frameId;

  if (normalMode == null) installModes();
  normalMode.setPassKeys(isPanel ? "" : response.passKeys);
  AccessKeyGuard.update();
  // Hide the HUD if we're not enabled.
  if (!isEnabledForUrl) HUD.hide(true, false);
}

// If this content script is running in the help dialog's iframe, then use the HelpDialogPage's
// methods to control the dialog. Otherwise, load the help dialog in a UIComponent iframe.
const HelpDialog = {
  helpUI: null,

  isShowing() {
    if (globalThis.isVimiumHelpDialogPage) return true;
    return this.helpUI && this.helpUI.showing;
  },

  abort() {
    if (globalThis.isVimiumHelpDialogPage) throw new Error("This should be impossible.");
    if (this.isShowing()) {
      return this.helpUI.hide(false);
    }
  },

  async toggle(request) {
    // If we're in the help dialog page already and the user has typed a key to show the help
    // dialog, then we should hide it.
    if (globalThis.isVimiumHelpDialogPage) return HelpDialogPage.hide();

    if (this.helpUI == null) {
      await DomUtils.documentComplete();
      this.helpUI = new UIComponent();
      this.helpUI.load("pages/help_dialog_page.html", "vimium-help-dialog-frame");
    }
    if (this.isShowing()) {
      this.helpUI.hide();
    } else {
      return this.helpUI.show(
        { name: "show", url: document.location.href, intro: !!request.intro },
        { focus: true, sourceFrameId: request.sourceFrameId },
      );
    }
  },
};

// After a fresh install, the first visible web page opens the shortcut panel once, so new users
// discover it.
async function showPanelIntroIfPending() {
  const isTopFrame = globalThis.top == globalThis.self;
  if (!isTopFrame || globalThis.isVimiumHelpDialogPage || !isEnabledForUrl) return;
  if (document.visibilityState != "visible") return;
  if (!/^https?:/.test(document.location.href)) return;
  const claimed = await chrome.runtime.sendMessage({ handler: "claimPanelIntro" });
  if (claimed) HelpDialog.toggle({ sourceFrameId: globalThis.frameId, intro: true });
}

// Double-tapping a modifier key (Alt by default; see the shortcutPanel_trigger setting) toggles the
// shortcut panel. A tap is the key pressed and released on its own, so combinations like Alt+F
// never count. AltGr is excluded: it reports Ctrl and Alt together.
const DoubleTapTrigger = {
  // Max time between the two taps, and max time the key may be held for one tap.
  maxGapMs: 450,
  maxHoldMs: 500,
  downTime: null,
  tapIsClean: false,
  lastTapTime: 0,

  keyNames: { alt: "Alt", ctrl: "Control", shift: "Shift" },

  install: Utils.makeIdempotent(function () {
    const onKeydown = forTrusted((event) => DoubleTapTrigger.onKeydown(event));
    const onKeyup = forTrusted((event) => DoubleTapTrigger.onKeyup(event));
    globalThis.addEventListener("keydown", onKeydown, true);
    globalThis.addEventListener("keyup", onKeyup, true);
    globalThis.addEventListener("blur", () => DoubleTapTrigger.reset(), true);
  }),

  // The key name (as in KeyboardEvent.key) to watch, or null when double-tap is off.
  triggerKey() {
    if (!Settings.isLoaded()) return null;
    return this.keyNames[Settings.get("shortcutPanel_trigger")] || null;
  },

  // This also works on sites where Vimium is turned off, so the panel can turn it back on.
  isEnabled() {
    return this.triggerKey() != null && !globalThis.vimiumKeyRecorderActive &&
      !extensionHasBeenUnloaded();
  },

  reset() {
    this.downTime = null;
    this.tapIsClean = false;
    this.lastTapTime = 0;
  },

  isBareTap(event, key) {
    if (event.key != key) return false;
    const others = { Alt: ["ctrlKey", "metaKey", "shiftKey"], Control: ["altKey", "metaKey", "shiftKey"], Shift: ["altKey", "ctrlKey", "metaKey"] }[key];
    return others.every((m) => !event[m]);
  },

  // With "a key of my choice", the panel opens through the showHelp command, which doesn't run on
  // sites where Vimium is off. So that the panel can still be opened there (it's where Vimium is
  // turned back on), a panel key that uses Alt, Ctrl or Cmd keeps working on those sites. A plain
  // key (like "?") is left to the site; the toolbar button works there instead.
  isPanelKeyOnDisabledSite(event) {
    if (isEnabledForUrl || globalThis.isVimiumHelpDialogPage) return false;
    if (!Settings.isLoaded() || Settings.get("shortcutPanel_trigger") != "key") return false;
    if (extensionHasBeenUnloaded()) return false;
    // AltGr (Ctrl+Alt on Windows) types characters on many keyboards.
    if (event.ctrlKey && event.altKey) return false;
    const keyString = KeyboardUtils.getKeyCharString(event);
    if (!keyString || !/^<(?:[acm]-)/.test(keyString)) return false;
    return normalMode?.keyMapping?.[keyString]?.command == "showHelp";
  },

  onKeydown(event) {
    if (this.isPanelKeyOnDisabledSite(event)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) this.toggle();
      return;
    }
    const key = this.triggerKey();
    if (key && this.isBareTap(event, key)) {
      if (!event.repeat) {
        this.downTime = event.timeStamp;
        this.tapIsClean = true;
      }
    } else {
      // Any other key (or a modifier combination) cancels the gesture.
      this.tapIsClean = false;
      this.lastTapTime = 0;
    }
  },

  onKeyup(event) {
    const key = this.triggerKey();
    if (!key || event.key != key) return;
    const held = this.downTime == null ? Infinity : event.timeStamp - this.downTime;
    const isTap = this.tapIsClean && held <= this.maxHoldMs;
    this.downTime = null;
    this.tapIsClean = false;
    if (!isTap || !this.isEnabled()) {
      this.lastTapTime = 0;
      return;
    }
    // On Windows and Linux, releasing Alt on its own moves the focus to the browser's menu button,
    // which would swallow the second tap. Cancelling the keyup prevents that.
    if (key == "Alt") event.preventDefault();
    if (this.lastTapTime && (event.timeStamp - this.lastTapTime) <= this.maxGapMs) {
      this.lastTapTime = 0;
      this.toggle();
    } else {
      this.lastTapTime = event.timeStamp;
    }
  },

  toggle() {
    if (globalThis.isVimiumHelpDialogPage) {
      return HelpDialogPage.hide();
    }
    // The panel lives in the top frame, whichever frame has the focus.
    chrome.runtime.sendMessage({
      handler: "sendMessageToFrames",
      message: {
        handler: "runInTopFrame",
        sourceFrameId: globalThis.frameId,
        registryEntry: { command: "showHelp", options: {} },
      },
    });
  },
};

// Some sites define access keys (e.g. Wikipedia: Alt+X = random article, Alt+H = page history).
// In Chromium on Windows and Linux they fire on Alt+letter, the same keys as Vimium's Alt
// shortcuts. This removes the page's access keys that collide with one of the user's Alt
// shortcuts, so Vimium's shortcut always wins. Other access keys are left alone.
const AccessKeyGuard = {
  letters: new Set(),
  observer: null,

  // The characters used by single-stroke Alt shortcuts, e.g. "<a-x>" -> "x". Keys the user left to
  // this site ("Keys left to the site") don't count: there the site's access key should work.
  collectLetters() {
    const letters = new Set();
    const mapping = normalMode?.keyMapping || {};
    for (const [key, value] of Object.entries(mapping)) {
      const m = key.match(/^<a-(.)>$/i);
      if (!m || !value || !value.command) continue;
      if (normalMode.hasPassKey?.(key)) continue;
      letters.add(m[1].toLowerCase());
    }
    return letters;
  },

  update() {
    if (globalThis.isVimiumHelpDialogPage || !document.documentElement) return;
    this.letters = isEnabledForUrl ? this.collectLetters() : new Set();
    this.restore();
    if (this.letters.size == 0) return;
    this.scan(document);
    if (!this.observer) {
      this.observer = new MutationObserver((records) => {
        for (const record of records) {
          if (record.type == "attributes") {
            this.disarm(record.target);
          } else {
            for (const node of record.addedNodes) {
              if (node.nodeType == Node.ELEMENT_NODE) this.scan(node);
            }
          }
        }
      });
      this.observer.observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["accesskey"],
      });
    }
  },

  scan(root) {
    if (root.hasAttribute?.("accesskey")) this.disarm(root);
    for (const el of root.querySelectorAll?.("[accesskey]") || []) this.disarm(el);
  },

  // Gives back the access keys that no longer collide with a shortcut: the shortcut was changed,
  // its key was left to the site, or Vimium was turned off for the site.
  restore() {
    for (const el of document.querySelectorAll("[data-vimium-accesskey]")) {
      const value = el.getAttribute("data-vimium-accesskey");
      if (this.letters.has(value.trim().toLowerCase())) continue;
      el.removeAttribute("data-vimium-accesskey");
      if (!el.hasAttribute("accesskey")) el.setAttribute("accesskey", value);
    }
  },

  disarm(el) {
    const value = el.getAttribute?.("accesskey");
    if (!value || !isEnabledForUrl) return;
    if (this.letters.has(value.trim().toLowerCase())) {
      el.setAttribute("data-vimium-accesskey", value);
      el.removeAttribute("accesskey");
    }
  },
};

const testEnv = globalThis.window == null;
if (!testEnv) {
  initWindowIsFocused();
  initializePreDomReady();
  DomUtils.documentReady().then(initializeOnDomReady);
}

Object.assign(globalThis, {
  HelpDialog,
  DoubleTapTrigger,
  AccessKeyGuard,
  // Used by insert mode to run Alt/Ctrl shortcuts while typing.
  getNormalMode: () => normalMode,
  handlerStack,
  windowIsFocused,
  // These are exported for normal mode and link-hints mode.
  focusThisFrame,
  // Exported only for tests.
  installModes,
});
