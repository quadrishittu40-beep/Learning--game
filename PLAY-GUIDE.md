# Publishing Maknaz Learning Games on Google Play

The game is a web app, so it goes on Google Play as a **Trusted Web Activity**: a thin Android app that opens your website full screen with no browser bar. Updates to the website show up in the app automatically, with no new Play release.

## Before you start (once)
1. Upload the v7 game files to GitHub and let Vercel redeploy. They contain the new icons, privacy policy and Delete my account button.
2. Open https://maknaz-learning-games.vercel.app/privacy.html and check it loads. Check the contact email in it is the one you want the public to see.
3. Raise the score limit in the `mkpub` Firestore rule from 400 to 2000.
4. Open the game once online, then switch to flight mode and reload. It should still open.

## 1. Developer account
- Create a Google Play developer account at play.google.com/console. There is a one-time registration fee (about US$25) and an identity check.
- **Personal accounts created after 13 November 2023 must run a closed test with at least 12 testers who stay opted in for 14 days in a row before they can apply for production access.** Plan around this (Google's page: https://support.google.com/googleplay/android-developer/answer/14151465). Start recruiting 12 or more testers (students, family, staff) now. They need Android phones and Gmail accounts. An organisation account (needs a D-U-N-S number) may avoid this, but check the page above, because it only describes personal accounts.

## 2. Build the Android app (PWABuilder, no coding)
1. Go to https://www.pwabuilder.com and enter https://maknaz-learning-games.vercel.app
2. Fix anything it flags, then choose **Package for stores → Android → Google Play**.
3. Use these settings:
   - Package ID: `com.maknazulirfan.learninggames` (cannot be changed later, so decide now)
   - App name: Maknaz Learning Games · Short name: Maknaz
   - Start URL: `/`
   - Display: Standalone · Orientation: Portrait
   - Signing key: choose **"New"** and download the key store and its passwords. **Keep that file and the password safe. If you lose them you cannot update the app.** Or choose Google Play App Signing when asked.
4. Download the package. You need the file ending **.aab**.

## 3. Connect the app to the website (Digital Asset Links)
This step removes the browser address bar from the app.
1. In Play Console, create the app and upload the .aab to a **closed testing** track.
2. In the Console, open **Setup → App signing** and copy the **SHA-256 certificate fingerprint** of the app signing key.
3. Send me that fingerprint and the package ID. I will make the `assetlinks.json` file, which has to be served at `https://maknaz-learning-games.vercel.app/.well-known/assetlinks.json`. You then upload it to the same GitHub repo.
4. Install the test build on a phone. If the address bar appears, the fingerprint or package ID does not match.

## 4. Store listing and policy forms
Use STORE-LISTING.md for all the text and the two images in this kit.
- **Privacy policy URL:** https://maknaz-learning-games.vercel.app/privacy.html
- **Account deletion (Data safety → account deletion):** say users can delete their account in the app (Account → Delete my account) and give the privacy policy URL as the web link.
- **Data safety form.** The honest answers for this app:
  - Collects: Name, Email address and User ID (account), and App activity (game progress). Name, email and ID are collected only if the user signs in with Google.
  - Shared with third parties: No. Google Firebase processes it as our service provider.
  - Encrypted in transit: Yes. Users can request deletion: Yes.
  - Optional: all of it is optional.
  - No ads, no location, no contacts, no payments.
- **Content rating:** complete the questionnaire. There is no violence, gambling or user chat. Expect a rating for everyone.
- **Target audience:** if you tick under-13 age groups, Google's Families policies apply, and the Google sign-in and leaderboard may need extra review. The simplest route is to choose **13 and over** (matching the privacy policy). Decide this before filling the form.
- **Ads:** No. **App access:** all functionality is available without login.
- **News app / Government / Health:** No.

## 5. Test and release
1. Add 12 or more testers by email list or Google Group, share the opt-in link, and keep the test running for 14 days.
2. Apply for production access in the Console, answer the questions about your testing, then publish. Review usually takes a few days.
3. Later website updates do not need a new Play release. Only change the .aab if you change the app name, icon or package settings.

## Things I could not do from here
I cannot create the developer account, sign the app, or upload to Google Play. Those need your Google account. I also could not build the Android package in this workspace, so PWABuilder does that step.
