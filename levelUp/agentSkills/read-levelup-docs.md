# Read LevelUp Docs

Start the app with `npx levelup dev` or `node levelUp/src/run-levelup.mjs` if you need the local UI or HTTP API.

1. Read one file from `levelUp/docs/level/`.
2. Resolve every element id in that level's `elements` object by reading the matching file from `levelUp/docs/element/`.
3. Resolve every connector id in that level's `connectors` array by reading the matching file from `levelUp/docs/connector/`.
4. Render connector direction from `left_element_id` to `right_element_id`.
