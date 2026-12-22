# Getting Lantern Coast onto your iPhone (no Mac needed)

The iPhone app is the same game wrapped in a thin native shell (Capacitor). GitHub builds it for you on a rented Mac in the cloud, so everything below happens in a web browser. The shell is in `ios-app/`, and the build is the **iPhone app build** workflow in the Actions tab. The web game on GitHub Pages is untouched.

## What you do, in order

1. **Enroll in the Apple Developer Program** at developer.apple.com/programs/enroll (US$99 a year). Sign in with your Apple ID, turn on two-factor sign-in if it isn't on, and pay. Apple can take from a few minutes to two days to approve you. Everything after this waits on that.
2. **Find your Team ID.** Go to developer.apple.com/account, open *Membership details*, and copy the 10-character **Team ID**.
3. **Create the app record.** Go to appstoreconnect.apple.com, then *Apps*, then the plus button, then *New App*. Choose iOS, name it Lantern Coast, pick English, and for *Bundle ID* choose `com.nickjsmith29.lanterncoast`. If that bundle ID isn't in the list, first register it at developer.apple.com/account under *Certificates, IDs & Profiles*, then *Identifiers*, then plus, then *App IDs*. The SKU can be anything, for example `lanterncoast1`.
4. **Create an API key.** In App Store Connect open *Users and Access*, then *Integrations*, then *App Store Connect API*, then the plus button. Name it `GitHub build`, give it the **Admin** role, and click Generate. Copy the **Issuer ID** at the top of the page and the **Key ID** in the row, then press *Download API Key*. Apple lets you download the `.p8` file **once only**, so keep it safe.
5. **Add four secrets to the repo.** On github.com/nickjsmith29/LanternCoast open *Settings*, then *Secrets and variables*, then *Actions*, then *New repository secret*:

   | Secret name | Value |
   |---|---|
   | `ASC_KEY_ID` | the Key ID from step 4 |
   | `ASC_ISSUER_ID` | the Issuer ID from step 4 |
   | `ASC_KEY_P8` | the whole text of the `.p8` file, including the BEGIN and END lines (open it in any text editor and paste it) |
   | `APPLE_TEAM_ID` | the Team ID from step 2 |

6. **Run the build.** In the repo open *Actions*, then *iPhone app build*, then *Run workflow*, tick **Upload to TestFlight**, and run it. It takes about 10 to 15 minutes.
7. **Install on your iPhone.** Install the free **TestFlight** app from the App Store, sign in with the same Apple ID, and the build appears there after Apple finishes processing it (5 to 30 minutes after the upload). The first build of an app may ask you to answer an export compliance question in App Store Connect. The app doesn't use special encryption, and the build already says so, so you should usually not see it.

Each later update is just step 6 again. The build number goes up by itself.

## The certificate and provisioning profile (the usual Mac-only part)

Normally Xcode on a Mac creates a distribution certificate and a provisioning profile. You don't need to do that. The workflow runs Xcode with your API key and the `-allowProvisioningUpdates` option, and Xcode asks Apple to create a **cloud-managed distribution certificate** and the matching profile for you. Apple holds the certificate's private key, so there is no `.p12` file for you to make or store. This is why the key in step 4 needs the **Admin** role.

Things to know:
- This signing path can only be proven once you have an account, because it talks to Apple. Until then the workflow builds the app unsigned (a simulator build), which proves the app compiles. If the first signed run fails, the log says why, and the usual causes are a wrong secret, a Team ID typo, or a key without the Admin role.
- Plan B, if Apple rejects cloud signing: create the certificate and profile by hand in the browser (a certificate signing request can be made with `openssl` on any computer, uploaded at developer.apple.com, and the resulting certificate and profile stored as extra secrets). Ask me and I'll switch the workflow over.

## What the build does without secrets

Without the four secrets, or without the tick box, the workflow still builds the app for the iOS Simulator with signing switched off. That run is the proof that the shell and the game compile together.

## Purchases (not built yet; your pricing decision)

- **Free download plus one $4.99 unlock after Night 4** (the earlier plan). Needs a real in-app purchase: create the product in App Store Connect, add a purchase plugin to the app, add a paywall screen that fires the already defined `paywall_seen` and `purchase` events, and save the unlock safely, with a "Restore purchases" button (Apple requires one). Apple reviews it. About a week of work plus review time, and it needs Apple's paid-apps agreement and your bank and tax details.
- **Paid upfront (for example $4.99 on the App Store)**: no purchase code at all. You only set the price in App Store Connect. The cost is that far fewer people try a paid game they can't sample, and the free web version would be a competitor, so you would probably keep it as a demo that links to the app.
- Whichever you pick, the web version can keep working unchanged.

## Follow-ups that need your developer account (not built)

- **Game Center leaderboards** for the Daily Tide and the Weekly Tide: create the leaderboards in App Store Connect, add the Game Center capability, and post each finished run's score from the game. Needs the paid account first.
- App Store listing: screenshots at iPhone landscape size, a description, an age rating, and a privacy policy page. Submitting for review is your call and is not part of this workflow.

## Notes for whoever maintains it

- `ios-app/` holds the Capacitor project. `npm run sync` (Node 24) rebuilds the game into `ios-app/www` and copies it into the Xcode project. The workflow does this on every run.
- Landscape only, status bar and home indicator hidden, the game uses the whole screen including the notch area through its safe-area padding.
- Haptics use the Capacitor Haptics plugin through the game's existing vibration setting (Menu, Vibration, on by default in the app). Light on placing and upgrading, medium on a Lantern Burst or the Storm Bell, softer notifications on a win or a loss.
- The icon and launch logo come from `node tools/ios-assets.mjs`.
