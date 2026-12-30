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

- **There is no password.** Anyone who has the address can see and change the leads and the call notes. Search engines are asked not to list the site, but that does not lock it.
- Keep this repository private.
- Stages, call notes and added leads are saved in Netlify Blobs, the storage that comes with Netlify. Every phone and computer sees the same data, and it stays when you deploy again.

## Where things are

| Path | What it holds |
| --- | --- |
| `public/` | The site itself |
| `netlify/functions/api.mjs` | Serves the leads and saves changes |
| `data/leads.mjs` | The leads that were found, with a link to each post |

Keep a lead's `id` the same when you edit `data/leads.mjs`, because its stage and call notes are saved under that id.
