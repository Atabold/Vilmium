# How Vilmium uses data

Vilmium uses keyboard input and page information to navigate the browser. There is no developer analytics service, advertising, data sale or account sign-in. Vilmium does not sync its settings through Chrome. Chrome itself, sites you visit and search providers have their own data practices.

## On pages

On permitted sites and frames, scripts handle key events, including modifier shortcuts while typing. They inspect links, text, focus, selection and page structure for commands such as find and link hints. They can change the page to display controls and temporarily manage conflicting access keys. Vilmium does not keep a general keystroke log. Copy and paste commands interact with your clipboard. Clear clipboard history separately if needed.

Turning shortcuts off for a site leaves the shortcut panel available. To prevent access, restrict site permissions in Chrome. Built-in pages are restricted. File and incognito access depend on separate browser controls. If you grant incognito access, do not assume saved settings or marks are private to that window.

## Searches and navigation

The search bar matches open tab titles and addresses, bookmarks and browsing history locally. It uses Chrome's favicon service with page URLs. Chrome manages the underlying records and icons. Vilmium can also restore recently closed tabs through Chrome. Manage these records in the browser.

Typing in the search bar does not fetch remote suggestions. Submitting a search sends terms to the browser's search engine or a configured provider. Opening a result, custom new tab, link or pasted address contacts that destination. Providers and sites may receive your IP address, cookies and request details, and Chrome may record visits. Prefer HTTPS. Run only trusted bookmarklets and use trusted CSS and backups. These can affect pages or cause additional requests. The built-in GitHub update source is unset. Chrome manages store updates.

## Storage and removal

- This browser profile keeps settings, shortcuts, site rules, custom searches, appearance, onboarding state and global marks until replaced or removed. Global marks include the page address without the fragment, tab and session references and scroll position. Resetting preferences does not clear all marks.
- Local page marks use the site's own local storage. The site can read the address including query parameters, fragment and scroll position saved there. Clear site data in Chrome to delete these marks, including after uninstall. This can sign you out.
- Session storage holds recent find queries (up to 50 per list), tab recency, shortcuts and temporary UI data. Restart Chrome to end the session. In-memory history and bookmark indexes are rebuilt as needed.
- Remove Vilmium through Chrome's extensions page to clear extension storage. Delete exported settings and shortcut files separately. They can reveal site rules and other preferences. Browser history and provider records are independent of uninstall.

For privacy questions contact Atabold at <spotting-framing31@bravealias.com>. Share only redacted examples.
