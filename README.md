# PWS2025

A web application for managing teams, persons, and tasks. Built with Angular on the frontend and Node.js/Express on the backend, using SQLite as the database.

## Features

- **Teams** – create and manage teams with colors and optional map location
- **Persons** – manage people and their team memberships
- **Tasks** – assign tasks to teams and persons, with start/end dates
- **Gantt chart** – visual timeline of tasks colored by team
- **Team locations** – see team locations on an interactive map
- **Authentication** – login required to make changes

## Tech stack

- Frontend: Angular
- Backend: Node.js + Express (TypeScript)
- Database: SQLite
- Real-time updates: WebSocket

## Getting started

Clone the repository and install dependencies:

```bash
git clone <repo-url>
cd pws2025
npm install
npm --prefix frontend install
```

Run the development servers (two terminals):

```bash
# terminal 1 – backend
npm run dev

# terminal 2 – frontend
cd frontend
npm run dev
```

Open http://localhost:4200 in your browser.

To reset the database, delete the `*.sqlite3` files from the `db/` folder.

## Build for production

```bash
npm run build
npm start
```