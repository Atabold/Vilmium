// The "Updates" section of the options page.
import "../lib/updates.js";

export const UpdateChecker = {
  init() {
    this.button = document.querySelector("#check-updates");
    this.status = document.querySelector("#update-status");
    this.button.addEventListener("click", () => this.checkNow());
    this.renderStatus();
  },

  async checkNow() {
    this.button.disabled = true;
    this.status.textContent = VimiumI18n.t("o.updates.checking");
    await VimiumUpdates.check();
    this.button.disabled = false;
    await this.renderStatus();
  },

  async renderStatus() {
    if (!this.status) return;
    document.querySelector("#installed-version").textContent = VimiumI18n.t("o.updates.version", {
      version: VimiumUpdates.currentVersion(),
    });
    if (!VimiumUpdates.isConfigured()) {
      this.button.disabled = true;
      this.status.textContent = VimiumI18n.t("o.updates.notConfigured");
      return;
    }
    const info = await VimiumUpdates.lastResult();
    this.status.textContent = "";
    if (!info) return;
    if (info.error) {
      this.status.textContent = VimiumI18n.t("o.updates.failed", { error: info.error });
    } else if (VimiumUpdates.compareVersions(info.latest, VimiumUpdates.currentVersion()) > 0) {
      this.status.textContent = VimiumI18n.t("o.updates.available", { version: info.latest }) + " ";
      const link = document.createElement("a");
      link.href = info.downloadUrl;
      link.target = "_blank";
      link.textContent = VimiumI18n.t("o.updates.download");
      this.status.appendChild(link);
    } else {
      this.status.textContent = VimiumI18n.t("o.updates.upToDate");
    }
  },
};
