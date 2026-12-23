// Checks GitHub for a newer release of this build. Nothing is contacted unless the user clicks
// "Check for updates" in the settings, or turns on the weekly check (off by default). The only
// server ever contacted is api.github.com (allowed by connect-src in manifest.json's CSP).
const VimiumUpdates = {
  // "owner/repo" on GitHub where releases are published. Empty: updates aren't set up.
  repo: "",

  weekMs: 7 * 24 * 60 * 60 * 1000,

  isConfigured() {
    return /^[\w.-]+\/[\w.-]+$/.test(this.repo);
  },

  currentVersion() {
    return chrome.runtime.getManifest().version;
  },

  // Compares dotted version numbers: 1 if a > b, -1 if a < b, 0 if equal.
  compareVersions(a, b) {
    const pa = String(a).replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
    const pb = String(b).replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d != 0) return d > 0 ? 1 : -1;
    }
    return 0;
  },

  // Asks GitHub for the latest release and stores the result in chrome.storage.local
  // ("updateInfo"). Returns that result.
  async check() {
    const info = { checkedAt: Date.now() };
    try {
      const response = await fetch(`https://api.github.com/repos/${this.repo}/releases/latest`, {
        headers: { Accept: "application/vnd.github+json" },
        credentials: "omit",
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
      const release = await response.json();
      const zip = (release.assets || []).find((a) => a.name.endsWith(".zip"));
      info.latest = String(release.tag_name || "").replace(/^v/, "");
      info.url = release.html_url;
      info.downloadUrl = zip?.browser_download_url || release.html_url;
      info.isNewer = this.compareVersions(info.latest, this.currentVersion()) > 0;
    } catch (error) {
      info.error = String(error.message || error);
    }
    await chrome.storage.local.set({ updateInfo: info });
    await this.updateBadge(info);
    return info;
  },

  async lastResult() {
    return (await chrome.storage.local.get("updateInfo")).updateInfo || null;
  },

  // A small mark on the toolbar icon when a newer version exists.
  async updateBadge(info) {
    if (!chrome.action?.setBadgeText) return;
    const isNewer = info?.isNewer && this.compareVersions(info.latest, this.currentVersion()) > 0;
    await chrome.action.setBadgeText({ text: isNewer ? "↑" : "" });
    if (isNewer) await chrome.action.setBadgeBackgroundColor({ color: "#7c5cff" });
  },

  // Called by the background page on browser start: checks at most once a week, and only if the
  // user turned the weekly check on.
  async checkIfDue() {
    if (!this.isConfigured() || !Settings.get("updateCheck_auto")) return;
    const last = await this.lastResult();
    if (last && Date.now() - last.checkedAt < this.weekMs) {
      await this.updateBadge(last);
      return;
    }
    await this.check();
  },
};

globalThis.VimiumUpdates = VimiumUpdates;
