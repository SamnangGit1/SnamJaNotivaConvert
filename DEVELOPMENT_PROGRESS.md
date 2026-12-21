# ConvertX Development Progress

## Website milestone: foundation and homepage

### Completed

- Added a React, TypeScript, and Vite frontend in `frontend/`.
- Configured Tailwind CSS and added reusable Shadcn-style Button and Card components.
- Built a responsive ConvertX homepage with Image, Document, Audio, Video, and Archive categories.
- Added a drag-and-drop and browse-to-select area that can display up to ten locally selected files.
- Connected the homepage to the Fastify `/health` endpoint through the Vite development proxy.
- Updated the root development command to start the website at `http://localhost:3000/` and the API at port 3001.
- Added root scripts for frontend/backend development, builds, lint, and type checks.

### Current limits

- File selection is implemented in the browser, but the backend has no upload or conversion API yet. The UI does not claim to convert files.
- Converter category cards and popular formats are informational entry points until conversion services are implemented.
- Authentication and Telegram Mini App integration are not part of this website milestone.

### Verification

- Frontend TypeScript check: passed.
- Frontend production build: passed.
- Backend TypeScript check: passed after generating the Prisma client.
- Existing backend test suite: passed (1 test).
- Frontend lint: passed.
- Runtime smoke check: `GET http://localhost:3000/` returned 200 and the homepage HTML; the Vite proxy reached Fastify at `/health`.
- Database status during runtime smoke check: disconnected; this does not block the homepage, but database-backed routes need a working connection.

### Next

- Implement secure file upload and storage APIs.
- Add real image conversion first, then connect the upload/conversion workflow to the website.
- Add conversion progress and secure result downloads as backend conversion support is introduced.
