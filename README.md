# Vilmium

![Animated Vilmium 2.0 demo showing the shortcut panel, appearance controls, and language options](assets/vilmium-2.0-demo.gif)

Browse by keyboard. Press **f** to label links, then type a label to follow it. Double-tap **left Alt** to see your shortcuts, change a binding or leave a key to the site.

Vilmium is a free, independent fork of [Vimium](https://github.com/philc/vimium) 2.4.2. The keyboard panel, local settings and appearance controls are part of this fork. See [contributors](CREDITS), the [MIT license](MIT-LICENSE.txt) and [privacy policy](PRIVACY.md).

## What's new in Vilmium 2.0

- 🌐 **14 interface languages.** Switch languages from the shortcut panel or Options.
- ⌨️ **Redesigned shortcut panel.** Search commands, remap keys, and spot shortcut conflicts in one place.
- 🎨 **Custom appearance.** Preview changes to themes, accent colors, typefaces, and link hints as you make them.
- 🎛️ **Per-site controls.** Turn shortcuts off for a site or let the page handle selected keys.

## Try the GitHub beta

1. Use desktop Chrome 123 or later. Download [Vilmium-2.4.2.3.zip](https://github.com/Atabold/Vilmium/releases/download/v2.4.2.3/Vilmium-2.4.2.3.zip) from the [Vilmium 2.0 public beta](https://github.com/Atabold/Vilmium/releases/tag/v2.4.2.3). Compare its SHA-256 with the published digest using `Get-FileHash .\Vilmium-2.4.2.3.zip` in PowerShell or `shasum -a 256 Vilmium-2.4.2.3.zip` on macOS.
2. Extract into a dedicated folder you can keep. Open `chrome://extensions`, enable Developer mode, click **Load unpacked** and select the folder containing manifest.json.
3. Allow access on the sites where you want shortcuts. Refresh a regular web page and dismiss the introduction. Tap left Alt twice. Select a key, press its replacement and press Enter to save. Use Undo to reverse the change.

| Keys | Action |
| --- | --- |
| f / Alt+F | Follow a labeled link here or in a new tab |
| o | Search history and bookmarks, open an address or submit a search in a new tab |
| Alt+T | Search open tabs |
| Alt+X | Find a command, including commands without a shortcut |
| Esc | Cancel the current action |

Open Options from the extension icon for language, appearance and settings. Detailed command notes are in English. The shortcut panel stays accessible when you turn shortcuts off for a site. Restrict site access in Chrome to prevent injection.

Chrome protects its internal pages, the Web Store and other extensions. The panel may be unavailable in the built-in PDF viewer or in a frame rewritten after load. Modifier shortcuts can conflict with site keys and keyboard layouts. Test on a spare profile before relying on them.

## Back up, upgrade or remove

In Options → Backup and restore, choose **Download backup**. Protect the file as private. Use **Restore** to select a trusted settings file. A settings export does not back up browser data or page marks.

For GitHub builds, check prereleases manually. Back up settings, verify the next ZIP and save the old folder separately. Replace the contents at the same path with the new extraction. Click **Reload** in Chrome and refresh open tabs. To roll back, restore the previous files at that path and reload. Restore compatible settings if needed. Store installations use Chrome updates. Avoid running two copies at once. Settings may need manual transfer between extension IDs.

To uninstall, select **Remove** on the extensions page. Delete the unpacked folder and exports if no longer needed. Clear site data separately to remove local page marks.

## Build and give feedback

From a clean source snapshot with Python 3.10+ run `python package.py`. The command writes and checks the ZIP under dist. Verify separately with `python package.py --verify dist/Vilmium-2.4.2.3.zip`. No dependencies or network access are required. The manual GitHub workflow runs the same build.

See [beta notes](BETA.md), [changes](CHANGELOG.md) and [feedback guidance](CONTRIBUTING.md).
