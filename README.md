# category-api

Small REST API for managing nested categories (Electronics > Accessories > Wearable > Smart Watch kind of thing).
Up to 4 levels by default, switchable to unlimited via env var. Cascade deactivation, Redis caching, the usual.

Stack: Node, TypeScript, Express, Mongoose, Redis. Jest for tests.

## Running it

You need Node 18+ and Docker.

```bash
docker compose up -d         # mongo on :27017, redis on :6379
npm install
cp .env.example .env
npm run dev                  # server on :4000
```

Open http://localhost:4000/docs for the Swagger UI, or just hit the endpoints with curl/Postman.

If you want some sample data:

```bash
npm run seed
```

That creates the two example chains from the assignment:
- Electronics > Accessories > Wearable Accessories > Smart Watch
- Electronics > Appliances > Home Appliances > Television

## Endpoints

Base URL: `http://localhost:4000/api/v1`

```
POST   /categories                    create
GET    /categories                    full tree
GET    /categories/:id                one category + breadcrumb
GET    /categories/search?q=          search by name (with breadcrumbs)
PUT    /categories/:id                rename or move to a new parent
DELETE /categories/:id                delete (only if no children)
PATCH  /categories/:id/deactivate     cascade deactivate
PATCH  /categories/:id/activate       activate (parent must be active)
```

Quick smoke test:

```bash
# create the chain
ELEC=$(curl -s -X POST localhost:4000/api/v1/categories \
  -H 'Content-Type: application/json' \
  -d '{"name":"Electronics"}' | jq -r .data.id)

ACC=$(curl -s -X POST localhost:4000/api/v1/categories \
  -H 'Content-Type: application/json' \
  -d "{\"name\":\"Accessories\",\"parentId\":\"$ELEC\"}" | jq -r .data.id)

# get with breadcrumb
curl -s localhost:4000/api/v1/categories/$ACC | jq

# cascade deactivate
curl -s -X PATCH localhost:4000/api/v1/categories/$ELEC/deactivate
```

There's also a `requests.http` file in the repo if you use the VS Code REST Client extension.

## How the data model works

Each category stores both `parentId` (one level up) and `ancestors` (all levels up, root first):

```
Smart Watch  parentId: WEAR_ID
             ancestors: [ELEC_ID, ACC_ID, WEAR_ID]
             level: 4
```

The `ancestors` array is what makes cascade deactivate cheap. To deactivate a category and everything under it:

```js
db.categories.updateMany(
  { $or: [{ _id: X }, { ancestors: X }] },
  { $set: { isActive: false } }
)
```

Every descendant has the deactivated id somewhere in its `ancestors`, so this is one indexed query no matter how deep the tree goes. The breadcrumb endpoint uses the same idea — `find({ _id: { $in: ancestors } })` returns the whole parent chain in one shot.

The trade-off: when you *move* a subtree, every descendant's `ancestors` array has to be rewritten. That's done as a single `bulkWrite` in `categoryService.ts` so it stays cheap-ish.

## Indexes

```
{ name: 1 } unique          // duplicate names are a 409
{ parentId: 1, isActive: 1 } // common query: active children of X
{ ancestors: 1 }            // multikey, used by cascade + breadcrumb
{ level: 1 }                // level filters
```

Unique names are enforced at the DB level, not in the app — avoids the race where two simultaneous POSTs both pass an existence check before either inserts. Mongoose throws `code: 11000`, the error handler turns that into a `409`.

## Caching

Reads go through Redis with a 1h TTL (5 min for search). Three keys:

- `categories:all` — full tree
- `category:<id>` — single category with breadcrumb
- `search:<q>` — search results

Any write invalidates: drops the tree, scans `search:*` and `category:*` and clears them. Pattern delete uses `SCAN`, not `KEYS`, because `KEYS` blocks Redis.

If Redis is down the cache calls just return null and the API falls through to Mongo. The app doesn't crash, it just gets slower. You'll see a `[redis] connect failed` warning at startup if that happens.

## Env vars

| var | default | notes |
|---|---|---|
| `PORT` | 4000 | |
| `MONGODB_URI` | `mongodb://localhost:27017/category_db` | |
| `REDIS_URL` | `redis://localhost:6379` | optional, app works without |
| `CACHE_TTL_SECONDS` | 3600 | |
| `MAX_CATEGORY_DEPTH` | 4 | set to `0` for unlimited nesting |

## Scripts

```
npm run dev      ts-node-dev with auto-reload
npm run build    tsc
npm start        node dist/app.js (after build)
npm run seed     wipes and seeds the two example chains
npm test         jest, uses mongodb-memory-server (no Docker needed)
```

## Tests

```
npm test
```

12 tests covering the things that are easy to break:

- 4-level chain creation and the depth check at level 5
- duplicate names get a 409 from the DB index, not an app pre-check
- cascade deactivate count matches the subtree size
- breadcrumb is in root → leaf order
- search returns parent chain
- delete is blocked if children exist
- activate is blocked if any ancestor is inactive
- moving a subtree rewrites descendant ancestors AND levels
- moving a category under its own descendant is rejected
- the assembled tree from `GET /categories` is correctly nested

Tests use `mongodb-memory-server` so you can run them without Docker.

## Notes / decisions

A few things worth knowing:

- **REST, not GraphQL.** Assignment allowed either. Service layer is decoupled from the routes, so adding a GraphQL layer later is just wiring resolvers to the same service functions.
- **Activate doesn't cascade.** You can manually deactivate a single child while its parent stays active. If activate cascaded, we'd silently undo that. So activate is one-at-a-time, top-down, and 409s if an ancestor is inactive. Cascade activate would be a one-line change if you wanted it.
- **`level` is denormalized.** Could compute from `ancestors.length + 1` but storing it makes "give me all level-3 categories" an indexed query.
- **Move-subtree is the heavy operation.** Reads stay O(1)-ish, writes for a move are O(descendants). For a category tree this is fine; for something written as often as it's read, you'd pick a different model.

## Layout

```
src/
  config/          mongo + redis connections
  models/          mongoose schema
  services/        all business logic
  routes/          express routes (HTTP only, no logic)
  middleware/      validation + central error handler
  utils/           AppError + subclasses
  openapi.ts       openapi 3 spec for swagger ui
  app.ts           express bootstrap
  seed.ts          npm run seed

tests/
  category.test.ts

requests.http      VS Code REST Client requests
docker-compose.yml mongo + redis
```
