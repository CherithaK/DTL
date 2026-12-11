# Hearth

Hearth helps a household decide what to cook. Members share a pantry, record allergies and submit meal preferences. A cook can review those choices, finalise a dish and confirm how much of each ingredient was used.

## Open on a phone

[Open Hearth](https://hearth-dtl-rvce.vercel.app) or [show the phone layout on a projector](https://hearth-dtl-rvce.vercel.app/mobile.html). Tap **Try the voice demo** to create a private sample household with three members and a stocked pantry. Keep the same browser session to revisit the demo. Personal accounts can register and join a shared family.

The public demo uses the built-in catalogue planner with browser speech where available. A private presenter invitation enables the paid Gnani APIs. The label during a call shows which planner answered. Use the text field or suggested requests if classroom noise interferes.

On Android, open the link in Chrome and select **Add to Home screen**. On iPhone, use Safari’s **Share** menu and select **Add to Home Screen**. Open the presenter link in the browser you plan to demonstrate in.

## Run locally

Use Node.js 24 and npm. From the repository root, install the dependencies and build the mobile web app.

```sh
npm ci
npm run build
npm start
```

Open [Hearth](http://localhost:3001/) for the app or [the phone preview](http://localhost:3001/mobile.html) for a 390 × 844 presentation frame that scales down on smaller screens. On first launch, try the demo or register a personal account.

On Windows, double-click [Start-Hearth.cmd](./Start-Hearth.cmd) to launch the phone preview on port 4180. The launcher installs missing dependencies and builds the frontend on first use. After updating the source, run `npm run build` and restart the launcher to load the changes.

## App and call languages

Choose English, हिन्दी, ಕನ್ನಡ, తెలుగు or தமிழ் on the welcome screen or under **Settings**. The demo starts in your selected language. The interface preference is saved with the account and becomes the default for both the kitchen call and the meal finder. The language selector sets the greeting. In a Gnani presenter session, Prisma identifies the spoken language separately for each utterance. Speak English, then ask “ರಾತ್ರಿ ಊಟಕ್ಕೆ ಮೂರು ಬೇರೆ ಆಯ್ಕೆಗಳನ್ನು ಹೇಳಿ”. Try “give me three more”, “the second one”, and “what ingredients am I missing?” The call holds the current choices in memory, preserves the other meals on a swap and only saves on confirmation. Browser-only speech recognition is limited to the selected locale. Microphone interruption works best with headphones or echo cancellation. Older unsupported preferences fall back to English. Dish and ingredient names keep their catalogue spelling.

Run `node --test tests/*.test.js` to exercise all five language settings and meal revisions without using provider credits.

## Configure voice

Create a file named `.env` in the repository root and add this line with your Gnani project key. Restart the server after saving it.

```dotenv
GNANI_API_KEY=your-project-key
```

Voice requires an internet connection, Gnani speech and language model access, and microphone permission. Use localhost on the demo laptop or HTTPS on a physical phone. The Express server reads the key and makes provider requests. Keep the key in the ignored `.env` file.

## Demonstrate tomorrow’s meal plan

1. From **Home**, select English, Hindi, Kannada, Telugu or Tamil and tap **Call Hearth**. Allow the microphone and wait for the greeting.
2. Say “Plan three vegetarian meals for tomorrow with masala dosa for breakfast.” Pause after speaking. Hearth displays its choices and listens for your next turn.
3. Say “Change only dinner to tomato basil pasta.” Check the revised plan on screen.
4. Tap **Save preferences for tomorrow** and refresh. The three choices are stored as the signed-in member’s preferences for the next day in the Asia/Kolkata time zone. The cook can finalise meals separately.
5. Tap **Add missing groceries** and check the shopping list under **Pantry**. Hearth combines ingredient quantities across all three recipes and skips items already on the list.

The call runs inside the app. A dialable telephone number would require a separate telephony integration. Under **Meals**, **Find a meal with Evon** also accepts a single spoken or typed request for one meal slot.

## Rehearse a conversation

Ask for dinner ideas, then ask “Which one is quickest?” and say “Let's go with that.” Check the draft before saving. Try rejecting a dish or asking for three more. Hearth remembers the latest options and exclusions within the call, and stops offering dishes when it runs out. The transcript appears before the spoken reply so you can follow along in a noisy room.

The voice instructions live in [hearthVoice.js](./server/hearthVoice.js). The in-app call uses Gnani's model APIs and Hearth's household data. A separately hosted Agent Builder agent would need its own account configuration and connection to the app.

## How the call works

| Component | Role |
| --- | --- |
| Browser microphone | Keeps the microphone open in a Gnani conversation, detects pauses and allows interruption. Ending the call releases the microphone. |
| Gnani Prisma | Identifies the language of each utterance and transcribes the recording. |
| Hearth and Gnani Evon | Hearth filters the catalog using recorded household allergies and adds pantry availability. Evon receives candidate dishes, the current plan and recent conversation so it can revise individual meals. |
| Gnani Timbre | Produces the spoken reply. The in-app call can use browser speech synthesis if provider audio is unavailable. |
| SQLite | Stores the household’s data and commits all three preferences together when the caller taps Save. |

The React and TypeScript frontend lives in [src](./src). The Express API, catalog and SQLite schema live in [server](./server). The default database is `data/hearth.db`. For development, run `npm run dev` to start Vite and the API together.

The production build includes a PWA manifest, install icons and an offline screen. Meal planning and voice requests require a connection to the server. Allow microphone access and test audio on the presentation device.

## Deploy on Vercel

Use the Vite preset, Node 24, the default build command and output folder `dist`. Connect a private Vercel Blob store to provide `BLOB_READ_WRITE_TOKEN`. Set `GNANI_API_KEY` server-side. To restrict paid provider use on a public deployment, set `HEARTH_DEMO_PASS` to 24 random lowercase hexadecimal characters before deploying. Open the site with `#demo=<pass>` once per browser. Keep the presenter URL private and rotate the pass after a demonstration. No Gnani key is sent to the client.

The serverless handler opens a temporary SQLite copy per request and checks the stored version before committing an edit to private storage. Simultaneous edits can require a retry. This setup is intended for small demonstrations. For high write concurrency, use a transactional database service.

