# Dilly Deli

[Visit Dilly Deli](https://dillion.dillonmay.com/dilly-deli/) or [open the kitchen editor](https://dillion.dillonmay.com/dilly-deli/kitchen/).

## Posting

1. Choose **New post** or select an existing title. Choose **Recipe**, **Video**, **Gallery photo** or **Kitchen note**. A recipe can also appear in Videos when it includes a cooking clip.
2. Add a cover image or link. A video can be a YouTube, Vimeo or direct HTTPS file link. Direct uploads support MP4, M4V and WebM up to 24 MB and JPEG, PNG, AVIF and WebP images up to 8 MB. Use an external video host for longer clips to keep the static site small. Strip private metadata, including location, before uploading.
3. Select **Preview**. Text drafts are stored in the current browser. Select **Restore draft** to bring one back. Reattach files after a reload.
4. Select **Publish**, **Publish changes** or **Remove post**. Check the title. Use a short-lived, fine-grained GitHub token with Contents read and write access scoped only to `the-real-dilly/dillion`. GitHub must allow the owner of the token to update `main`. Only enter this on the trusted HTTPS editor. Never put a token in a post, a URL or chat.
5. Confirm the action. The editor sends requests directly to GitHub, clears its token field and links to the commit and Pages deployment. If another edit prevented the commit, refresh and compare your draft with the latest post before trying again.

The editor shell is public. GitHub enforces who can publish. A single fast-forward update commits the post list and any uploads. Removing a post leaves previously uploaded media and Git history intact. Bookmarks are local to a visitor's browser.

## Development

Run `python -m http.server 3817 --bind 127.0.0.1` at the repository root. In another terminal run `python tests/site/dilly_deli.py` with Playwright and Chromium installed. The editor tests intercept GitHub requests locally. The public test uses the starter catalog.
