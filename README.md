# Hearth

Hearth helps a household decide what to cook. Members share a pantry, record allergies and submit meal preferences. A cook can review those choices, finalise a dish and confirm how much of each ingredient was used.

## Get the final demo

[Install Hearth.apk on Android](https://raw.githubusercontent.com/CherithaK/DTL/demo/hearth-final-project/public/Hearth.apk).

On the Windows demo laptop, install Node.js 24 with npm, then clone the demo branch and start the website:

```bat
git clone --branch demo/hearth-final-project --single-branch https://github.com/CherithaK/DTL.git Hearth
cd Hearth
Start-Hearth.cmd
```

Keep the launcher open. Connect the phone to the same Wi-Fi and enter the laptop’s Wi-Fi address printed in the launcher. Create a household on the laptop, then use its joining code on the phone. For voice on the phone, run `demo\\Share-Hearth-Website.cmd` once the server is running and enter its HTTPS address in Hearth. Configure the voice key as described below.

## Run locally

Use Node.js 24 and npm. From the repository root, install the dependencies and build the mobile web app.

```sh
npm ci
npm run build
npm start
```

Open [Hearth](http://localhost:3001/) for the app or [the phone preview](http://localhost:3001/mobile.html) for a 390 × 844 presentation frame that scales down on smaller screens. On first launch, create an account and create or join a household.

On Windows, double-click [Start-Hearth.cmd](./Start-Hearth.cmd) to launch the phone preview on port 4180. The launcher installs missing dependencies and builds the frontend on first use. After updating the source, run `npm run build` and restart the launcher to load the changes.

## Configure voice

Create a file named `.env` in the repository root and add this line with your Gnani project key. Restart the server after saving it.

```dotenv
GNANI_API_KEY=your-project-key
```

Voice requires an internet connection, Gnani speech and language model access, and microphone permission. Use localhost on the demo laptop or HTTPS on a physical phone. The Express server reads the key and makes provider requests. Keep the key in the ignored `.env` file.

## Demonstrate tomorrow’s meal plan

1. From **Home**, select English, Kannada or Hindi and tap **Call Hearth**. Allow the microphone and wait for the greeting.
2. Say “Plan tomorrow’s breakfast, lunch and dinner. I have fifteen minutes for breakfast.” Pause after speaking. Hearth displays its choices and listens for your next turn.
3. Say “Keep breakfast and lunch. Give me a different dinner.” Check the revised plan on screen.
4. Tap **Save preferences for tomorrow** and refresh. The three choices are stored as the signed-in member’s preferences for the next day in the Asia/Kolkata time zone. The cook can finalise meals separately.

The call runs inside the app. A dialable telephone number would require a separate telephony integration. Under **Meals**, **Find a meal with Evon** also accepts a single spoken or typed request for one meal slot.

## How the call works

| Component | Role |
| --- | --- |
| Browser microphone | Captures a short mono recording and detects when the caller pauses. |
| Gnani Prisma | Transcribes the recording in the selected language. |
| Hearth and Gnani Evon | Hearth filters the catalog using recorded household allergies and adds pantry availability. Evon receives candidate dishes, the current plan and recent conversation so it can revise individual meals. |
| Gnani Timbre | Produces the spoken reply. The in-app call can use browser speech synthesis if provider audio is unavailable. |
| SQLite | Stores the household’s data and commits all three preferences together when the caller taps Save. |

The React and TypeScript frontend lives in [src](./src). The Express API, catalog and SQLite schema live in [server](./server). The default database is `data/hearth.db`. For development, run `npm run dev` to start Vite and the API together.

The production build includes a PWA manifest, install icons and an offline screen. Meal planning and voice requests require a connection to the server. The mobile call, dinner revision and save-after-refresh flow have been tested with simulated provider responses. Rehearse a live Gnani call on the presentation device before a demo.
