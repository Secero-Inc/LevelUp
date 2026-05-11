# Write LevelUp Docs

Start the app with `npx levelup dev` or `node levelUp/src/run-levelup.mjs` if you want the local API to validate writes.

1. Create or update element records in `levelUp/docs/element/<id>.json`.
2. Update the owning level record in `levelUp/docs/level/<id>.json` so its `elements` object contains the element id and canvas position.
3. Create or update connector records in `levelUp/docs/connector/<id>.json`.
4. Keep the level record's `connectors` array aligned with the connector ids that belong to that level.
5. When deleting an element, remove its position from the level and remove connector ids that reference it.
