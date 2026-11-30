# Aureole

A full-screen music visualizer that runs entirely in the browser. It moves with a microphone, with a song played from the iPad, or with a short built-in demo. Gold & Black is the default color. Nothing is uploaded and there is no account.

The site is a static Vite app. `docs/` is the built site, ready for GitHub Pages.

## Run it locally

```bash
npm install
npm run dev
```

Open the URL Vite prints (port 47221). Tap **Use microphone**, **Play a song**, or **Watch a demo**. The microphone and a song only start after that tap, which is what iPad Safari requires.

## Rebuild the site

```bash
npm install
npm run build
```

`npm run build` typechecks and writes a fresh `docs/` folder (`index.html`, `assets/`, and `.nojekyll`). Asset URLs are relative, so the same files work at `https://<user>.github.io/<repo>/`.

## Publish on GitHub Pages

1. Push this project to a GitHub repository. The `docs/` folder has to be on the branch you publish.
2. On GitHub, open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Choose branch **main** and folder **/docs**, then save.
5. Wait until GitHub shows the site URL: `https://<user>.github.io/<repo>/`.
6. On the iPad, open that URL in Safari. The page is served over HTTPS, which is required for the microphone.

After a later change, run `npm run build`, commit the updated `docs/` folder, and push. GitHub Pages picks up the new files from `main`.

## On an iPad

- Tap **Use microphone** and allow the microphone when Safari asks. If it stays blocked, open **Settings → Safari → Microphone** and allow the site, then tap the button again.
- Tap **Play a song** and choose an MP3, M4A, or WAV. The song plays through the iPad and loops until you tap **Stop**.
- You can also leave the microphone on and play music from a speaker in the room. The picture follows that sound.
- **Full screen** uses the browser full-screen mode where it exists. iPad Safari often keeps its own toolbar; **Hide controls** clears Aureole’s buttons, and a tap brings them back. Adding the page to the Home Screen gives the fullest view.
- **Gold & Black** (amber, rich gold, and a pale-gold glow on black) is selected by default. Violet, Tide, Rose Ember, and Glacier are the other choices. The choice is saved on this device.

Audio is analyzed in the browser with the Web Audio API. There are no network calls, analytics, or secrets.
