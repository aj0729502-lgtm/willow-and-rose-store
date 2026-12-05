# Willow & Rose AI Tool — Activation Guide (Roman Urdu + English)

## Current status
- Storefront and Node.js backend source are included.
- The AI response feature needs an owner-supplied `OPENAI_API_KEY` in `.env`.
- Brand refresh reads official retailer homepage metadata/Open Graph images only. It does not import product catalogues, prices, inventory or retailer checkout data.
- FASHN virtual try-on needs `FASHN_API_KEY` and provider credits; it has not been live-tested.
- Real 3D body scanning is disabled until a suitable provider, adult age checks, OTP service and privacy review are completed.
- Payment checkout is disabled until a supported payment integration is configured and tested.
- This ZIP is not deployed to public hosting and does not create a live website by itself.

## A. Run locally on Windows 10/11
1. Install Node.js 20 or newer from https://nodejs.org/ .
2. Extract this ZIP to a normal folder, for example `C:\Willow_Women_Backend_Setup`.
3. Double-click `START_WILLOW_AI.bat`.
4. On the first run, the script creates `.env` and opens it in Notepad. Replace the placeholder values:
   - `ADMIN_EMAIL`: your owner/admin email.
   - `ADMIN_PASSWORD`: a long, unique password.
   - `JWT_SECRET`: generate a random secret by running this command in Command Prompt: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` and paste its output.
   - `OPENAI_API_KEY`: optional; add your own API key to enable AI responses if the server supports the configured model/account.
5. Save `.env`, close Notepad, and double-click `START_WILLOW_AI.bat` again.
6. Wait for npm dependencies to install and the server to start. If installation fails, check internet connectivity and run `npm install` from this folder.
7. Open `http://localhost:3000` for the storefront. Open `http://localhost:3000/admin.html` for the admin panel and sign in with your configured admin email/password. Keep the terminal window open while using the local site.
8. `localhost` is only on your computer; customers on the internet cannot access it.

## B. To make the site public 24/7
1. Choose a hosting provider that supports Node.js and persistent SQLite storage, or update the database to a managed persistent database before using ephemeral hosting.
2. Deploy the project folder/repository and set environment variables in the hosting dashboard. Do not upload `.env` publicly or send API keys in chat.
3. Set `NODE_ENV=production`, a strong `JWT_SECRET`, a unique admin email/password, and the required provider keys in the hosting environment.
4. Connect your domain and enable HTTPS/SSL.
5. Test admin login, brand sync, AI chat, order creation, emails, backups, and mobile layout.
6. Do not accept real payments until the payment provider is approved for your business/country, credentials are configured, and test payment/refund flows pass.

## C. Earning plan — safest first steps
1. Decide whether you will sell your own inventory, use a dropship supplier, or earn through approved affiliate links. Do not present retailer products as your own stock unless you have permission and a fulfilment arrangement.
2. Add only products you are authorized to sell, with accurate photos, size charts, prices, shipping, returns and stock status.
3. If using affiliate links, apply to each retailer's official affiliate programme, wait for approval, use tracked links, and disclose commissions clearly. Do not assume a retailer link automatically earns commission.
4. Make Willow AI a shopping assistant: recommend styles by occasion, help compare sizes using the retailer's actual chart, answer shipping/returns FAQs, and offer related items. It must not invent stock or discounts.
5. Publish useful fashion guides and short videos that link to relevant product pages; capture email consent for newsletters; test bundles and free-shipping thresholds against actual margins.
6. Track visitors, product clicks, add-to-cart, checkout completion, refunds and commission earnings weekly. Revenue is not guaranteed; profit depends on traffic, conversion, product margins, fulfilment costs and returns.

## Security and privacy
- Never paste API keys, passwords, payment secrets or OTP codes into ChatGPT or public code.
- Put secrets only in server environment variables / local `.env`; ensure `.env` is not committed to Git.
- Do not enable adult image scanning for minors. The current body-scan feature is disabled; virtual try-on requires 18+ confirmation and explicit consent.
- Publish and review privacy, returns, shipping, terms and affiliate-disclosure pages before launch.
