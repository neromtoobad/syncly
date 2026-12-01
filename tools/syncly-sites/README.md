# syncly-sites

The Vercel project `syncly-sites`. Customers' own domains (www.theirbusiness.com) are added to it by the API
(`server/src/domains.ts`), and it forwards every request to `https://hiresyncly.site/h/<host>/<path>`, where the API
serves that site at its root. It has no files of its own: `vercel.json` is the whole project.

Deploy changes with the Vercel API or CLI from this folder (`vercel deploy --prod`).
