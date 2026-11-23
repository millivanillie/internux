# InternUX

A database-driven web app listing product design / UX / interaction design internships and co-ops in Canada and the US.
Users can search and filter postings, sort by distance from their postal code, filter by country, province/state, term (winter/summer/fall) and work model, save jobs, track
application status and notes, and share postings.

**Stack:** HTML/CSS/JavaScript (frontend) · Node.js + Express (API) · MongoDB Atlas + Mongoose (database) · Adzuna API (job data) · OpenStreetMap Nominatim (postal code lookup) · Vercel (hosting)

## Run it locally

```
npm install
npm run test-db     # check the database connection
npm run seed        # pull internships from Adzuna into MongoDB
npm run find-logos  # look up company websites on logo.dev for logos
npm run clean-jobs  # remove engineering roles already in the database
npm run dev         # start the site at http://localhost:3000
```

Needs a `.env` file. See `.env.example`.

## Project structure

```
index.js            Express app (entry point, also used by Vercel)
lib/db.js           MongoDB connection (cached for serverless)
lib/auth.js         password hashing, login cookies, admin check
lib/geo.js          postal code -> coordinates, distance
lib/terms.js        detects winter/summer/fall term from posting text
lib/provinces.js    provinces/territories and US states
lib/workModel.js    detects in-office / hybrid / remote
public/icons/       interface icons (swap in your Figma exports, same file names)
lib/logos.js        company logos (logo.dev or website icon)
models/             Mongoose schemas: Job, User, PostalCode
routes/jobs.js      /api/jobs      browse + admin create/edit/delete
routes/auth.js      /api/auth      register, login, logout, me
routes/me.js        /api/me        saved jobs (status, notes, attached resume)
routes/resumes.js   /api/resumes   resume builder: list, create, edit, copy, delete
scripts/            test-connection.js, seed-adzuna.js
public/             the website pages, styles and browser JavaScript
```

## API

| Method | Path | What it does | CRUD |
|---|---|---|---|
| GET | /api/jobs?q=&term=summer&country=CA&province=Ontario&city=Toronto&workModel=hybrid,remote&remote=true&near=L2S3A1 | List / filter / sort by distance | Read |
| GET | /api/jobs/locations | Countries > provinces/states > cities with job counts | Read |
| GET | /api/jobs/:id | One job | Read |
| POST | /api/jobs | Add a job (admin) | Create |
| PUT | /api/jobs/:id | Edit a job (admin) | Update |
| DELETE | /api/jobs/:id | Delete a job (admin) | Delete |
| POST | /api/auth/register · /login · /logout | Accounts | Create |
| GET | /api/auth/me | Current user | Read |
| PATCH | /api/me | Update name / postal code | Update |
| GET | /api/resumes · /api/resumes/:id | My resumes / one resume | Read |
| POST | /api/resumes | Build a new resume | Create |
| PUT | /api/resumes/:id | Save changes to a resume | Update |
| POST | /api/resumes/:id/copy | Duplicate a resume | Create |
| DELETE | /api/resumes/:id | Delete a resume | Delete |
| GET | /api/companies | Companies + logo domains (admin) | Read |
| PUT | /api/companies | Set a company's website for its logo (admin) | Update |
| POST | /api/companies/auto | Find missing company websites via logo.dev (admin) | Update |
| GET | /api/me/saved | My saved jobs | Read |
| POST | /api/me/saved | Save a job | Create |
| PATCH | /api/me/saved/:jobId | Change status / notes / attached resume | Update |
| DELETE | /api/me/saved/:jobId | Unsave | Delete |

## Credits

Job listings: Jobs by [Adzuna](https://www.adzuna.ca). Postal code locations © OpenStreetMap contributors (ODbL).
Logos: logos from Logo.Dev (https://www.logo.dev/login?redirect_url=%2Fdashboard%2Fapi-keys).

## Keeping jobs up to date

`.github/workflows/refresh-jobs.yml` runs the Adzuna import every day on GitHub
(no computer needed). It adds new postings, updates existing ones, and hides
Adzuna postings that haven't appeared in any search for 14 days (they stay on
people's saved lists).

One-time setup: in the GitHub repo, go to **Settings → Secrets and variables →
Actions** and add `MONGODB_URI`, `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`,
`LOGO_DEV_TOKEN` and `LOGO_DEV_SECRET_KEY` with the same values as `.env`.
To refresh right away: **Actions → Refresh internships → Run workflow**.
