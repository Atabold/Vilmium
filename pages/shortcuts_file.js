// Export and import of just the key bindings (plus how the shortcut panel opens), as a small JSON
// file. Used by the shortcut panel and the options page.

export const fileFormat = "vimium-shortcuts";

export function exportShortcuts() {
  const data = {
    format: fileFormat,
    version: 1,
    exported: new Date().toISOString(),
    keyMappings: Settings.get("keyMappings"),
    shortcutPanelTrigger: Settings.get("shortcutPanel_trigger"),
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "vimium-shortcuts.json";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

// Opens the file picker. Must be called from a click handler (before any await).
function pickFile() {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.addEventListener("change", () => resolve(input.files[0] || null));
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}

// Returns null if the user cancelled, { ok: false } for a file that isn't a shortcuts file, or
// { ok: true, previous } with the key mappings that were replaced (for undo).
export async function importShortcutsFromFile() {
  const file = await pickFile();
  if (!file) return null;
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    return { ok: false };
  }
  if (data?.format != fileFormat || typeof data.keyMappings != "string") return { ok: false };
  const previous = Settings.get("keyMappings");
  await Settings.set("keyMappings", data.keyMappings);
  if (["alt", "ctrl", "shift", "key"].includes(data.shortcutPanelTrigger)) {
    await Settings.set("shortcutPanel_trigger", data.shortcutPanelTrigger);
  }
  return { ok: true, previous };
}
