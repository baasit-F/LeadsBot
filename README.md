# LeadsBot

A phone-friendly CRM of US businesses that posted online asking for Google Ads, SEO, a website or similar help. Leads are split by industry, and every number is a tap-to-call link.

## Put it online with Netlify

1. Sign in to Netlify and choose **Add new project**, then **Import an existing project**.
2. Choose **GitHub**, and let Netlify see the **LeadsBot** repository.
3. Leave the build settings as they are and choose **Deploy**.
4. Open the address that Netlify gives you.

Later changes to the `main` branch go live by themselves, because Netlify deploys again after each push.

There are no settings, keys or database accounts to add. `netlify.toml` holds the setup.

## What to know

- **People put in their name first.** The name is remembered on that phone or computer, and goes on call notes and call counts. It is not a login: anyone can type any name.
- **A call is a tap on a Call button.** LeadsBot can't see whether anyone answered. Taps on the same lead within a minute count once. The LeadsBot-Calls site shows the counts.
- **There is no password.** Anyone who has the address can see and change the leads and the call notes. Search engines are asked not to list the site, but that does not lock it.
- This repository holds the list of leads, so anyone who can see the repository can read them.
- Names, calls, stages, call notes and added leads are saved in Netlify Blobs, the storage that comes with Netlify. Every phone and computer sees the same data, and it stays when you deploy again.

## Which leads belong

1. The business is in the US and works in one of the industries on the site.
2. It asked in public, in its own post or job ad, for **SEO or more leads**. That covers search and Google Maps ranking, ads that bring in leads, and a website meant to bring in leads.
3. A request only about reviews, a suspended or unverified Google profile, or a website's looks does not belong.
4. Phone numbers are ones that the business publishes itself.

Earlier leads that break rule 2 have `other: true` in `data/leads.mjs`. The site leaves them out unless someone picks **All requests**, or the team has already set a stage or saved a call note on them.

## Where things are

| Path | What it holds |
| --- | --- |
| `public/` | The site itself |
| `netlify/functions/api.mjs` | Serves the leads and call counts, and saves changes |
| `data/leads.mjs` | The leads that were found, with a link to each post |

Keep a lead's `id` the same when you edit `data/leads.mjs`, because its stage and call notes are saved under that id.
