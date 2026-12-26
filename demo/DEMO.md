# Hearth final project demo

Extract the entire Windows x64 website package into a writable folder on the demo laptop. Double-click **Start-Hearth-Demo.cmd**. The browser opens the household website. Keep the launcher window open. The bundled runtime starts the API, website and SQLite database together. New accounts and changes persist in the extracted folder.

## Connect the Android phone

1. Join the same private Wi-Fi or phone hotspot as the laptop. If Windows prompts, allow Hearth's Node runtime on the private network.
2. In the phone browser, enter the laptop's Wi-Fi address printed in the launcher and add `/Hearth.apk`. Open the downloaded file and allow installation from that browser when Android prompts.
3. Launch **Hearth**, enter the same address without `/Hearth.apk`, and tap **Open kitchen**. The app remembers it. Tap **Kitchen connection** to change it if the network changes.
4. On the laptop create the cook's account and household. On the phone create a second member and join with the household code. A meal preference submitted on the phone appears on the laptop after refresh.

Android 8 or later is required. University or guest Wi-Fi may isolate devices. A private hotspot lets the devices reach one another. Each workflow run signs its APK with a new demo key. To install a later build signed with a different key, uninstall the previous APK first. Re-sign in to access the same household.

## Voice during the demo

Use **Call Hearth** on the laptop at `http://localhost:4180`. For live speech, place your project’s `.env` with `GNANI_API_KEY` beside the launcher and restart it. Provider access, internet and microphone permission are required. On Android, use an HTTPS kitchen URL or a USB connection for microphone access. With Android platform tools installed and USB debugging authorised, run `adb reverse tcp:4180 tcp:4180`, then connect the APK to `http://localhost:4180`. Ordinary Wi-Fi HTTP works for manual meal planning.

## Short presentation

Show the cook's pantry on the laptop. Submit a breakfast preference from the phone. Refresh the meal plan on the laptop, review the preference, finalise breakfast and confirm the ingredients used. Return to Pantry to show the updated stock. If voice is configured, use **Call Hearth** to plan tomorrow's meals and ask for a different dinner before saving.

## Share a live website link

With Hearth running, double-click **Share-Hearth-Website.cmd**. It downloads a pinned Cloudflare tunnel client on first use and prints a temporary public HTTPS address. Open that address in another browser or enter it in the APK for microphone access. Both devices use the same laptop database. Use a fresh demo household. Keep both windows and the internet connection open. Close the sharing window after presenting to end the link.
